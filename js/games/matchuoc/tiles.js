/* Mặt quân Mạt chược vẽ bằng SVG (không cần file ảnh). Khung vẽ 30 × 40.
   Sách và Văn vẽ đúng số que / số chấm, kèm số nhỏ ở góc cho dễ đọc. */
import { kindOf, tileName } from './rules.js';

const INK = '#14254a', RED = '#c0262f', GREEN = '#17793f', BLUE = '#1c4f9c';
const text = (x, y, size, fill, s, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" font-weight="800"${extra}>${s}</text>`;
const corner = (s, fill = '#6b6252') => text(26, 8.5, 8, fill, s);

/* vị trí que sách: [x, y, màu đỏ?] */
const STICKS = {
  1: { h: 26, w: 6, p: [[15, 23]] },
  2: { h: 13, w: 4, p: [[15, 14], [15, 31]] },
  3: { h: 13, w: 4, p: [[15, 14], [9, 31], [21, 31]] },
  4: { h: 13, w: 4, p: [[9, 14], [21, 14], [9, 31], [21, 31]] },
  5: { h: 12, w: 3.6, p: [[7, 14], [21, 14], [14, 23, 1], [7, 32], [21, 32]] },
  6: { h: 13, w: 3.6, p: [[7, 14], [14, 14], [21, 14], [7, 31], [14, 31], [21, 31]] },
  7: { h: 9, w: 3.4, p: [[14, 9, 1], [8, 21], [15, 21], [22, 21], [8, 33], [15, 33], [22, 33]] },
  8: { h: 13, w: 3.2, p: [[5, 15], [11.6, 15], [18.4, 15], [25, 15], [5, 31], [11.6, 31], [18.4, 31], [25, 31]] },
  9: { h: 9, w: 3.4, p: [[7, 12], [14, 12, 1], [21, 12], [7, 23], [14, 23, 1], [21, 23], [7, 34], [14, 34, 1], [21, 34]] },
};
/* vị trí chấm văn: [x, y, màu] */
const DOTS = {
  1: { r: 10.5, p: [[15, 23, RED]] },
  2: { r: 6.4, p: [[15, 14, GREEN], [15, 31, BLUE]] },
  3: { r: 4.8, p: [[7.5, 11, BLUE], [15, 22, RED], [22.5, 33, GREEN]] },
  4: { r: 4.9, p: [[9, 15, BLUE], [21, 15, GREEN], [9, 31, GREEN], [21, 31, BLUE]] },
  5: { r: 4.4, p: [[8, 13, BLUE], [22, 13, GREEN], [15, 23, RED], [8, 33, GREEN], [22, 33, BLUE]] },
  6: { r: 4.3, p: [[9, 12, GREEN], [21, 12, GREEN], [9, 23.5, RED], [21, 23.5, RED], [9, 34, RED], [21, 34, RED]] },
  7: { r: 3.6, p: [[6, 9, GREEN], [13, 12.5, GREEN], [20, 16, GREEN], [9, 25, RED], [21, 25, RED], [9, 34, RED], [21, 34, RED]] },
  8: { r: 3.7, p: [[9, 9, BLUE], [19, 9, BLUE], [9, 18, BLUE], [21, 18, BLUE], [9, 27, BLUE], [21, 27, BLUE], [9, 36, BLUE], [21, 36, BLUE]] },
  9: { r: 3.6, p: [[7, 13, GREEN], [15, 13, GREEN], [23, 13, GREEN], [7, 23.5, RED], [15, 23.5, RED], [23, 23.5, RED], [7, 34, BLUE], [15, 34, BLUE], [23, 34, BLUE]] },
};

function art(k) {
  const n = k % 9 + 1;
  if (k < 9) return text(15, 20, 19, INK, n) + text(15, 37, 15, RED, '萬');
  if (k < 18) {
    const s = STICKS[n];
    return s.p.map(([x, y, red]) => {
      const c = red ? RED : GREEN;
      return `<rect x="${x - s.w / 2}" y="${y - s.h / 2}" width="${s.w}" height="${s.h}" rx="${s.w / 2}" fill="${c}"/>`
        + `<rect x="${x - s.w / 2 - .7}" y="${y - .8}" width="${s.w + 1.4}" height="1.6" rx=".8" fill="${c}"/>`
        + `<rect x="${x - .45}" y="${y - s.h / 2 + 1.8}" width=".9" height="${s.h - 3.6}" fill="#ffffff8a"/>`;
    }).join('') + corner(n);
  }
  if (k < 27) {
    const d = DOTS[n];
    return d.p.map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="${d.r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${d.r * .62}" fill="#fffdf4"/><circle cx="${x}" cy="${y}" r="${d.r * .34}" fill="${c}"/>`).join('') + corner(n);
  }
  if (k < 31) return text(15, 31, 22, INK, '東南西北'[k - 27]) + corner('ĐNTB'[k - 27]);
  if (k === 31) return text(15, 30, 23, RED, '中');
  if (k === 32) return text(15, 30, 23, GREEN, '發');
  if (k === 33) return `<rect x="6" y="7" width="18" height="27" rx="2.5" fill="none" stroke="${BLUE}" stroke-width="2.6"/><rect x="9.5" y="10.5" width="11" height="20" rx="1" fill="none" stroke="${BLUE}" stroke-width="1"/>`;
  const i = k - 34, c = i < 4 ? RED : GREEN;
  return text(15, 31, 20, c, '春夏秋冬梅蘭菊竹'[i]) + corner(i % 4 + 1, c) + text(6, 9, 8, c, '✿');
}

const cache = new Map();
export function face(id) {
  const k = kindOf(id);
  if (!cache.has(k)) cache.set(k, `<svg viewBox="0 0 30 40" aria-hidden="true">${art(k)}</svg>`);
  return cache.get(k);
}
/* một quân bài; tag 'button' cho quân bấm được */
export const tile = (id, cls = '', tag = 'span') => `<${tag}${tag === 'button' ? ' type="button"' : ''} class="mjt${cls}" data-i="${id}" aria-label="${tileName(id)}">${face(id)}</${tag}>`;
export const back = (cls = '') => `<span class="mjt back${cls}"></span>`;
