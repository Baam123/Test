/* Máy đánh Cờ lật (hàm thuần).
   'easy'   — 35% đi bừa, còn lại chọn nước lật nhiều quân / chiếm góc, có chút ngẫu nhiên.
   'normal' — tìm trước 3 nước (alpha-beta), chấm điểm theo vị trí (góc rất quý, ô sát góc nguy hiểm) và số nước đi còn lại
              của mỗi bên; còn ≤ 6 ô trống thì tính tới hết ván để đếm quân chính xác. */
import { applyMove, counts, flipsAt, legalMoves, N } from './rules.js';

const W = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, -1, -1, -1, -1, -2, 10,
  5, -2, -1, -1, -1, -1, -2, 5,
  5, -2, -1, -1, -1, -1, -2, 5,
  10, -2, -1, -1, -1, -1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];
const CORNERS = [[0, [1, 8, 9]], [7, [6, 14, 15]], [56, [48, 49, 57]], [63, [54, 55, 62]]];   // góc và 3 ô sát nó

/* điểm của thế cờ b theo góc nhìn của p (cao = tốt cho p) */
function evaluate(b, p) {
  let s = 0;
  for (let i = 0; i < N * N; i++) if (b[i] >= 0) s += (b[i] === p ? 1 : -1) * W[i];
  for (const [c, near] of CORNERS) {
    if (b[c] === -1) continue;                                                    // góc đã có chủ thì ô sát góc không còn bị phạt nữa
    for (const j of near) if (b[j] >= 0) s -= (b[j] === p ? 1 : -1) * W[j];
  }
  s += 6 * (legalMoves(b, p).length - legalMoves(b, 1 - p).length);              // nhiều nước đi hơn đối thủ là lợi thế
  return s;
}

/* negamax + alpha-beta: giá trị cho người sắp đi p */
function negamax(b, p, depth, alpha, beta) {
  const moves = legalMoves(b, p);
  if (!moves.length) {
    if (!legalMoves(b, 1 - p).length) {                                           // hết ván: thắng/thua ưu tiên hơn mọi điểm vị trí
      const [k0, k1] = counts(b), d = p === 0 ? k0 - k1 : k1 - k0;
      return d > 0 ? 10000 + d : d < 0 ? -10000 + d : 0;
    }
    return -negamax(b, 1 - p, depth, -beta, -alpha);                              // bị bỏ lượt
  }
  if (depth === 0) return evaluate(b, p);
  moves.sort((x, y) => W[y] - W[x]);
  let best = -Infinity;
  for (const m of moves) {
    const c = b.slice(); applyMove(c, m, p);
    const v = -negamax(c, 1 - p, depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/* chọn ô cho p, hoặc null nếu p không có nước đi */
export function chooseMove(board, p, level = 'normal', rnd = Math.random) {
  const moves = legalMoves(board, p);
  if (!moves.length) return null;
  if (moves.length === 1) return moves[0];
  if (level === 'easy') {
    if (rnd() < 0.35) return moves[Math.floor(rnd() * moves.length)];
    let best = moves[0], bv = -Infinity;
    for (const m of moves) {
      const v = flipsAt(board, m, p).length * 3 + W[m] + rnd() * 8;
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }
  const empties = board.reduce((n, v) => n + (v === -1 ? 1 : 0), 0);
  const depth = empties <= 6 ? empties : 3;
  moves.sort((x, y) => W[y] - W[x]);
  let best = moves[0], bv = -Infinity;
  for (const m of moves) {
    const c = board.slice(); applyMove(c, m, p);
    const v = -negamax(c, 1 - p, depth - 1, -Infinity, Infinity) + rnd() * 0.5;   // chút ngẫu nhiên để các ván không giống hệt nhau
    if (v > bv) { bv = v; best = m; }
  }
  return best;
}
