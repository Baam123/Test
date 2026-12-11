/* Bộ óc của máy khi chơi Ô ăn quan (hàm thuần).
   'easy'   — nước ăn được nhiều điểm nhất ngay lúc này, 35% đi bừa.
   'normal' — nhìn trước 4 nước (mình, đối thủ, mình, đối thủ), chọn nước cho hiệu số điểm tốt nhất. */
import { applyMove, clone, isOver, legalMoves, sideCells } from './rules.js';

function evaluate(g, seat) {
  const mine = sideCells(seat).reduce((a, c) => a + g.b[c], 0), theirs = sideCells(1 - seat).reduce((a, c) => a + g.b[c], 0);
  return g.s[seat] - g.s[1 - seat] + 0.3 * (mine - theirs);
}
function search(g, seat, depth, alpha, beta) {
  if (isOver(g) || depth === 0) return evaluate(g, seat);
  let best = -Infinity;
  for (const m of legalMoves(g, seat)) {
    const h = clone(g); applyMove(h, seat, m.cell, m.dir);
    const v = isOver(h) ? evaluate(h, seat) : -search(h, 1 - seat, depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}
/* Trả về { cell, dir } */
export function chooseMove(g, seat, level = 'normal', rnd = Math.random, depth = 4) {
  const ms = legalMoves(g, seat);
  if (!ms.length) return null;
  if (level === 'easy') {
    if (rnd() < 0.35) return ms[Math.floor(rnd() * ms.length)];
    let best = null, bv = -Infinity;
    for (const m of ms) { const h = clone(g); const r = applyMove(h, seat, m.cell, m.dir); const v = r.gained + rnd() * 0.5; if (v > bv) { bv = v; best = m; } }
    return best;
  }
  let best = ms[0], bv = -Infinity;
  for (const m of ms) {
    const h = clone(g); applyMove(h, seat, m.cell, m.dir);
    const v = (isOver(h) ? evaluate(h, seat) : -search(h, 1 - seat, depth - 1, -Infinity, Infinity)) + rnd() * 0.01;
    if (v > bv) { bv = v; best = m; }
  }
  return best;
}
