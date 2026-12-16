// 웹용 3D 만들기 2단계: 면 줄이기(얼굴 모양을 지키며) + 압축(meshopt) + 색 그림 webp
// 면 줄이기는 UV와 법선(NORMAL)을 함께 보면서 줄여서, 그림이 밀리거나 그림자 모양이 깨지지 않게 함
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dequantize, weld, prune, dedup, compactPrimitive, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

export async function optimizeGLB(input, output, B) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(input);
  doc.setLogger(new Logger(Logger.Verbosity.WARN)); // "prune: Removed types…" 같은 안내는 끔
  for (const e of doc.getRoot().listExtensionsUsed()) if (/meshopt|quantization/.test(e.extensionName)) e.dispose();
  await doc.transform(dequantize(), weld());

  let before = 0, after = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
    const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), nrm = p.getAttribute('NORMAL'), ind = p.getIndices();
    if (!pos || !ind) continue;
    const idx = new Uint32Array(ind.getArray()), P = new Float32Array(pos.getArray()), n = pos.getCount();
    before += idx.length / 3;
    const target = Math.min(idx.length, B.faces * 3);
    let res;
    if (uv && nrm) {
      const A = new Float32Array(n * 5), U = uv.getArray(), N = nrm.getArray(), w = B.normalWeight;
      for (let i = 0; i < n; i++) { A[i*5] = U[i*2]; A[i*5+1] = U[i*2+1]; A[i*5+2] = N[i*3]; A[i*5+3] = N[i*3+1]; A[i*5+4] = N[i*3+2]; }
      [res] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 5, [0.5, 0.5, w, w, w], null, target, B.simplifyError, ['Permissive']);
    } else {
      [res] = MeshoptSimplifier.simplify(idx, P, 3, target, B.simplifyError);
    }
    after += res.length / 3;
    ind.setArray(res); compactPrimitive(p);
  }

  await doc.transform(dedup(), prune());
  await compressTextures(doc, B);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: B.compressLevel || 'high' })); // gltf-transform 명령어 도구(optimize)의 기본값과 같음
  await io.write(output, doc);
  return { before, after };
}

/* 색 그림 줄이기: 긴 변을 textureSize 이하로, webp(기본)·jpeg·png로 다시 저장
   주의: sharp는 한 벌만 설치돼야 함 (package.json overrides). 두 벌이면 "colourspace: parameter space not set" 오류가 남 */
async function compressTextures(doc, B) {
  const fmt = B.textureFormat || 'webp';
  if (fmt === 'keep') return;
  if (fmt === 'webp') doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const tex of doc.getRoot().listTextures()) {
    const img = tex.getImage(); if (!img) continue;
    let s = sharp(Buffer.from(img)).resize(B.textureSize, B.textureSize, { fit: 'inside', withoutEnlargement: true });
    const q = B.textureQuality || 80;
    s = fmt === 'webp' ? s.webp({ quality: q }) : fmt === 'jpeg' ? s.jpeg({ quality: q }) : s.png();
    tex.setImage(new Uint8Array(await s.toBuffer())).setMimeType(`image/${fmt}`);
    if (tex.getURI()) tex.setURI(tex.getURI().replace(/\.\w+$/, '.' + (fmt === 'jpeg' ? 'jpg' : fmt)));
  }
}
