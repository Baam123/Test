/* Mặt quân Mạt chược vẽ bằng SVG (không cần file ảnh). Khung 60 × 80, tâm (30, 40).
   Thân quân trắng bóng viền ngọc nằm ở css/matchuoc.css. Chữ Hán viết kiểu bút lông (glyphs.js), hình Sách và Văn màu tươi. */
import { CJK, LAT, REF } from './glyphs.js';
import { kindOf, tileName } from './rules.js';

const P = { red: '#d11f2f', green: '#0b8a46', blue: '#1362c4', gold: '#c8961e', paper: '#ffffff' };   // màu hình
const INK = { black: '#1b2440', red: '#a11d1d', green: '#1d5c37' };                                  // màu chữ, trầm như mực viết
const f = (n) => +n.toFixed(2);

/* một chữ: size = chiều cao của một chữ Hán đầy đủ, tâm khung chữ đặt đúng (cx, cy).
   weight tô thêm viền cùng màu cho nét đậm hơn, để quân nhỏ trên bàn vẫn đọc được */
function glyph(set, ref, ch, cx, cy, size, fill, weight = 0) {
  const k = size / ref, { d, b } = set[ch];
  return `<path transform="translate(${f(cx - k * (b[0] + b[2]) / 2)} ${f(cy + k * (b[1] + b[3]) / 2)}) scale(${+k.toFixed(5)} ${-k.toFixed(5)})" d="${d}" fill="${fill}"${weight ? ` stroke="${fill}" stroke-width="${weight}" stroke-linejoin="round"` : ''}/>`;
}
const han = (ch, cx, cy, size, fill) => glyph(CJK, REF.cjk, ch, cx, cy, size, fill, 26);
/* số / chữ nhỏ ở góc trái trên, không đụng vào hình giữa quân */
const corner = (txt, fill) => glyph(LAT, REF.lat, txt, 7.2, 8.4, 9.5, fill);

/* ---------- Sách: đốt trúc ---------- */
function stick(x, y, h, w, col, angle = 0) {
  const c = P[col];
  const x0 = x - w / 2, y0 = y - h / 2;
  const band = (yy) => `<rect x="${f(x0 - 1.1)}" y="${f(yy - 1.35)}" width="${f(w + 2.2)}" height="2.7" rx="1.35" fill="${c}"/>`;
  let out = `<rect x="${f(x0)}" y="${f(y0)}" width="${w}" height="${h}" rx="${f(w * .42)}" fill="${c}"/>` + band(y0 + 1.6) + band(y) + band(y0 + h - 1.6);
  out += `<rect x="${f(x - w * .28)}" y="${f(y0 + 3.4)}" width="${f(w * .22)}" height="${f(h - 6.8)}" rx="${f(w * .11)}" fill="#fff" opacity=".65"/>`;
  return angle ? `<g transform="rotate(${angle} ${x} ${y})">${out}</g>` : out;
}

const STICKS = {
  2: [[30, 23, 27, 10], [30, 57, 27, 10]],
  3: [[30, 23, 27, 9], [19, 57, 27, 9], [41, 57, 27, 9]],
  4: [[19, 23, 27, 9], [41, 23, 27, 9], [19, 57, 27, 9], [41, 57, 27, 9]],
  5: [[15, 23, 26, 7.6], [45, 23, 26, 7.6], [30, 40, 26, 7.6, 'red'], [15, 57, 26, 7.6], [45, 57, 26, 7.6]],
  6: [[15, 23, 27, 7.6], [30, 23, 27, 7.6], [45, 23, 27, 7.6], [15, 57, 27, 7.6], [30, 57, 27, 7.6], [45, 57, 27, 7.6]],
  7: [[30, 17, 18, 7, 'red'], [15, 40.5, 19, 7], [30, 40.5, 19, 7], [45, 40.5, 19, 7], [15, 62.5, 19, 7], [30, 62.5, 19, 7], [45, 62.5, 19, 7]],
  /* 8 sách kiểu cổ: hàng trên chữ M, hàng dưới chữ W */
  8: [[12.5, 23, 27, 6], [23.5, 23, 28, 6, 'green', -30], [36.5, 23, 28, 6, 'green', 30], [47.5, 23, 27, 6],
    [12.5, 57, 27, 6], [23.5, 57, 28, 6, 'green', 30], [36.5, 57, 28, 6, 'green', -30], [47.5, 57, 27, 6]],
  9: [[15, 18, 19, 7], [30, 18, 19, 7, 'red'], [45, 18, 19, 7], [15, 40, 19, 7], [30, 40, 19, 7, 'red'], [45, 40, 19, 7], [15, 62, 19, 7], [30, 62, 19, 7, 'red'], [45, 62, 19, 7]],
};

/* 1 sách: con chim đậu cành trúc (kiểu cổ) */
function bird() {
  return '<g transform="translate(-1.6 .6)">'
    + `<path d="M25 47C17 50 11 58 9 70C17 66 25 60 29 52Z" fill="${P.green}"/>`
    + `<path d="M28 50C23 57 21 63 22 71C28 66 32 59 33 52Z" fill="${P.blue}"/>`
    + `<path d="M23 45C15 45 10 49 7 56C15 56 22 53 27 49Z" fill="${P.red}"/>`
    + `<path d="M36 25C47 30 49 45 42 53C36 60 23 58 23 48C23 38 31 36 31 27Z" fill="${P.green}"/>`
    + `<path d="M40 36C45 42 43 51 36 54C33 49 35 40 40 36Z" fill="${P.red}"/>`
    + `<path d="M27 40C35 38 39 44 36 52C31 53 26 49 27 40Z" fill="${P.blue}" stroke="${P.paper}" stroke-width="1.2"/>`
    + `<path d="M29 44q3 1 5 4M28 47q2 1 4 3" stroke="${P.paper}" stroke-width=".9" fill="none" stroke-linecap="round"/>`
    + `<circle cx="37" cy="23" r="9.4" fill="${P.green}"/>`
    + `<path d="M45 21L56 25L45 28Z" fill="${P.gold}"/>`
    + `<path d="M33 16Q30 10 25 10M37 14.5Q37 9 34 7M41 15Q44 10 43 7" stroke="${P.red}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`
    + `<circle cx="25" cy="10" r="1.8" fill="${P.red}"/><circle cx="34" cy="7" r="1.8" fill="${P.red}"/><circle cx="43" cy="7" r="1.8" fill="${P.red}"/>`
    + `<circle cx="39.5" cy="21.5" r="3" fill="#fff"/><circle cx="40" cy="21.5" r="1.7" fill="#111"/>`
    + `<path d="M31 56V66M38 54V66M28 66h6M35 66h6" stroke="${P.gold}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`
    + `<rect x="15" y="67.5" width="34" height="5" rx="2.5" fill="${P.green}"/><rect x="31" y="66.8" width="2.6" height="6.4" rx="1.2" fill="${P.green}"/>`
    + '</g>';
}
/* ---------- Văn: đồng tiền ---------- */
const ring = (n, r, rad, col, x, y, turn = 0) => Array.from({ length: n }, (_, i) => {
  const a = (i / n) * Math.PI * 2 + turn;
  return `<circle cx="${f(x + Math.cos(a) * rad)}" cy="${f(y + Math.sin(a) * rad)}" r="${f(r)}" fill="${col}"/>`;
}).join('');

function coin(x, y, r, col) {
  const c = P[col];
  const circle = (rr, fill) => `<circle cx="${x}" cy="${y}" r="${f(rr)}" fill="${fill}"/>`;
  return `<circle cx="${x}" cy="${f(y + r * .1)}" r="${f(r)}" fill="#00000030"/>` + circle(r, c) + circle(r * .72, '#fff') + circle(r * .55, c) + circle(r * .26, P.paper) + circle(r * .14, c)
    + `<path d="M${f(x - r * .78)} ${f(y - r * .18)}A${f(r * .8)} ${f(r * .8)} 0 0 1 ${f(x - r * .1)} ${f(y - r * .8)}" stroke="#fff" stroke-width="${f(r * .15)}" stroke-linecap="round" fill="none" opacity=".75"/>`;
}
/* 1 văn: đồng tiền lớn nhiều vòng */
function bigCoin() {
  const circle = (r, fill) => `<circle cx="30" cy="40" r="${r}" fill="${fill}"/>`;
  return circle(22, P.green) + circle(19.5, P.paper) + ring(18, 1.7, 16.4, P.green, 30, 40) + circle(13, P.red) + circle(10.4, P.paper)
    + ring(8, 2.3, 6.6, P.red, 30, 40) + circle(3.6, P.blue)
    + '<path d="M11 34A20 20 0 0 1 24 21" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".8"/>';
}

const G_ = 'green', B_ = 'blue', R_ = 'red';
const DOTS = {
  2: [12.5, [[30, 24, G_], [30, 56, B_]]],
  3: [9.4, [[16, 19, B_], [30, 40, R_], [44, 61, G_]]],
  4: [10.4, [[18, 25, B_], [42, 25, G_], [18, 55, G_], [42, 55, B_]]],
  5: [9.4, [[17, 21, B_], [43, 21, G_], [30, 40, R_], [17, 59, G_], [43, 59, B_]]],
  6: [9, [[19.5, 19, G_], [40.5, 19, G_], [19.5, 42, R_], [40.5, 42, R_], [19.5, 61, R_], [40.5, 61, R_]]],
  7: [7.1, [[15, 15, G_], [30, 22, G_], [45, 29, G_], [20, 48, R_], [40, 48, R_], [20, 64.5, R_], [40, 64.5, R_]]],
  8: [7.3, [[20, 16, B_], [40, 16, B_], [20, 32, B_], [40, 32, B_], [20, 48, B_], [40, 48, B_], [20, 64, B_], [40, 64, B_]]],
  9: [7.3, [[14, 21, G_], [30, 21, G_], [46, 21, G_], [14, 40, R_], [30, 40, R_], [46, 40, R_], [14, 59, B_], [30, 59, B_], [46, 59, B_]]],
};

/* ---------- hình hoa ---------- */
const petals = (n, x, y, rx, ry, off, col, turn = 0) => Array.from({ length: n }, (_, i) => `<ellipse cx="${x}" cy="${f(y - off)}" rx="${rx}" ry="${ry}" fill="${col}" transform="rotate(${f(turn + (360 / n) * i)} ${x} ${y})"/>`).join('');
const leaf = (x, y, len, ang, col) => `<path d="M${x} ${y}q${f(len / 2)} ${f(-len / 4)} ${len} 0q${f(-len / 2)} ${f(len / 4)} ${-len} 0z" fill="${col}" transform="rotate(${ang} ${x} ${y})"/>`;
function motif(i, x, y) {
  const pink = '#f0527a', yellow = '#f2a60c', violet = '#8b47c9';
  switch (i) {
    case 0: return petals(5, x, y, 4.4, 6, 6.2, pink) + `<circle cx="${x}" cy="${y}" r="3.2" fill="${yellow}"/>`;
    case 1: return leaf(x - 13, y + 8, 26, 0, P.green) + [-64, -32, 0, 32, 64].map((a) => `<path d="M${x} ${y + 7}q-5.5 -8 0 -18q5.5 10 0 18z" fill="${pink}" stroke="${P.paper}" stroke-width=".8" transform="rotate(${a} ${x} ${y + 7})"/>`).join('');
    case 2: return `<path d="M${x} ${y - 13}l3 7 5-3-1 8 7-1-5 7 4 3-9 2 1 4-4-3v4h-2v-4l-4 3 1-4-9-2 4-3-5-7 7 1-1-8 5 3z" fill="#ee6316"/>`;
    case 3: return [0, 60, 120].map((a) => `<path d="M${x} ${y - 12}V${y + 12}M${x - 4} ${y - 10}L${x} ${y - 6}L${x + 4} ${y - 10}M${x - 4} ${y + 10}L${x} ${y + 6}L${x + 4} ${y + 10}" stroke="${P.blue}" stroke-width="2" stroke-linecap="round" fill="none" transform="rotate(${a} ${x} ${y})"/>`).join('');
    case 4: return `<path d="M${x - 17} ${y + 11}Q${x - 2} ${y + 7} ${x + 14} ${y - 9}M${x - 3} ${y + 5}l8 6" stroke="#6b4226" stroke-width="2.6" fill="none" stroke-linecap="round"/>`
      + [[x - 9, y + 2], [x + 9, y - 3]].map(([a, b]) => petals(5, a, b, 3, 3.6, 3.8, P.red) + `<circle cx="${a}" cy="${b}" r="1.9" fill="${yellow}"/>`).join('');
    case 5: return `<path d="M${x - 2} ${y + 13}Q${x - 6} ${y - 6} ${x - 18} ${y - 4}M${x} ${y + 13}Q${x + 3} ${y - 4} ${x + 18} ${y - 2}M${x + 1} ${y + 13}Q${x + 6} ${y + 2} ${x + 15} ${y + 10}" stroke="${P.green}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`
      + petals(5, x - 1, y - 4, 2.4, 5, 4.6, violet) + `<circle cx="${x - 1}" cy="${y - 4}" r="2" fill="${yellow}"/>`;
    case 6: return petals(16, x, y, 1.9, 6.6, 6.4, yellow) + petals(10, x, y, 1.7, 4.4, 3.8, '#f07d0a', 18) + `<circle cx="${x}" cy="${y}" r="2.6" fill="${P.red}"/>`;
    default: return `<g transform="translate(1.6 0)">${stick(x - 4, y, 27, 5.4, 'green') + leaf(x - 1, y - 5, 17, -28, P.green) + leaf(x - 1, y - 3, 18, 8, P.green) + leaf(x - 7, y + 5, 14, 205, P.green)}</g>`;
  }
}

/* thu nhỏ quanh tâm nên vẫn cân giữa mà chừa được góc cho số */
const fit = (body) => `<g transform="translate(30 40) scale(.855) translate(-30 -40)">${body}</g>`;
const NUM = '一二三四五六七八九';
function art(k) {
  const n = (k % 9) + 1;
  if (k < 9) return han(NUM[n - 1], 30, 21.8, 27, INK.black) + han('萬', 30, 54, 31, INK.red) + corner(String(n), INK.black);
  if (k < 18) {
    const body = n === 1 ? bird() : fit(STICKS[n].map(([x, y, h, w, c = 'green', a = 0]) => stick(x, y, h, w, c, a)).join(''));
    return body + corner(String(n), P.green);
  }
  if (k < 27) {
    const body = n === 1 ? bigCoin() : fit(DOTS[n][1].map(([x, y, c]) => coin(x, y, DOTS[n][0], c)).join(''));
    return body + corner(String(n), P.blue);
  }
  if (k < 31) return han('東南西北'[k - 27], 30, 41, 44, INK.black) + corner('ĐNTB'[k - 27], INK.red);
  if (k === 31) return han('中', 30, 40, 50, INK.red);
  if (k === 32) return han('發', 30, 40, 46, INK.green);
  if (k === 33) {
    const frame = (x, y, w, h, sw, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="none" stroke="${P.blue}" stroke-width="${sw}"/>`;
    const dots = [[11, 14], [43, 14], [11, 60], [43, 60]].map(([x, y]) => `<rect x="${x}" y="${y}" width="6" height="6" rx="1.4" fill="${P.blue}"/>`).join('');
    return frame(14, 17, 32, 46, 3, 3) + frame(19, 22, 22, 36, 1.4, 2) + dots;
  }
  const i = k - 34, col = i < 4 ? INK.red : INK.green;
  return han('春夏秋冬梅蘭菊竹'[i], 30.5, 25, 31, col) + motif(i, 30, 57) + corner(String((i % 4) + 1), col);
}

const cache = new Map();
export function face(id) {
  const k = kindOf(id);
  if (!cache.has(k)) cache.set(k, `<svg viewBox="0 0 60 80" aria-hidden="true">${art(k)}</svg>`);
  return cache.get(k);
}
/* một quân bài; tag 'button' cho quân bấm được */
export const tile = (id, cls = '', tag = 'span') => `<${tag}${tag === 'button' ? ' type="button"' : ''} class="mjt${cls}" data-i="${id}" aria-label="${tileName(id)}">${face(id)}</${tag}>`;
export const back = (cls = '') => `<span class="mjt back${cls}"></span>`;
