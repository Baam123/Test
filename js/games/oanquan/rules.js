/* Luật Ô ăn quan (hàm thuần, không đụng giao diện).
   Bàn 12 ô xếp vòng tròn: ô 0 và ô 6 là ô quan; ô 1–5 là dân của người số 0; ô 7–11 là dân của người số 1.
   Trạng thái g = { b: [12 số dân mỗi ô], q: [12 số 0/1: ô đó còn quan hay không], s: [điểm người 0, điểm người 1] }.
   Luật đã chốt với người dùng:
     - Quan = 10 điểm, dân = 1 điểm. Mỗi ô dân 5 dân, mỗi ô quan 1 quan.
     - Chọn một ô dân của mình có dân, chọn chiều (+1 / -1), bốc hết rải từng ô một.
     - Rải xong nhìn ô kế: có dân (ô dân) -> bốc lên rải tiếp; gặp ô quan còn quan -> dừng lượt;
       ô kế trống -> ăn ô liền sau nó nếu có (quan non: ô quan có ít hơn 5 dân thì KHÔNG ăn được). Ăn xong, nếu ô kế nữa trống mà sau đó có thể ăn thì ăn tiếp.
     - Tới lượt mà 5 ô dân của mình hết dân: lấy 5 điểm đã ăn rải lại mỗi ô 1 dân (không đủ điểm thì ghi nợ, điểm âm).
     - Cả hai quan bị ăn: hết ván. Dân còn trên bàn về phía ai người đó thu; dân còn trong ô quan thuộc về người ăn quan cuối cùng. */
export const N = 12, QUAN = 10, TOTAL = 70, MAX_MOVES = 150;   // quá 150 nước (hai bên cứ rải vòng vòng) thì chốt ván
export const mod = (i) => ((i % N) + N) % N;
export const sideCells = (seat) => (seat === 0 ? [1, 2, 3, 4, 5] : [7, 8, 9, 10, 11]);
export const newGame = () => ({ b: [0, 5, 5, 5, 5, 5, 0, 5, 5, 5, 5, 5], q: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0], s: [0, 0] });
export const clone = (g) => ({ b: g.b.slice(), q: g.q.slice(), s: g.s.slice() });
export const isOver = (g) => !g.q[0] && !g.q[6];
export const legalMoves = (g, seat) => {
  const out = [];
  for (const c of sideCells(seat)) if (g.b[c] > 0) { out.push({ cell: c, dir: 1 }); out.push({ cell: c, dir: -1 }); }
  return out;
};
export const isLegal = (g, seat, cell, dir) => (dir === 1 || dir === -1) && sideCells(seat).includes(cell) && g.b[cell] > 0;
export const winnerSeat = (g) => (g.s[0] > g.s[1] ? 0 : g.s[1] > g.s[0] ? 1 : null);

const nonEmpty = (g, i) => g.b[i] > 0 || g.q[i] > 0;
const capturable = (g, i) => nonEmpty(g, i) && !(g.q[i] && g.b[i] < 5);

/* Đi một nước. Sửa thẳng g (hãy clone trước nếu cần giữ bản cũ).
   rec (mảng, không bắt buộc) nhận các khung hình để làm hoạt ảnh: { b, q, s, hl, kind, h, x } với kind = pick | sow | cap | refill | end,
   h = số dân đang cầm trên tay, x = 1 nếu vừa ăn quan.
   Trả về { gained, quan, over, last }. Người gọi phải kiểm tra isLegal trước. */
export function applyMove(g, seat, cell, dir, rec) {
  let hand = 0;
  const emit = (kind, hl, x) => { if (rec) rec.push({ b: g.b.slice(), q: g.q.slice(), s: g.s.slice(), hl, kind, h: hand, x: x ? 1 : 0 }); };
  const before = g.s[seat];
  let quan = 0, pos = cell, guard = 0;
  hand = g.b[cell]; g.b[cell] = 0; emit('pick', cell);
  outer: while (guard++ < 400) {
    while (hand > 0) { pos = mod(pos + dir); g.b[pos]++; hand--; emit('sow', pos); }
    const n = mod(pos + dir);
    if (g.q[n]) break;                                   // gặp ô quan còn quan: dừng
    if (g.b[n] > 0) { pos = n; hand = g.b[n]; g.b[n] = 0; emit('pick', n); continue; }
    let p = n;                                           // ô kế trống: thử ăn
    for (;;) {
      const m = mod(p + dir);
      if (!capturable(g, m)) break outer;
      g.s[seat] += g.b[m] + (g.q[m] ? QUAN : 0);
      const wasQ = g.q[m]; if (wasQ) quan++;
      g.b[m] = 0; g.q[m] = 0; emit('cap', m, wasQ);
      const p2 = mod(m + dir);
      if (nonEmpty(g, p2)) break outer;
      p = p2;
    }
  }
  const over = isOver(g);
  if (over) {                                            // thu dân còn lại
    for (const c of sideCells(0)) { g.s[0] += g.b[c]; g.b[c] = 0; }
    for (const c of sideCells(1)) { g.s[1] += g.b[c]; g.b[c] = 0; }
    for (const c of [0, 6]) { g.s[seat] += g.b[c]; g.b[c] = 0; }
    hand = 0; emit('end', null);
  } else {
    const nx = 1 - seat;                                 // người kế tiếp hết dân thì rải lại 5 điểm
    if (sideCells(nx).every((c) => g.b[c] === 0)) {
      g.s[nx] -= 5; for (const c of sideCells(nx)) g.b[c] = 1;
      hand = 0; emit('refill', null);
    }
  }
  return { gained: g.s[seat] - before, quan, over };
}

export const stonesTotal = (g) => g.b.reduce((a, x) => a + x, 0) + QUAN * g.q.reduce((a, x) => a + x, 0) + g.s[0] + g.s[1];

/* Chốt ván khi đã đi quá nhiều nước: mỗi người thu dân phía mình, quan và dân trong ô quan không tính. */
export function forceEnd(g, rec) {
  for (const sd of [0, 1]) for (const c of sideCells(sd)) { g.s[sd] += g.b[c]; g.b[c] = 0; }
  if (rec) rec.push({ b: g.b.slice(), q: g.q.slice(), s: g.s.slice(), hl: null, kind: 'end', h: 0, x: 0 });
}
