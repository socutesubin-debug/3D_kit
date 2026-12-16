// three.js 갤러리: output/index.html 하나에 전체 갤러리(웹 사진) + 항목별 3D 뷰어(돌려 보기·자동 회전)
//   index.html#이름  → 그 항목 뷰어가 바로 열림 (항목별 링크로 쓰기)
//   GLB는 브라우저 보안 때문에 파일 더블클릭(file://)으로는 안 열려서, npm run view가 작은 서버를 켬
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { scanInput, loadState, log } from './util.mjs';
import { paths } from './pipeline.mjs';
import { itemSettings } from './config.mjs';

const THREE_VER = '0.160.0'; // 졸업전시 사이트와 같은 버전

export function writeGallery(cfg) {
  const items = [];
  for (const it of [...scanInput(cfg.inputDir).values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'))) {
    const P = paths(cfg, it.name); if (!fs.existsSync(P.web) || !fs.existsSync(P.thumb)) continue;
    const st = loadState(P.dir), S = itemSettings(cfg, it.name);
    items.push({ name: it.name, glb: `${encodeURIComponent(it.name)}/${encodeURIComponent(it.name)}.glb`, thumb: `${encodeURIComponent(it.name)}/${encodeURIComponent(it.name)}.webp`,
      preset: S.preset, mb: +(fs.statSync(P.web).size / 1048576).toFixed(2), faces: st.build ? Math.round(st.build.faces) : null });
  }
  const out = path.join(cfg.outputDir, 'index.html');
  fs.writeFileSync(out, PAGE.replace('__ITEMS__', JSON.stringify(items).replace(/</g, '\\u003c')).replaceAll('__THREE__', THREE_VER));
  return { out, count: items.length };
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json' };

/* output 폴더를 보여 주는 작은 서버 (내 컴퓨터에서만 열림) */
export function serve(cfg, port = 8790) {
  const { count } = writeGallery(cfg);
  const root = cfg.outputDir;
  http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  }).listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/`;
    log(`갤러리 (${count}개): ${url}   (끄려면 Ctrl + C)`);
    if (!process.argv.includes('--no-open')) {
      const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
      spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true }).unref();
    }
  });
}

const PAGE = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>3D Kit 갤러리</title>
<style>
:root{--bg:#efebe4;--ink:#2a251f;--soft:#7a6f62;--card:#f8f5f0;--line:rgba(42,37,31,.12)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 "Pretendard","Noto Sans KR","Malgun Gothic",system-ui,sans-serif}
header{display:flex;align-items:baseline;gap:12px;padding:28px clamp(16px,4vw,48px) 8px}h1{margin:0;font-size:22px;font-weight:700;letter-spacing:.02em}header span{color:var(--soft)}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:18px;padding:16px clamp(16px,4vw,48px) 48px}
.card{all:unset;cursor:pointer;display:flex;flex-direction:column;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden;transition:transform .2s,box-shadow .2s}
.card:hover,.card:focus-visible{transform:translateY(-3px);box-shadow:0 10px 24px rgba(40,30,20,.12)}.card:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.card img{width:100%;aspect-ratio:1;object-fit:contain;background:radial-gradient(circle at 50% 40%,#fff,#ece7df)}
.card b{padding:10px 12px 2px;font-size:15px}.card small{padding:0 12px 12px;color:var(--soft);font-size:12px}
.empty{grid-column:1/-1;color:var(--soft);padding:40px 0}
#view{position:fixed;inset:0;display:none;background:radial-gradient(circle at 50% 42%,#fbf9f6,#e3ddd3)}#view.on{display:block}
#view canvas{display:block;width:100%;height:100%;touch-action:none}
.bar{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:10px;padding:16px clamp(16px,3vw,32px);pointer-events:none}
.bar>*{pointer-events:auto}.bar h2{margin:0;font-size:18px}.bar span{color:var(--soft);font-size:13px}.bar .sp{flex:1}
.btn{all:unset;cursor:pointer;padding:8px 14px;border-radius:99px;background:rgba(255,255,255,.75);border:1px solid var(--line);font-size:13px}.btn:hover{background:#fff}.btn:focus-visible{outline:2px solid var(--ink)}
.nav{position:absolute;top:50%;margin-top:-22px;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-size:18px}.nav.prev{left:16px}.nav.next{right:16px}
.hint{position:absolute;bottom:16px;left:50%;transform:translateX(-50%);color:var(--soft);font-size:12px;white-space:nowrap}
#msg{position:absolute;inset:0;display:grid;place-items:center;color:var(--soft);pointer-events:none}
@media(prefers-reduced-motion:reduce){.card{transition:none}}
</style>
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@__THREE__/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@__THREE__/examples/jsm/"}}</script>
</head><body>
<header><h1>3D Kit 갤러리</h1><span id="count"></span></header>
<main id="grid"></main>
<section id="view" aria-label="3D 뷰어" tabindex="-1">
  <div class="bar"><button class="btn" id="back" type="button">← 갤러리</button><h2 id="vname"></h2><span id="vinfo"></span><span class="sp"></span>
    <button class="btn" id="spin" type="button" aria-pressed="true">자동 회전</button><a class="btn" id="dl" download>GLB 받기</a></div>
  <button class="btn nav prev" id="prev" type="button" aria-label="이전">←</button><button class="btn nav next" id="next" type="button" aria-label="다음">→</button>
  <div id="msg"></div><p class="hint">끌어서 돌리기 · 휠로 확대 · ← → 다음</p>
</section>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const ITEMS = __ITEMS__, $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('#count').textContent = ITEMS.length + '개';
$('#grid').innerHTML = ITEMS.length ? ITEMS.map((it, i) => \`<button class="card" type="button" data-i="\${i}"><img src="\${it.thumb}" alt="" loading="lazy"><b></b><small>\${it.preset} · \${it.mb}MB</small></button>\`).join('')
  : '<p class="empty">아직 결과가 없어요. input 폴더에 파일을 넣고 npm run make 를 실행해 주세요.</p>';
document.querySelectorAll('.card b').forEach((b, i) => { b.textContent = ITEMS[i].name; }); // 이름은 글자로만 (HTML로 해석하지 않음)
let R, scene, cam, ctl, model, cur = -1, raf = 0, spin = !reduce;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
function init() {
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true }); R.setPixelRatio(Math.min(devicePixelRatio, 2));
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05;
  $('#view').prepend(R.domElement);
  scene = new THREE.Scene(); scene.environment = new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(-2, 3, 2.5); scene.add(key);
  cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  ctl = new OrbitControls(cam, R.domElement); ctl.enableDamping = true; ctl.autoRotateSpeed = 1.6;
  addEventListener('resize', size); size();
}
function size() { if (!R) return; const w = innerWidth, h = innerHeight; R.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix(); }
function loop() { raf = requestAnimationFrame(loop); ctl.autoRotate = spin; ctl.update(); R.render(scene, cam); }
function open(i) {
  if (!R) init();
  cur = (i + ITEMS.length) % ITEMS.length; const it = ITEMS[cur];
  $('#view').classList.add('on'); $('#vname').textContent = it.name;
  $('#vinfo').textContent = \`\${it.preset} · \${it.mb}MB\${it.faces ? ' · 면 ' + it.faces.toLocaleString() : ''}\`;
  $('#dl').href = it.glb; $('#dl').setAttribute('download', it.name + '.glb'); $('#msg').textContent = '불러오는 중…';
  history.replaceState(null, '', '#' + encodeURIComponent(it.name)); $('#view').focus();
  if (model) { scene.remove(model); model.traverse((o) => { o.geometry?.dispose(); }); model = null; }
  const want = cur;
  loader.load(it.glb, (g) => {
    if (want !== cur) return;
    model = g.scene; const box = new THREE.Box3().setFromObject(model), s = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    model.position.sub(c); scene.add(model);
    const r = s.length() / 2, d = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.05;
    cam.position.set(d * 0.5, d * 0.18, d * 0.85); cam.near = d / 100; cam.far = d * 10; cam.updateProjectionMatrix();
    ctl.target.set(0, 0, 0); ctl.minDistance = r * 0.6; ctl.maxDistance = d * 3; ctl.update(); $('#msg').textContent = '';
  }, undefined, (e) => { $('#msg').textContent = '3D 파일을 열지 못했어요. npm run view 로 연 화면인지 확인해 주세요.'; console.error(e); });
  if (!raf) loop();
}
function close() { $('#view').classList.remove('on'); cancelAnimationFrame(raf); raf = 0; history.replaceState(null, '', location.pathname); document.querySelector(\`.card[data-i="\${cur}"]\`)?.focus(); }
$('#grid').addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) open(+c.dataset.i); });
$('#back').onclick = close; $('#prev').onclick = () => open(cur - 1); $('#next').onclick = () => open(cur + 1);
$('#spin').onclick = () => { spin = !spin; $('#spin').setAttribute('aria-pressed', String(spin)); };
$('#spin').setAttribute('aria-pressed', String(spin));
addEventListener('keydown', (e) => { if (!$('#view').classList.contains('on')) return;
  if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') open(cur + 1); if (e.key === 'ArrowLeft') open(cur - 1); });
const h = decodeURIComponent(location.hash.slice(1)), start = ITEMS.findIndex((it) => it.name === h);
if (start >= 0) open(start);
</script></body></html>`;
