/* Poker Texas Hold'em: chấm bài (hàm thuần).
   Lá bài: id = hạng * 4 + chất, hạng 0..12 = 2,3,…,10,J,Q,K,A ; chất ♠ ♣ ♦ ♥.
   Điểm một bộ 5 lá là mảng [loại, các số phụ…], so sánh từng phần tử. Loại: 0 mậu thầu, 1 đôi, 2 thú (hai đôi), 3 sám, 4 sảnh, 5 thùng, 6 cù lũ, 7 tứ quý, 8 thùng phá sảnh. */
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const SUITS = ['♠', '♣', '♦', '♥'];
export const CAT_NAMES = ['Mậu thầu', 'Một đôi', 'Hai đôi', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'];
export const newDeck = () => Array.from({ length: 52 }, (_, i) => i);

export function score5(c) {
  const r = c.map((x) => x >> 2).sort((a, b) => b - a);
  const flush = c.every((x) => (x & 3) === (c[0] & 3));
  let straight = false, top = r[0];
  if (new Set(r).size === 5) {
    if (r[0] - r[4] === 4) straight = true;
    else if (r[0] === 12 && r[1] === 3 && r[4] === 0) { straight = true; top = 3; }      // A-2-3-4-5
  }
  if (straight && flush) return [8, top];
  const cnt = {}; r.forEach((x) => { cnt[x] = (cnt[x] || 0) + 1; });
  const g = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a] || b - a);   // nhóm theo số lá rồi theo hạng
  const shape = g.map((x) => cnt[x]).join('');
  if (shape === '41') return [7, g[0], g[1]];
  if (shape === '32') return [6, g[0], g[1]];
  if (flush) return [5, ...r];
  if (straight) return [4, top];
  if (shape === '311') return [3, g[0], g[1], g[2]];
  if (shape === '221') return [2, g[0], g[1], g[2]];
  if (shape === '2111') return [1, g[0], g[1], g[2], g[3]];
  return [0, ...r];
}
export function cmp(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
  return 0;
}
/* Tốt nhất trong 5–7 lá */
export function best(cards) {
  const n = cards.length;
  if (n === 5) return score5(cards);
  let bs = null;
  const pick = [];
  (function rec(s) {
    if (pick.length === 5) { const sc = score5(pick.map((i) => cards[i])); if (!bs || cmp(sc, bs) > 0) bs = sc; return; }
    for (let i = s; i < n; i++) { pick.push(i); rec(i + 1); pick.pop(); }
  })(0);
  return bs;
}
export const scoreName = (s) => (s[0] === 8 && s[1] === 12 ? 'Sảnh chúa' : CAT_NAMES[s[0]]);
export const handName = (cards) => (cards.length >= 5 ? scoreName(best(cards)) : '');
