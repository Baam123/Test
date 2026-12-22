/* Luật Cờ lật (Othello): bàn 8×8, ô trống = -1, quân = 0 (đen, đi trước) hoặc 1 (trắng).
   Hàm thuần, không đụng tới giao diện hay mạng. Ô số i nằm ở hàng floor(i / 8), cột i % 8. */
export const N = 8;
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

/* thế cờ ban đầu: 4 quân ở giữa, hai đen chéo nhau và hai trắng chéo nhau */
export function newBoard() {
  const b = Array(N * N).fill(-1);
  b[27] = 1; b[36] = 1; b[28] = 0; b[35] = 0;
  return b;
}

/* Các quân đối phương bị lật nếu p đặt vào ô i. Mảng rỗng = ô i không đi được
   (đã có quân, hoặc đặt vào không kẹp được quân nào). */
export function flipsAt(b, i, p) {
  if (b[i] !== -1) return [];
  const r = Math.floor(i / N), c = i % N, out = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let y = r + dr, x = c + dc;
    while (y >= 0 && y < N && x >= 0 && x < N && b[y * N + x] === 1 - p) { line.push(y * N + x); y += dr; x += dc; }
    if (line.length && y >= 0 && y < N && x >= 0 && x < N && b[y * N + x] === p) out.push(...line);
  }
  return out;
}

export function legalMoves(b, p) {
  const m = [];
  for (let i = 0; i < N * N; i++) if (b[i] === -1 && flipsAt(b, i, p).length) m.push(i);
  return m;
}
export function hasMove(b, p) {
  for (let i = 0; i < N * N; i++) if (b[i] === -1 && flipsAt(b, i, p).length) return true;
  return false;
}

/* Đặt quân p vào ô i (sửa trực tiếp b). Trả về danh sách ô bị lật, hoặc null nếu nước đi không hợp lệ. */
export function applyMove(b, i, p) {
  const f = flipsAt(b, i, p);
  if (!f.length) return null;
  b[i] = p;
  for (const j of f) b[j] = p;
  return f;
}

/* số quân [đen, trắng] */
export function counts(b) {
  let k0 = 0, k1 = 0;
  for (const v of b) { if (v === 0) k0++; else if (v === 1) k1++; }
  return [k0, k1];
}

/* Sau khi mover vừa đi: ai đi tiếp?
   - đối thủ có nước đi → tới lượt đối thủ
   - đối thủ không có nước nhưng mover còn → đối thủ bị bỏ lượt (pass = true), mover đi tiếp
   - không ai đi được nữa (kể cả kín bàn) → hết ván (over = true) */
export function nextTurn(b, mover) {
  if (hasMove(b, 1 - mover)) return { turn: 1 - mover, pass: false, over: false };
  if (hasMove(b, mover)) return { turn: mover, pass: true, over: false };
  return { turn: mover, pass: false, over: true };
}
