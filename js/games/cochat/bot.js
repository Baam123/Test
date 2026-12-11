/* Bộ óc của máy khi chơi Cờ chặt (hàm thuần).
   'easy'   — ăn được thì ăn nhiều nhất, 35% đi bừa.
   'normal' — nhìn trước 4 nước bằng alpha-beta, chọn nước cho hiệu số quân tốt nhất. */
import { applyMove, count, hasMove, isLone, legalMoves, outcome } from './rules.js';

function search(cells, seat, depth, alpha, beta) {            // giá trị cho 'seat' là người sắp đi
  const ms = legalMoves(cells, seat);
  if (!ms.length) return -1000 - depth;
  if (depth === 0) return 10 * (count(cells, seat) - count(cells, 1 - seat));
  let best = -Infinity;
  for (const m of ms) {
    const c = cells.slice(); applyMove(c, seat, m.from, m.to);
    let v;
    if (count(c, 1 - seat) === 0) v = 1000 + depth;
    else if (isLone(c)) v = 0;                                  // mỗi bên 1 quân: ván hòa, không đánh tiếp
    else v = -search(c, 1 - seat, depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}
export function chooseMove(cells, seat, level = 'normal', rnd = Math.random, depth = 4) {
  const ms = legalMoves(cells, seat);
  if (!ms.length) return null;
  if (level === 'easy') {
    if (rnd() < 0.35) return ms[Math.floor(rnd() * ms.length)];
    let best = null, bv = -Infinity;
    for (const m of ms) { const c = cells.slice(); const g = applyMove(c, seat, m.from, m.to).length; const v = g + rnd() * 0.5; if (v > bv) { bv = v; best = m; } }
    return best;
  }
  let best = ms[0], bv = -Infinity;
  for (const m of ms) {
    const c = cells.slice(); applyMove(c, seat, m.from, m.to);
    const v = (count(c, 1 - seat) === 0 ? 1000 + depth : isLone(c) ? 0 : -search(c, 1 - seat, depth - 1, -Infinity, Infinity)) + rnd() * 0.01;
    if (v > bv) { bv = v; best = m; }
  }
  return best;
}
