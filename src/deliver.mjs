// 결과를 다른 프로젝트(예: 웹사이트)로 복사. kit.local.json의 deliver에서 켬
//   ids: { "이름": "번호" }  → 경로 틀의 {id}, {name}을 바꿔서 복사
//   model / image: 경로 틀 (예: "C:/site/assets/models/{id}.glb")
//   embedJs: true면 모델 옆에 {id}.model.js도 만듦 (파일을 더블클릭으로 열 때 쓰는 방식: GLB_DATA['경로'] = 'data:…base64';)
import fs from 'node:fs';
import path from 'node:path';
import { paths } from './pipeline.mjs';
import { log } from './util.mjs';

export function deliver(cfg, names) {
  const D = cfg.deliver || {};
  if (!D.enabled) { log('deliver가 꺼져 있어요 (kit.local.json의 deliver.enabled)'); return 0; }
  let n = 0;
  for (const name of names) {
    const id = D.ids && D.ids[name]; if (!id) continue;
    const P = paths(cfg, name), fill = (t) => t.replaceAll('{id}', id).replaceAll('{name}', name);
    if (D.model && fs.existsSync(P.web)) {
      const to = fill(D.model); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(P.web, to);
      if (D.embedJs) {
        const rel = D.embedPath ? fill(D.embedPath) : path.basename(to);
        fs.writeFileSync(to.replace(/\.glb$/i, '.model.js'), `GLB_DATA['${rel}'] = 'data:model/gltf-binary;base64,${fs.readFileSync(P.web).toString('base64')}';`);
      }
    }
    if (D.image && fs.existsSync(P.thumb)) { const to = fill(D.image); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(P.thumb, to); }
    log(`${name} → ${id} 복사`); n++;
  }
  return n;
}
