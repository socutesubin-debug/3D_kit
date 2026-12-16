// 한 항목(이름)을 처리하는 순서
//   1) 원본 3D  raw.glb   : input에 이름.glb가 있으면 그대로 쓰고, 없으면 그림을 Hyper3D로 만들어 받음 (크레딧 사용)
//   2) 미리보기 preview.png: Blender로 같은 조명·카메라 촬영 (프리셋 plaster면 석고색으로 통일)
//   3) 웹용 3D  이름.glb   : (plaster면 석고색을 색 그림에 입힘, Blender) → 면 줄이기·압축
//   4) 웹용 사진 이름.webp : 미리보기를 잘라서 바닥을 아래 끝에 붙임
// 각 단계는 설정이 바뀌었거나 결과가 없을 때만 다시 함 (state.json에 기록)
import fs from 'node:fs';
import path from 'node:path';
import { itemSettings } from './config.mjs';
import { log, loadState, saveState, fileHash, keyOf } from './util.mjs';
import { submit, waitDone, download } from './hyper3d.mjs';
import { runBlender } from './blender.mjs';
import { optimizeGLB } from './optimize.mjs';
import { makeThumb } from './images.mjs';

const VERSION = 1; // 만드는 방법이 바뀌면 올려서 전부 다시 만들게 함

export function paths(cfg, name) {
  const dir = path.join(cfg.outputDir, name);
  return { dir, raw: path.join(dir, 'raw.glb'), preview: path.join(dir, 'preview.png'), web: path.join(dir, name + '.glb'), thumb: path.join(dir, name + '.webp') };
}

/* 원본 3D가 준비됐는지, 아니면 Hyper3D로 만들어야 하는지 */
export function rawNeed(cfg, it) {
  const P = paths(cfg, it.name), st = loadState(P.dir);
  if (it.glb) return 'file';
  if (!it.image) return 'none';
  const h = fileHash(it.image);
  if (fs.existsSync(P.raw) && st.raw && st.raw.imageHash === h) return 'ready';
  if (st.gen && st.gen.imageHash === h && st.gen.uuid) return 'resume'; // 이미 제출함 (크레딧 씀) → 결과만 받으면 됨
  return 'generate';
}

/* 1단계: 원본 3D 준비. allowGenerate가 false면 새로 만들지 않음 */
export async function ensureRaw(cfg, it, { allowGenerate }) {
  const P = paths(cfg, it.name); fs.mkdirSync(P.dir, { recursive: true });
  const st = loadState(P.dir), need = rawNeed(cfg, it);
  if (need === 'file') {
    const h = fileHash(it.glb);
    if (!fs.existsSync(P.raw) || !st.raw || st.raw.hash !== h) {
      fs.copyFileSync(it.glb, P.raw); st.raw = { from: 'file', hash: h, at: new Date().toISOString() }; saveState(P.dir, st);
      log(`${it.name}: 넣어 준 3D 파일을 씀`);
    }
    return true;
  }
  if (need === 'ready') return true;
  if (need === 'none') return false;
  const S = itemSettings(cfg, it.name), h = fileHash(it.image);
  if (need === 'generate') {
    if (!allowGenerate) return false;
    if (cfg.generation.provider !== 'hyper3d') { log(`${it.name}: 생성 방법(provider)이 꺼져 있어요. input에 ${it.name}.glb를 넣어 주세요`); return false; }
    log(`${it.name}: Hyper3D에 제출 (${S.tier})`);
    const r = await submit({ image: it.image, prompt: S.prompt, tier: S.tier, extra: cfg.generation.extra });
    st.gen = { uuid: r.uuid, subscriptionKey: r.subscriptionKey, imageHash: h, tier: S.tier, consumed: r.consumed, at: new Date().toISOString() };
    saveState(P.dir, st); // 크레딧을 쓴 순간 바로 기록
    log(`${it.name}: 제출됨 (작업 ${r.uuid}${r.consumed !== undefined ? `, 크레딧 ${r.consumed}` : ''})`);
  } else log(`${it.name}: 지난번에 제출한 작업을 이어서 기다림 (${st.gen.uuid})`);
  await waitDone({ subscriptionKey: st.gen.subscriptionKey, timeoutMin: cfg.generation.pollTimeoutMin, name: it.name });
  const file = await download({ uuid: st.gen.uuid, to: P.raw });
  st.raw = { from: 'hyper3d', imageHash: h, uuid: st.gen.uuid, file, at: new Date().toISOString() };
  st.gen.done = true; saveState(P.dir, st);
  log(`${it.name}: 3D 받음 (${(fs.statSync(P.raw).size / 1048576).toFixed(1)}MB)`);
  return true;
}

/* 2~4단계: 촬영, 웹용 3D, 웹용 사진. Blender는 무거워서 한 번에 하나씩 */
export async function finish(cfg, bin, it, { force = false } = {}) {
  const P = paths(cfg, it.name), st = loadState(P.dir), S = itemSettings(cfg, it.name);
  const rawKey = st.raw && (st.raw.hash || st.raw.imageHash);
  const base = { v: VERSION, raw: rawKey, style: S.style, cut: S.cut };
  const job = path.join(P.dir, 'job.json');

  const plaster = S.style.color === 'plaster';
  const pKey = keyOf({ ...base, render: S.render });
  if (force || !st.preview || st.preview.key !== pKey || !fs.existsSync(P.preview)) {
    log(`${it.name}: 촬영 (${S.preset}${plaster ? `, 석고색 무늬 ${S.style.texMix}` : ''}${S.cut ? ', 네모 받침 자르기' : ''})`);
    const notes = await runBlender(bin, 'render.py', { glb: P.raw, out: P.preview, cut: S.cut, style: S.style, render: S.render }, job);
    notes.filter((n) => n.startsWith('KIT_NOTE')).forEach((n) => log(`  ${n.slice(9)}`));
    st.preview = { key: pKey, at: new Date().toISOString() }; saveState(P.dir, st);
  }

  const bKey = keyOf({ ...base, build: cfg.build });
  if (force || !st.build || st.build.key !== bKey || !fs.existsSync(P.web)) {
    log(`${it.name}: 웹용 3D 만들기`);
    const tmp = path.join(P.dir, 'plaster.glb'); let r;
    try {
      // 석고색을 입히거나 받침을 자를 때만 Blender를 거침. 원래 색 그대로면 원본을 바로 줄이고 압축
      const viaBlender = plaster || S.cut;
      if (viaBlender) await runBlender(bin, 'export.py', { glb: P.raw, out: tmp, cut: S.cut, style: S.style }, job);
      r = await optimizeGLB(viaBlender ? tmp : P.raw, P.web, cfg.build);
    } finally { fs.rmSync(tmp, { force: true }); fs.rmSync(job, { force: true }); } // 실패해도 중간 파일(수십 MB)은 남기지 않음
    log(`  면 ${Math.round(r.before).toLocaleString()} → ${Math.round(r.after).toLocaleString()}, ${(fs.statSync(P.web).size / 1048576).toFixed(2)}MB`);
    st.build = { key: bKey, faces: r.after, bytes: fs.statSync(P.web).size, at: new Date().toISOString() }; saveState(P.dir, st);
  }

  const tKey = keyOf({ p: pKey, thumb: S.thumb });
  if (force || !st.thumb || st.thumb.key !== tKey || !fs.existsSync(P.thumb)) {
    const bytes = await makeThumb(P.preview, P.thumb, S.thumb);
    st.thumb = { key: tKey, bytes, at: new Date().toISOString() }; saveState(P.dir, st);
    log(`${it.name}: 웹용 사진 ${Math.round(bytes / 1024)}KB`);
  }
  fs.rmSync(job, { force: true });
}
