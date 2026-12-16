// Hyper3D Rodin API (그림 → 3D). 문서: https://docs.hyper3d.ai/en/api-specification/rodin-gen2-5
//   제출  POST /rodin     (multipart: images, tier, prompt, …) → { uuid, jobs: { uuids, subscription_key }, consumed }
//   상태  POST /status    { subscription_key } → { jobs: [{ uuid, status: Waiting|Generating|Done|Failed }] }
//   받기  POST /download  { task_uuid } → { list: [{ name, url }] }
// 주의: 거절도 HTTP 201로 올 수 있어서, 본문의 error 칸과 uuid를 꼭 확인함. 429·5xx만 다시 시도하고 본문 오류는 다시 시도하지 않음
import fs from 'node:fs';
import path from 'node:path';
import { log, sleep } from './util.mjs';

const BASE = 'https://api.hyper3d.com/api/v2';

function apiKey() {
  const k = process.env.HYPER3D_API_KEY;
  if (!k) throw new Error('HYPER3D_API_KEY가 없어요. .env.example을 .env로 복사하고 API 키를 넣어 주세요. (키 없이 쓰려면 input에 이름.glb를 직접 넣으세요)');
  return k;
}

async function call(url, init, tries = 5) {
  for (let n = 1; ; n++) {
    let res;
    try { res = await fetch(url, init); }
    catch (e) { if (n >= tries) throw e; await sleep(2000 * n); continue; }
    if (res.status === 429 || res.status >= 500) {
      if (n >= tries) throw new Error(`Hyper3D ${res.status} (여러 번 다시 시도했지만 실패)`);
      const wait = Number(res.headers.get('retry-after')) * 1000 || 3000 * n;
      log(`  Hyper3D가 잠시 바빠요 (${res.status}). ${Math.round(wait / 1000)}초 뒤 다시 시도`); await sleep(wait); continue;
    }
    const text = await res.text(); let body;
    try { body = JSON.parse(text); } catch { throw new Error(`Hyper3D 응답을 읽지 못했어요 (${res.status}): ${text.slice(0, 200)}`); }
    if (!res.ok) throw new Error(`Hyper3D ${res.status}: ${body.error || ''} ${body.message || text.slice(0, 200)}`);
    if (body.error) throw new Error(`Hyper3D 오류 ${body.error}: ${body.message || ''}${HINT[body.error] ? ' → ' + HINT[body.error] : ''}`);
    return body;
  }
}

const HINT = {
  API_SUBSCRIPTION_PLAN_TOO_LOW: '이 등급(tier)은 지금 요금제로 API에서 쓸 수 없어요. kit.config.json의 generation.tier를 낮추거나(예: Gen-2.5-Low) 요금제를 확인하세요',
  API_NO_ACTIVE_SUBSCRIPTION: 'API를 쓸 수 있는 구독이 없어요',
  API_INSUFFICIENT_FUNDS: '크레딧이 부족해요',
  API_PARALLELISM_LIMIT_REACHED: '동시에 만들 수 있는 개수를 넘었어요. 잠시 뒤 다시 실행하세요',
  API_OBJECT_NOT_FOUND_ON_IMAGE: '그림에서 물체를 찾지 못했어요. 배경이 투명하고 석고상이 크게 보이는지 확인하세요',
  IMAGE_CONTENT_VIOLATION: '그림이 이용 정책에 걸렸어요',
};

/* 제출만 함. 반환값(uuid, subscription_key)은 바로 상태 파일에 저장해야 함 (크레딧을 쓴 뒤 끊겨도 결과를 받을 수 있게) */
export async function submit({ image, prompt, tier, extra = {} }) {
  const form = new FormData();
  const ext = path.extname(image).toLowerCase(), type = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[ext] || 'image/png';
  form.append('images', new Blob([fs.readFileSync(image)], { type }), 'image' + ext); // 파일 이름은 영문으로 (한글 이름 문제 피함)
  form.append('tier', tier);
  if (prompt) form.append('prompt', prompt);
  for (const [k, v] of Object.entries(extra)) form.append(k, String(v));
  const body = await call(`${BASE}/rodin`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey()}` }, body: form }, 2);
  if (!body.uuid || !body.jobs || !body.jobs.subscription_key) throw new Error('Hyper3D가 작업 번호를 주지 않았어요: ' + JSON.stringify(body).slice(0, 200));
  return { uuid: body.uuid, subscriptionKey: body.jobs.subscription_key, consumed: body.consumed };
}

/* 모든 작업이 Done이 될 때까지 기다림 (5초부터 최대 30초 간격) */
export async function waitDone({ subscriptionKey, timeoutMin = 25, name = '' }) {
  const until = Date.now() + timeoutMin * 60000; let wait = 5000, last = '';
  for (;;) {
    await sleep(wait);
    const body = await call(`${BASE}/status`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription_key: subscriptionKey }) });
    const jobs = body.jobs || [], states = jobs.map((j) => j.status);
    const now = states.join(',');
    if (now !== last) { log(`  ${name} 생성 상태: ${now || '(없음)'}`); last = now; }
    if (states.includes('Failed')) throw new Error('Hyper3D에서 생성이 실패했어요');
    if (jobs.length && states.every((s) => s === 'Done')) return;
    if (Date.now() > until) throw new Error(`${timeoutMin}분 안에 끝나지 않았어요. 나중에 다시 실행하면 이어서 기다려요`);
    wait = Math.min(30000, wait * 1.5);
  }
}

/* 결과 파일 중 GLB를 받아서 저장 (PBR이 이름에 들어간 것을 먼저 고름) */
export async function download({ uuid, to }) {
  const body = await call(`${BASE}/download`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ task_uuid: uuid }) });
  const glbs = (body.list || []).filter((f) => /\.glb$/i.test(f.name || ''));
  const pick = glbs.find((f) => /pbr/i.test(f.name)) || glbs[0];
  if (!pick) throw new Error('결과에 GLB 파일이 없어요: ' + (body.list || []).map((f) => f.name).join(', '));
  const res = await fetch(pick.url);
  if (!res.ok) throw new Error(`GLB를 받지 못했어요 (${res.status})`);
  fs.writeFileSync(to, Buffer.from(await res.arrayBuffer()));
  return pick.name;
}
