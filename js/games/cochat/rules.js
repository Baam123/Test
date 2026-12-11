/* Luật Cờ chặt (hàm thuần). Bàn 5×5 điểm đánh số 0..24 (hàng * 5 + cột, hàng 0 ở trên cùng), có đường chéo ở các điểm (hàng+cột) chẵn.
   cells[i] = null (trống) | 0 | 1 (quân của người số 0 / 1). Mỗi bên 8 quân; người số 0 xếp ở phía dưới, người số 1 phía trên.
   Luật (theo mô tả của người dùng):
     - Mỗi lượt đi một quân, một bước sang điểm trống kề bên theo đường kẻ.
     - VÂY (gánh): đi quân sao cho một quân địch nằm giữa hai quân của mình trên một đường thẳng -> ăn quân địch đó.
     - CHẶT: đi quân vào điểm nằm giữa hai quân địch trên một đường thẳng -> ăn cả hai quân địch đó.
     - Thắng khi địch hết quân hoặc không còn nước đi.
     - Hòa khi mỗi bên chỉ còn đúng 1 quân, hoặc 60 nước liên tiếp không ai ăn quân. */
export const N = 5, SIZE = 25, QUIET_LIMIT = 60;
export const rc = (i) => [Math.floor(i / N), i % N];
const idx = (r, c) => r * N + c;
const inb = (r, c) => r >= 0 && r < N && c >= 0 && c < N;

export const ADJ = Array.from({ length: SIZE }, () => []);
export const TRIPLES = [];                                  // [a, b, c] thẳng hàng, nối nhau bằng đường kẻ
for (let i = 0; i < SIZE; i++) {
  const [r, c] = rc(i);
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    if (dr && dc && (r + c) % 2) continue;                  // đường chéo chỉ có ở điểm chẵn
    if (!inb(r + dr, c + dc)) continue;
    ADJ[i].push(idx(r + dr, c + dc));
    if (inb(r + 2 * dr, c + 2 * dc)) TRIPLES.push([i, idx(r + dr, c + dc), idx(r + 2 * dr, c + 2 * dc)]);
  }
}
const ENDS = Array.from({ length: SIZE }, () => []);        // ENDS[p] = [[x, y]]: p – x – y thẳng hàng (p là đầu)
const MID = Array.from({ length: SIZE }, () => []);         // MID[p] = [[x, y]]: x – p – y (p ở giữa)
for (const [a, b, c] of TRIPLES) { ENDS[a].push([b, c]); if (a < c) MID[b].push([a, c]); }

export function newGame() {
  const cells = Array(SIZE).fill(null);
  [10, 15, 19, 20, 21, 22, 23, 24].forEach((i) => { cells[i] = 0; });      // người 0 (dưới)
  [0, 1, 2, 3, 4, 5, 9, 14].forEach((i) => { cells[i] = 1; });             // người 1 (trên)
  return cells;
}
export const count = (cells, s) => cells.reduce((a, x) => a + (x === s ? 1 : 0), 0);
export function movesFrom(cells, from) { return ADJ[from].filter((j) => cells[j] === null); }
export function legalMoves(cells, seat) {
  const out = [];
  for (let i = 0; i < SIZE; i++) if (cells[i] === seat) for (const j of ADJ[i]) if (cells[j] === null) out.push({ from: i, to: j });
  return out;
}
export const hasMove = (cells, seat) => { for (let i = 0; i < SIZE; i++) if (cells[i] === seat) for (const j of ADJ[i]) if (cells[j] === null) return true; return false; };
export const isLegal = (cells, seat, from, to) => Number.isInteger(from) && Number.isInteger(to) && cells[from] === seat && cells[to] === null && ADJ[from].includes(to);
/* Đi một nước (sửa thẳng cells). Trả về danh sách điểm có quân bị ăn. */
export function applyMove(cells, seat, from, to) {
  const opp = 1 - seat, caps = new Set();
  cells[from] = null; cells[to] = seat;
  for (const [x, y] of ENDS[to]) if (cells[x] === opp && cells[y] === seat) caps.add(x);
  for (const [x, y] of MID[to]) if (cells[x] === opp && cells[y] === opp) { caps.add(x); caps.add(y); }
  caps.forEach((i) => { cells[i] = null; });
  return [...caps];
}
/* Mỗi bên chỉ còn đúng 1 quân: coi như hòa (không ai ăn nổi ai) */
export const isLone = (cells) => count(cells, 0) === 1 && count(cells, 1) === 1;
/* Sau nước đi của seat: ván xong chưa? trả về null | { winner: seat|null, why: 'out'|'stuck'|'lone'|'draw' } */
export function outcome(cells, seat, quiet) {
  const opp = 1 - seat;
  if (count(cells, opp) === 0) return { winner: seat, why: 'out' };
  if (isLone(cells)) return { winner: null, why: 'lone' };
  if (!hasMove(cells, opp)) return { winner: seat, why: 'stuck' };
  if (quiet >= QUIET_LIMIT) return { winner: null, why: 'draw' };
  return null;
}
