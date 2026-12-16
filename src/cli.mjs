#!/usr/bin/env node
// 3D kit 명령어
//   npm run make [-- 이름 … --yes --force]  input의 그림·3D를 모두 처리 (새로 만들 게 있으면 크레딧 쓰기 전에 물어봄)
//   npm run watch                          input 폴더를 지켜보다가 파일이 들어오면 자동 처리
//   npm run view                           three.js 갤러리를 브라우저로 열기 (output/index.html)
//   npm run status                         항목별 진행 상황
//   npm run sheet                          원본과 결과를 한 장에 모은 비교표 (output/_비교표.png)
//   npm run deliver [-- 이름 …]             결과를 다른 프로젝트로 복사 (kit.local.json의 deliver)
//   npm run doctor                         준비 상태 점검 (Blender, API 키, 폴더)
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { loadConfig, itemSettings } from './config.mjs';
import { log, sleep, scanInput, loadState } from './util.mjs';
import { findBlender, blenderVersion } from './blender.mjs';
import { ensureRaw, finish, rawNeed, paths } from './pipeline.mjs';
import { makeSheet } from './images.mjs';
import { deliver } from './deliver.mjs';
import { writeGallery, serve } from './viewer.mjs';

const argv = process.argv.slice(2), cmd = argv[0] || 'make';
const flags = new Set(argv.filter((a) => a.startsWith('--')));
const names = argv.slice(1).filter((a) => !a.startsWith('--'));
const cfg = loadConfig();

function pick(all) {
  if (!names.length) return [...all.values()];
  const miss = names.filter((n) => !all.has(n)); if (miss.length) log(`input에 없는 이름: ${miss.join(', ')}`);
  return names.filter((n) => all.has(n)).map((n) => all.get(n));
}

function needBlender() {
  const bin = findBlender(cfg);
  if (!bin) throw new Error('Blender를 찾지 못했어요. Blender를 설치하거나 .env의 BLENDER_PATH에 실행 파일 경로를 적어 주세요');
  return bin;
}

async function ask(q) {
  if (!process.stdin.isTTY) { log('터미널에서 직접 실행한 게 아니라 물어볼 수 없어서 만들지 않아요. 바로 만들려면 --yes'); return false; }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(q); rl.close();
  return /^(y|yes|네|ㅇ|응)$/i.test(a.trim());
}

/* 크레딧을 쓸지 정하기: --yes 또는 autoApprove면 바로, 아니면 물어봄. maxPerRun을 넘지 않음 */
async function approve(gens, { interactive }) {
  if (!gens.length) return [];
  const G = cfg.generation, list = gens.slice(0, G.maxPerRun);
  if (gens.length > list.length) log(`한 번에 최대 ${G.maxPerRun}개만 만들어요 (generation.maxPerRun). 나머지 ${gens.length - list.length}개는 다음에`);
  const tiers = [...new Set(list.map((it) => itemSettings(cfg, it.name).tier))].join(', ');
  const msg = `Hyper3D로 새로 만들 그림 ${list.length}개: ${list.map((i) => i.name).join(', ')}\n등급 ${tiers}, 한 개에 크레딧 약 0.5 (등급·옵션에 따라 더 들 수 있음)`;
  if (flags.has('--yes') || G.autoApprove) { log(msg); return list; }
  if (!interactive) { log(msg + '\n→ 자동으로는 만들지 않아요. 터미널에서 npm run make 를 실행해 승인하거나, kit.local.json에 generation.autoApprove: true'); return []; }
  console.log(msg);
  return (await ask('크레딧을 써서 만들까요? (y/N) ')) ? list : [];
}

async function make(items, { interactive = true } = {}) {
  if (!items.length) { log(`처리할 파일이 없어요. ${path.relative(process.cwd(), cfg.inputDir) || cfg.inputDir} 폴더에 그림(이름.png)이나 3D(이름.glb)를 넣어 주세요`); return; }
  const bin = needBlender();
  const gens = items.filter((it) => rawNeed(cfg, it) === 'generate');
  const ok = new Set((await approve(gens, { interactive })).map((i) => i.name));
  // 1) 원본 3D: 생성은 동시에 진행 (몇 분씩 걸려서), 실패해도 다른 항목은 계속
  const raws = await Promise.allSettled(items.map((it) => ensureRaw(cfg, it, { allowGenerate: ok.has(it.name) })));
  const ready = [], failed = [], waiting = [];
  raws.forEach((r, i) => { const it = items[i]; if (r.status === 'rejected') failed.push([it.name, r.reason.message]); else if (r.value) ready.push(it); else waiting.push(it.name); });
  // 2) 촬영·웹용 파일: 하나씩
  for (const it of ready) {
    try { await finish(cfg, bin, it, { force: flags.has('--force') }); }
    catch (e) { failed.push([it.name, e.message]); }
  }
  if (ready.length) { await sheet(); const g = writeGallery(cfg); log(`갤러리: ${g.out} (보려면 npm run view)`); }
  if (cfg.deliver && cfg.deliver.enabled) deliver(cfg, ready.map((i) => i.name));
  log(`끝: 완료 ${ready.length - failed.filter(([n]) => ready.some((r) => r.name === n)).length}, 생성 대기 ${waiting.length}, 실패 ${failed.length}`);
  if (waiting.length) log(`  생성 대기: ${waiting.join(', ')}`);
  for (const [n, m] of failed) log(`  실패 ${n}: ${m}`);
  if (failed.length) process.exitCode = 1;
}

async function sheet() {
  const all = scanInput(cfg.inputDir), rows = [];
  for (const it of [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'))) {
    const P = paths(cfg, it.name); if (fs.existsSync(P.preview)) rows.push({ name: it.name, image: it.image, render: P.preview });
  }
  if (!rows.length) return;
  const out = path.join(cfg.outputDir, '_비교표.png'); await makeSheet(rows, out); log(`비교표: ${out}`);
}

function status() {
  const all = scanInput(cfg.inputDir);
  if (!all.size) { log('input 폴더가 비어 있어요'); return; }
  const label = { file: '넣은 3D', ready: '있음', generate: '만들어야 함', resume: '생성 중', none: '-' };
  console.log('이름\t원본 3D\t미리보기\t웹 3D\t웹 사진\t설정');
  for (const it of [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'ko'))) {
    const P = paths(cfg, it.name), S = itemSettings(cfg, it.name), st = loadState(P.dir), has = (f) => (fs.existsSync(f) ? 'O' : '-');
    const raw = rawNeed(cfg, it) === 'file' && !fs.existsSync(P.raw) ? '넣은 3D(처리 전)' : label[rawNeed(cfg, it)];
    console.log(`${it.name}\t${raw}\t${has(P.preview)}\t${fs.existsSync(P.web) ? ((st.build?.bytes || fs.statSync(P.web).size) / 1048576).toFixed(2) + 'MB' : '-'}\t${has(P.thumb)}\t${S.preset}${S.style.color === 'plaster' ? ` 무늬 ${S.style.texMix}` : ''}${S.cut ? ', 받침 자르기' : ''}`);
  }
}

async function doctor() {
  const ok = (b, m) => console.log(`${b ? '✔' : '✘'} ${m}`);
  const major = Number(process.versions.node.split('.')[0]); ok(major >= 20, `Node.js ${process.versions.node} (20 이상 필요)`);
  const bin = findBlender(cfg); ok(!!bin, bin ? `Blender: ${blenderVersion(bin) || '?'} (${bin})` : 'Blender를 찾지 못함 → 설치하거나 .env의 BLENDER_PATH');
  let sharpOk = true; try { await import('sharp'); } catch { sharpOk = false; } ok(sharpOk, sharpOk ? 'sharp, glTF Transform 설치됨' : 'npm install 이 필요해요');
  const key = process.env.HYPER3D_API_KEY; ok(!!key, key ? `Hyper3D API 키 있음 (${key.slice(0, 4)}…, 등급 ${cfg.generation.tier})` : 'Hyper3D API 키 없음 → 그림만 넣으면 만들 수 없어요. 이름.glb를 직접 넣거나 .env에 키를 넣어 주세요');
  fs.mkdirSync(cfg.inputDir, { recursive: true }); fs.mkdirSync(cfg.outputDir, { recursive: true });
  ok(true, `input: ${cfg.inputDir} (${scanInput(cfg.inputDir).size}개)`);
  ok(true, `output: ${cfg.outputDir}`);
  if (cfg.deliver?.enabled) ok(true, `deliver 켜짐: ${Object.keys(cfg.deliver.ids || {}).length}명 → ${cfg.deliver.model}`);
}

/* 지켜보기: 3초마다 input을 살피고, 크기가 그대로인(복사가 끝난) 새 파일·바뀐 파일만 처리 */
async function watch() {
  log(`지켜보는 중: ${cfg.inputDir}  (끄려면 Ctrl + C)`);
  if (!cfg.generation.autoApprove) log('그림을 새로 3D로 만드는 일은 크레딧이 들어서 자동으로 하지 않아요. 승인하려면 다른 창에서 npm run make');
  const seen = new Map(), sizes = new Map(); let busy = false;
  const sig = (f) => { const s = fs.statSync(f); return `${s.size}:${s.mtimeMs}`; };
  for (;;) {
    if (!busy) {
      const all = scanInput(cfg.inputDir), todo = [];
      for (const it of all.values()) {
        const files = [it.image, it.glb].filter(Boolean), now = files.map(sig).join('|');
        const stable = sizes.get(it.name) === now; sizes.set(it.name, now);
        if (stable && seen.get(it.name) !== now) { todo.push(it); seen.set(it.name, now); }
      }
      if (todo.length) {
        busy = true;
        log(`새 파일·바뀐 파일: ${todo.map((t) => t.name).join(', ')}`);
        try { await make(todo, { interactive: false }); } catch (e) { log('오류: ' + e.message); }
        busy = false;
      }
    }
    await sleep(3000);
  }
}

try {
  if (cmd === 'make') await make(pick(scanInput(cfg.inputDir)));
  else if (cmd === 'watch') await watch();
  else if (cmd === 'status') status();
  else if (cmd === 'sheet') await sheet();
  else if (cmd === 'deliver') deliver(cfg, names.length ? names : [...scanInput(cfg.inputDir).keys()]);
  else if (cmd === 'doctor') await doctor();
  else if (cmd === 'view') serve(cfg, Number(process.env.KIT_PORT) || 8790);
  else { console.log('명령어: make, watch, view, status, sheet, deliver, doctor'); process.exitCode = 1; }
} catch (e) { log('오류: ' + e.message); process.exitCode = 1; }
