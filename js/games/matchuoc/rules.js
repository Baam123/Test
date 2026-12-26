/* Luật Mạt chược, bộ 144 quân có hoa (hàm thuần, dễ kiểm thử).
   Mỗi quân là một số 0..143: id < 136 là quân thường (loại = id >> 2, mỗi loại 4 quân), 136..143 là 8 quân hoa.
   Loại: 0..8 Vạn 1-9 · 9..17 Sách 1-9 · 18..26 Văn 1-9 · 27..30 Đông Nam Tây Bắc · 31..33 Trung Phát Bạch · 34..41 hoa. */
export const kindOf = (id) => (id < 136 ? id >> 2 : 34 + id - 136);
export const isFlower = (id) => id >= 136;
export const WINDS = ['Đông', 'Nam', 'Tây', 'Bắc'];
const HONORS = ['Đông', 'Nam', 'Tây', 'Bắc', 'Trung', 'Phát', 'Bạch'];
const FLOWERS = ['Xuân', 'Hạ', 'Thu', 'Đông', 'Mai', 'Lan', 'Cúc', 'Trúc'];

export function tileName(id) {
  const k = kindOf(id);
  if (k < 27) return (k % 9 + 1) + ' ' + ['Vạn', 'Sách', 'Văn'][(k / 9) | 0];
  return k < 34 ? HONORS[k - 27] : 'hoa ' + FLOWERS[k - 34];
}
export function counts(ids) {
  const c = Array(34).fill(0);
  ids.forEach((id) => { c[kindOf(id)]++; });
  return c;
}
export const sortHand = (ids) => [...ids].sort((a, b) => a - b);

/* Toàn bộ số quân còn lại có ghép hết thành phu (3 giống nhau, hoặc 3 liên tiếp cùng chất) được không */
function allSets(c, i) {
  while (i < 34 && !c[i]) i++;
  if (i === 34) return true;
  if (c[i] >= 3) {
    c[i] -= 3; const ok = allSets(c, i); c[i] += 3;
    if (ok) return true;
  }
  if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
    c[i]--; c[i + 1]--; c[i + 2]--; const ok = allSets(c, i); c[i]++; c[i + 1]++; c[i + 2]++;
    if (ok) return true;
  }
  return false;
}
/* Bài trên tay (kể cả quân ù) đã thành các phu + 1 đôi mắt chưa. Phu đã hạ xuống không tính ở đây nên số lá là 2, 5, 8, 11 hoặc 14 */
export function isWin(ids) {
  if (ids.length % 3 !== 2 || ids.some(isFlower)) return false;
  const c = counts(ids);
  for (let k = 0; k < 34; k++) {
    if (c[k] < 2) continue;
    c[k] -= 2; const ok = allSets(c, 0); c[k] += 2;
    if (ok) return true;
  }
  return false;
}

/* Với quân người khác vừa đánh, tay này làm được gì. canChi: chỉ người ngồi ngay sau người đánh mới được ăn */
export function claimsFor(hand, tile, canChi) {
  const k = kindOf(tile), same = hand.filter((id) => kindOf(id) === k), chi = [];
  if (canChi && k < 27) {
    const r = k % 9;
    for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
      if (r + a < 0 || r + b > 8) continue;
      const x = hand.find((id) => kindOf(id) === k + a), y = hand.find((id) => kindOf(id) === k + b);
      if (x !== undefined && y !== undefined) chi.push([x, y]);
    }
  }
  return { hu: isWin([...hand, tile]), kong: same.length === 3 ? same : null, pong: same.length >= 2 ? same.slice(0, 2) : null, chi };
}
export const hasClaim = (o) => o.hu || !!o.kong || !!o.pong || o.chi.length > 0;

/* Những bộ 4 có thể khui trong lượt của mình: ckong = 4 quân trên tay, akong = thêm quân thứ 4 vào bộ đã phỗng */
export function selfKongs(hand, melds) {
  const c = counts(hand), out = [];
  for (let k = 0; k < 34; k++) if (c[k] === 4) out.push({ type: 'ckong', kind: k });
  melds.forEach((m) => {
    if (m.type === 'pong' && c[kindOf(m.tiles[0])]) out.push({ type: 'akong', kind: kindOf(m.tiles[0]) });
  });
  return out;
}
