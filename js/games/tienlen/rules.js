/* Luật Tiến lên miền Nam (hàm thuần, dễ kiểm thử) */
/* =====================================================================
   Luật Tiến lên miền Nam (hàm thuần, dễ kiểm thử)
   Lá bài = số nguyên 0..51: id = hạng*4 + chất.
   Hạng: 0=3 … 7=10, 8=J, 9=Q, 10=K, 11=A, 12=2.  Chất: 0 ♠ < 1 ♣ < 2 ♦ < 3 ♥.
   id càng lớn, lá càng mạnh.
   ===================================================================== */
export const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];
export const SUITS = ['♠', '♣', '♦', '♥'];
export function analyze(ids) {
  if (!Array.isArray(ids) || !ids.length) return null;
  const a = [...ids].sort((x, y) => x - y);
  const n = a.length, r = a.map((i) => i >> 2), top = a[n - 1];
  if (n === 1) return { type: 'single', len: 1, top };
  if (r.every((x) => x === r[0])) {
    if (n === 2) return { type: 'pair', len: 2, top };
    if (n === 3) return { type: 'triple', len: 3, top };
    if (n === 4) return { type: 'quad', len: 4, top };
    return null;
  }
  if (n >= 3 && r[n - 1] < 12 && r.every((x, i) => i === 0 || x === r[i - 1] + 1)) return { type: 'straight', len: n, top };
  if (n >= 6 && n % 2 === 0 && r[n - 1] < 12) {
    let ok = true;
    for (let i = 0; i < n && ok; i += 2) {
      if (r[i] !== r[i + 1]) ok = false;
      else if (i > 0 && r[i] !== r[i - 2] + 1) ok = false;
    }
    if (ok) return { type: 'dt', len: n / 2, top };
  }
  return null;
}
export function beats(p, c) {
  if (!p || !c) return false;
  if (p.type === c.type && p.len === c.len) return c.top > p.top;
  const heo = (p.top >> 2) === 12;
  if (p.type === 'single' && heo) return (c.type === 'dt' && c.len >= 3) || c.type === 'quad';
  if (p.type === 'pair' && heo) return c.type === 'quad' || (c.type === 'dt' && c.len >= 4);
  if (p.type === 'quad') return c.type === 'dt' && c.len >= 4;
  if (p.type === 'dt' && p.len === 3) return c.type === 'quad' || (c.type === 'dt' && c.len >= 4);   // tứ quý và 4 đôi thông chặt được 3 đôi thông
  return false;
}
export function comboName(c) {
  if (!c) return '';
  const heo = (c.top >> 2) === 12;
  if (c.type === 'single') return heo ? 'heo' : 'lẻ';
  if (c.type === 'pair') return heo ? 'đôi heo' : 'đôi';
  if (c.type === 'triple') return 'ba lá';
  if (c.type === 'quad') return 'tứ quý';
  if (c.type === 'straight') return 'sảnh ' + c.len;
  return c.len + ' đôi thông';
}
export function instantWin(hand) {
  const cnt = Array(13).fill(0);
  hand.forEach((i) => cnt[i >> 2]++);
  if (cnt[12] === 4) return 'Tới trắng: tứ quý heo';
  if (cnt.slice(0, 12).every((x) => x >= 1)) return 'Tới trắng: sảnh rồng';
  if (cnt.reduce((n, x) => n + Math.floor(x / 2), 0) >= 6) return 'Tới trắng: sáu đôi';   // tứ quý tính là 2 đôi
  return null;
}
