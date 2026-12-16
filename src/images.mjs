// 사진: 웹용 webp(빈 테두리를 자르고 바닥을 사진 아래 끝에 붙임) + 원본과 결과를 한 장에 모은 비교표
import fs from 'node:fs';
import sharp from 'sharp';

export async function makeThumb(png, out, T) {
  const t = await sharp(png).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
  const sc = Math.min((T.height - T.top) / t.info.height, (T.width * T.maxWidth) / t.info.width);
  const w = Math.round(t.info.width * sc), h = Math.round(t.info.height * sc);
  const img = await sharp(t.data).resize(w, h, { kernel: 'lanczos3' }).toBuffer();
  await sharp({ create: { width: T.width, height: T.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: img, left: Math.round((T.width - w) / 2), top: T.height - h }])
    .webp({ quality: T.quality, alphaQuality: T.alphaQuality, effort: 6 }).toFile(out);
  return fs.statSync(out).size;
}

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* rows: [{ name, image(원본 그림, 없을 수 있음), render(결과 사진) }] → 위: 원본, 아래: 결과. 한 줄에 최대 7개씩 */
export async function makeSheet(rows, out) {
  const CW = 260, CH = 300, LH = 34, cols = Math.min(7, rows.length) || 1, bands = Math.ceil(rows.length / cols);
  const W = CW * cols, H = bands * (CH * 2 + LH) + 50, parts = [];
  const fit = async (file) => {
    const t = await sharp(file).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true }).catch(() => null);
    if (!t) return null;
    const sc = Math.min((CW - 16) / t.info.width, (CH - 12) / t.info.height);
    const w = Math.round(t.info.width * sc), h = Math.round(t.info.height * sc);
    return { buf: await sharp(t.data).resize(w, h).png().toBuffer(), w, h };
  };
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><style>text{font-family:'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif;fill:#5a4c3c}</style>`
    + `<text x="16" y="32" font-size="18">위: 원본 그림 · 아래: 3D 결과 (같은 석고색·조명·카메라)</text>`;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], cx = (i % cols) * CW, by = 50 + Math.floor(i / cols) * (CH * 2 + LH);
    for (const [file, y] of [[r.image, by], [r.render, by + CH]]) {
      const f = file && fs.existsSync(file) ? await fit(file) : null;
      if (f) parts.push({ input: f.buf, left: cx + Math.round((CW - f.w) / 2), top: y + CH - f.h - 4 });
    }
    svg += `<text x="${cx + CW / 2}" y="${by + CH * 2 + 24}" font-size="16" text-anchor="middle">${esc(r.name)}</text>`;
  }
  svg += '</svg>';
  await sharp({ create: { width: W, height: H, channels: 3, background: '#f3ede2' } })
    .composite([...parts, { input: Buffer.from(svg), left: 0, top: 0 }]).png().toFile(out);
}
