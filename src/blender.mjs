// Blender를 화면 없이 실행. 설정은 JSON 파일로 넘김 (--factory-startup: 설치된 추가 기능이 오류를 내지 않게)
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { ROOT } from './config.mjs';

export function findBlender(cfg) {
  const cand = [cfg.blender, process.env.BLENDER_PATH].filter(Boolean);
  if (process.platform === 'win32') {
    const base = 'C:/Program Files/Blender Foundation';
    if (fs.existsSync(base)) {
      const vers = fs.readdirSync(base).filter((d) => /^Blender/.test(d))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const v of vers) cand.push(path.join(base, v, 'blender.exe'));
    }
  } else if (process.platform === 'darwin') cand.push('/Applications/Blender.app/Contents/MacOS/Blender');
  for (const c of cand) if (fs.existsSync(c)) return c;
  const which = spawnSync(process.platform === 'win32' ? 'where' : 'which', ['blender'], { encoding: 'utf8' });
  if (which.status === 0) return which.stdout.split(/\r?\n/)[0].trim();
  return null;
}

export function blenderVersion(bin) {
  const r = spawnSync(bin, ['--factory-startup', '-b', '--version'], { encoding: 'utf8' });
  return (r.stdout || '').split(/\r?\n/).find((l) => /^Blender \d/.test(l)) || null;
}

/* script = blender 폴더의 파일 이름, job = 넘길 설정. 성공하면 KIT_OK 줄이 나옴 */
export function runBlender(bin, script, job, jobFile) {
  fs.writeFileSync(jobFile, JSON.stringify(job, null, 2));
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['--factory-startup', '-b', '-P', path.join(ROOT, 'blender', script), '--', jobFile], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      const notes = out.split(/\r?\n/).filter((l) => l.startsWith('KIT_'));
      if (notes.some((l) => l.startsWith('KIT_OK'))) return resolve(notes);
      const tail = out.split(/\r?\n/).filter((l) => /Error|Traceback|KIT_/.test(l)).slice(-8).join('\n');
      reject(new Error(`Blender ${script} 실패 (종료 코드 ${code})\n${tail}`));
    });
  });
}
