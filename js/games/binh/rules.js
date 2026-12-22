/* Luật Binh xập xám. Lá bài: id = hạng*4 + chất; hạng 0..12 = A,2…K; chất ♠ ♣ ♦ ♥.
   Một bài xếp = mảng 13 lá: [0..4] chi 1, [5..9] chi 2, [10..12] chi 3. */
export const CHI = [[0, 5], [5, 10], [10, 13]];
const NAMES = ['Mậu thầu', 'Đôi', 'Thú', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'];
const BONUS = [{ 7: 4, 8: 5 }, { 6: 2, 7: 8, 8: 10 }, { 3: 3 }];
const val = (id) => (id >> 2) ? (id >> 2) + 1 : 14;
export const sortDesc = (h) => [...h].sort((a, b) => val(b) - val(a) || a - b);

/* Sức mạnh 3 hoặc 5 lá thành một số, so sánh trực tiếp (không so chất) */
export function evalHand(c) {
  const n = {};
  c.forEach((id) => { n[val(id)] = (n[val(id)] || 0) + 1; });
  const g = Object.keys(n).map(Number).sort((a, b) => n[b] - n[a] || b - a);
  const a = n[g[0]], b = n[g[1]] || 0;
  let cat = a === 4 ? 7 : a === 3 ? (b === 2 ? 6 : 3) : a === 2 ? (b === 2 ? 2 : 1) : 0, key = g;
  if (c.length === 5) {
    const flush = c.every((id) => (id & 3) === (c[0] & 3));
    const wheel = g.join() === '14,5,4,3,2';               // A-2-3-4-5: chỉ thua 10-J-Q-K-A
    const straight = g.length === 5 && (g[0] - g[4] === 4 || wheel);
    if (straight) key = [wheel ? 13.5 : g[0]];
    if (straight && flush) cat = 8; else if (flush && cat < 5) cat = 5; else if (straight && cat < 4) cat = 4;
  }
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * 15 + (key[i] || 0);
  return s;
}
const catOf = (s) => Math.floor(s / 759375);
export const chiName = (s) => NAMES[catOf(s)];
export const chiPts = (s, i) => BONUS[i][catOf(s)] || 1;
export const strengths = (a) => CHI.map(([x, y]) => evalHand(a.slice(x, y)));
export const isFoul = (a) => { const [p, q, r] = strengths(a); return p < q || q < r; };

/* Tính chi giữa từng cặp người chơi. arr = { cid: [13 lá] } */
export function scoreAll(order, arr) {
  const score = Object.fromEntries(order.map((c) => [c, 0]));
  order.forEach((p, i) => order.slice(i + 1).forEach((q) => {
    const sp = strengths(arr[p]), sq = strengths(arr[q]), fp = isFoul(arr[p]), fq = isFoul(arr[q]);
    let d = 0;
    if (fp || fq) {
      if (fp !== fq) d = (fp ? -2 : 2) * (fp ? sq : sp).reduce((t, s, k) => t + chiPts(s, k), 0);
    } else {
      let w = 0;
      for (let k = 0; k < 3; k++) {
        const x = Math.sign(sp[k] - sq[k]);
        w += x;
        if (x) d += x * chiPts(x > 0 ? sp[k] : sq[k], k);
      }
      if (Math.abs(w) === 3) d *= 2;                        // sập hầm
    }
    score[p] += d; score[q] -= d;
  }));
  return score;
}

/* Xếp tự động: thử mọi cách chia không lủng, lấy cách mạnh nhất (ước lượng) */
export function bestArrange(h) {
  const ev = [], fives = [];
  const pick = (m) => h.filter((_, i) => m >> i & 1);
  for (let m = 0; m < 8192; m++) {
    const c = pick(m);
    if (c.length === 5) fives.push(m);
    if (c.length === 5 || c.length === 3) ev[m] = evalHand(c);
  }
  const power = (s, i) => (s / 759375) * [1, 1.3, 1.8][i] + (chiPts(s, i) - 1);
  let best = -1, out = sortDesc(h);
  for (const x of fives) for (const y of fives) {
    if (x & y || ev[x] < ev[y]) continue;
    const z = 8191 & ~(x | y);
    if (ev[y] < ev[z]) continue;
    const t = power(ev[x], 0) + power(ev[y], 1) + power(ev[z], 2);
    if (t > best) { best = t; out = [x, y, z].flatMap((m) => sortDesc(pick(m))); }
  }
  return out;
}
