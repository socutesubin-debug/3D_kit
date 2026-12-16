// 작은 도구들: 로그, 항목 찾기, 상태 파일, 변경 확인용 키
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const IMG = new Set(['.png', '.jpg', '.jpeg', '.webp']);

/* input 폴더의 파일을 이름별로 묶음: 그림(이름.png 등)과 직접 넣은 3D(이름.glb) */
export function scanInput(dir) {
  const items = new Map();
  if (!fs.existsSync(dir)) return items;
  for (const f of fs.readdirSync(dir)) {
    if (f.startsWith('.')) continue;
    const ext = path.extname(f).toLowerCase(), name = path.basename(f, path.extname(f));
    if (!IMG.has(ext) && ext !== '.glb') continue;
    const it = items.get(name) || { name };
    if (ext === '.glb') it.glb = path.join(dir, f); else it.image = path.join(dir, f);
    items.set(name, it);
  }
  return items;
}

export function fileHash(file) { return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 16); }
export function keyOf(obj) { return crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 12); }

/* 항목별 진행 상태: output/이름/state.json. 단계가 끝날 때마다 바로 저장해서 중간에 끊겨도 이어서 함 */
export function loadState(dir) {
  const f = path.join(dir, 'state.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}
export function saveState(dir, st) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(st, null, 2));
}

export function newer(a, b) { return !fs.existsSync(b) || fs.statSync(a).mtimeMs > fs.statSync(b).mtimeMs; }
