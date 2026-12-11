/* Luật Cá ngựa (hàm thuần, không đụng tới giao diện hay mạng).

   Bàn cờ: lưới 15×15, hình chữ thập. Vòng đua 56 ô (14 ô mỗi phần tư, các ô liền kề nhau theo cạnh),
   đi NGƯỢC chiều kim đồng hồ. Có đúng 4 màu (4 ghế 0..3), mỗi màu 4 ngựa. Ghế k xuất phát ở ô số 14k của vòng.

   Vị trí một con ngựa (số nguyên, mỗi ghế có riêng hệ trục của mình):
     -1       đang ở chuồng
     0..55    đang chạy trên vòng (0 = ô xuất phát của ghế đó)
     56..61   đang ở đường vào đích, ô 1..6 (61 = ô số 6 sâu nhất)
   Toạ độ ô trong lưới là [hàng, cột]; ghế 0 ở cạnh dưới, ghế 1 bên phải, ghế 2 trên, ghế 3 bên trái. */

export const SEATS = 4, HORSES = 4, RING_LEN = 56, LANE_LEN = 6;
export const PER_SEAT = RING_LEN / SEATS;      // 14 ô vòng cho mỗi phần tư (khoảng cách giữa hai ô xuất phát)
export const LANE0 = RING_LEN;                 // vị trí của ô đường đích số 1
export const LANE_END = LANE0 + LANE_LEN - 1;  // vị trí ô đường đích số 6 (sâu nhất)
export const GOAL = [LANE0 + 2, LANE0 + 3, LANE0 + 4, LANE0 + 5];   // thắng khi cả 4 ngựa nằm kín 4 ô sâu nhất (ô 3,4,5,6)

/* 56 ô của vòng, bắt đầu từ ô xuất phát của ghế 0, đi ngược chiều kim đồng hồ.
   Phần tư đầu (14 ô: lên cột 8, qua góc trong [8,8], sang phải hết hàng 8, rồi lên ô [7,14]); ba phần tư sau
   là bản xoay 90° của nó: (hàng, cột) → (14 − cột, hàng). */
const Q0 = [[14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8], [8, 8], [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14], [7, 14]];
export const RING = [];
for (let k = 0; k < SEATS; k++) {
  for (const [r, c] of Q0) {
    let y = r, x = c;
    for (let i = 0; i < k; i++) [y, x] = [14 - x, y];
    RING.push([y, x]);
  }
}

/* ô số j (1..6) của đường đích ghế seat */
export function laneCell(seat, j) {
  switch (seat) {
    case 0: return [14 - j, 7];
    case 1: return [7, 14 - j];
    case 2: return [j, 7];
    default: return [7, j];
  }
}

/* chỉ số trên vòng của vị trí p (0..55) của ghế seat */
export const ringIndex = (seat, p) => (PER_SEAT * seat + p) % RING_LEN;
export const START_IDX = (seat) => PER_SEAT * seat;

/* toạ độ [hàng, cột] của vị trí p (0..61) của ghế seat; -1 (chuồng) thì trả null */
export function cellOf(seat, p) {
  if (p < 0) return null;
  if (p < RING_LEN) return RING[ringIndex(seat, p)];
  return laneCell(seat, p - LANE0 + 1);
}

/* ---- xúc xắc ---- */
export const rollDice = (rnd = Math.random) => [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)];
/* số đặc biệt: hai con giống nhau, hoặc 1-6. Số đặc biệt mới được ra quân và được tung tiếp. */
export const isSpecial = (d) => d[0] === d[1] || (Math.min(d[0], d[1]) === 1 && Math.max(d[0], d[1]) === 6);

export const newGame = () => Array.from({ length: SEATS }, () => Array(HORSES).fill(-1));
export const clonePos = (pos) => pos.map((a) => a.slice());
export const isWin = (pos, seat) => pos[seat].every((p) => p >= GOAL[0]);
export const inLane = (p) => p >= LANE0;

/* Ô sâu nhất trong đường đích mà không có ngựa nhà khác chiếm (ngựa h chính nó không tính) */
export function laneTarget(own, h) {
  for (let q = LANE_END; q >= LANE0; q--) {
    let taken = false;
    for (let i = 0; i < HORSES; i++) if (i !== h && own[i] === q) { taken = true; break; }
    if (!taken) return q;
  }
  return LANE0;
}

/* Các ô vòng đang có ngựa của MÀU KHÁC ghế seat (chỉ số trên vòng → số ngựa) */
export function enemyRing(pos, seat) {
  const m = new Map();
  for (let s = 0; s < SEATS; s++) {
    if (s === seat) continue;
    for (let h = 0; h < HORSES; h++) {
      const q = pos[s][h];
      if (q >= 0 && q < RING_LEN) { const r = ringIndex(s, q); m.set(r, (m.get(r) || 0) + 1); }
    }
  }
  return m;
}

/* Đi từ p lên to (cùng ghế) có bị ngựa chắn giữa đường không? KHÔNG được nhảy qua ngựa nào, cùng màu hay khác màu.
   Chỉ tính các ô NẰM GIỮA (p+1..to-1): ô đích có ngựa địch thì là đá chứ không phải bị chặn
   (ô đích có ngựa nhà thì không đi được, xem legalMoves). Ngựa nhà ở vị trí k (trên vòng hay trong đường đích) đều chắn. */
export function isBlocked(own, enemy, seat, p, to) {
  for (let k = p + 1; k < to; k++) {
    if (own.includes(k)) return true;
    if (k < RING_LEN && enemy.has(ringIndex(seat, k))) return true;
  }
  return false;
}

/* Mọi nước đi hợp lệ của ghế seat với cặp xúc xắc dice.
   Mỗi nước: { h, from, to, kind:'exit'|'move'|'step' }. Mảng trả về có thêm .blocked = các ngựa bị chặn
   (đi được nếu không có ngựa chắn giữa đường hoặc đè lên ngựa nhà, nhưng đang bị chắn nên không đi).
   - exit : ra quân (chỉ khi số đặc biệt), ngựa đặt vào ô xuất phát và dừng ở đó. Chỉ liệt kê 1 nước ra quân.
   - move : đi đúng tổng hai xúc xắc (không được vượt quá ô đích sâu nhất còn trống).
            KHÔNG được nhảy ngựa: ngựa nào (cùng màu hay khác màu) nằm giữa đường thì chặn, không được đi qua.
            Chỉ được dừng đứng sau nó, hoặc rơi đúng vào ô của ngựa khác màu để đá. Ô có ngựa nhà thì không đứng được.
   - step : đã quá số ô còn lại thì đứng yên, nhưng số đặc biệt cho lên đúng 1 ô. */
export function legalMoves(pos, seat, dice) {
  const own = pos[seat], S = dice[0] + dice[1], sp = isSpecial(dice);
  const out = [];
  out.blocked = [];
  const enemy = enemyRing(pos, seat);
  let exitListed = false;
  for (let h = 0; h < HORSES; h++) {
    const p = own[h];
    if (p < 0) {
      if (sp && !exitListed && !own.includes(0)) { out.push({ h, from: -1, to: 0, kind: 'exit' }); exitListed = true; }
      continue;
    }
    if (p >= LANE0) {                      // đã ở đường đích: chỉ nhích 1 ô, khi ra số đặc biệt
      if (sp && p < LANE_END && !own.includes(p + 1)) out.push({ h, from: p, to: p + 1, kind: 'step' });
      continue;
    }
    const d = laneTarget(own, h) - p;
    if (d <= 0) continue;
    let to, kind;
    if (S <= d) { to = p + S; kind = 'move'; }
    else if (sp) { to = p + 1; kind = 'step'; }
    else continue;
    if (own.includes(to) || (kind === 'move' && isBlocked(own, enemy, seat, p, to))) { out.blocked.push(h); continue; }   // cùng màu không chung ô; không nhảy qua ngựa nào
    out.push({ h, from: p, to, kind });
  }
  // số đôi mà không ngựa nào đi đủ tổng: được đi một nửa (thay cho nước nhích 1 ô nếu có)
  if (dice[0] === dice[1] && !out.some((m) => m.kind === 'move')) {
    for (let h = 0; h < HORSES; h++) {
      const p = own[h], to = p + dice[0];
      if (p < 0 || p >= LANE0 || to > laneTarget(own, h) || own.includes(to) || isBlocked(own, enemy, seat, p, to)) continue;
      const mv = { h, from: p, to, kind: 'half' }, i = out.findIndex((m) => m.h === h);
      if (i >= 0) out[i] = mv; else out.push(mv);
      out.blocked = out.blocked.filter((x) => x !== h);
    }
  }
  return out;
}

/* Thực hiện nước đi (sửa trực tiếp pos). Trả về { from, to, caps:[{s,h,at}] } — các ngựa bị đá về chuồng. */
export function applyMove(pos, seat, mv) {
  const caps = [];
  pos[seat][mv.h] = mv.to;
  if (mv.to < RING_LEN) {
    const r = ringIndex(seat, mv.to);
    for (let s = 0; s < SEATS; s++) {
      if (s === seat) continue;
      for (let h = 0; h < HORSES; h++) {
        const q = pos[s][h];
        if (q >= 0 && q < RING_LEN && ringIndex(s, q) === r) { caps.push({ s, h, at: q }); pos[s][h] = -1; }
      }
    }
  }
  return { from: mv.from, to: mv.to, caps };
}

/* các vị trí đi qua khi chạy từ from đến to (để hoạt ảnh bước từng ô); ra quân thì chỉ có ô xuất phát */
export function pathOf(from, to) {
  if (from < 0) return [0];
  const a = [];
  for (let p = from + 1; p <= to; p++) a.push(p);
  return a;
}

/* tiến độ của một ghế: tổng "độ xa" của 4 con (dùng để xếp hạng, tính điểm cho máy) */
export const progress = (own) => own.reduce((s, p) => s + (p < 0 ? 0 : p + 1), 0);
