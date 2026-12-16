// 설정 읽기: kit.config.json(저장소에 올라감) ← kit.local.json(내 컴퓨터 전용, 학생별 설정·경로) 순서로 덮어씀
// .env(비밀 값)도 여기서 읽어 process.env에 넣음
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJSON(file) {
  if (!fs.existsSync(file)) return {};
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { throw new Error(`${path.basename(file)}을(를) 읽지 못했어요: ${e.message}`); }
}

function merge(a, b) {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out && typeof out[k] === 'object' && !Array.isArray(out[k]) && out[k] !== null ? merge(out[k], v) : v;
  return out;
}

function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const v = m[2].replace(/^["']|["']$/g, '');
    if (!(m[1] in process.env)) process.env[m[1]] = v;
  }
}

export function loadConfig() {
  loadEnv();
  const cfg = merge(readJSON(path.join(ROOT, 'kit.config.json')), readJSON(path.join(ROOT, 'kit.local.json')));
  cfg.inputDir = path.resolve(ROOT, cfg.input || 'input');
  cfg.outputDir = path.resolve(ROOT, cfg.output || 'output');
  return cfg;
}

/* 한 항목(파일 이름)의 최종 설정: 전체 style에 items[이름]을 덮어씀 */
export function itemSettings(cfg, name) {
  const it = (cfg.items && cfg.items[name]) || {};
  return {
    style: { ...cfg.style, ...(it.texMix !== undefined ? { texMix: it.texMix } : {}) },
    cut: !!it.cut,
    prompt: it.prompt || cfg.generation.prompt,
    tier: it.tier || cfg.generation.tier,
  };
}
