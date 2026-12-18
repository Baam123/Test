/* Máy đánh cờ tướng: alpha-beta, tính tiếp các nước ăn quân ở cuối */
import { legal, move, pseudo, side } from './rules.js';

const V = { k: 10000, r: 900, c: 450, n: 400, b: 200, a: 200, p: 100 };

function evaluate(b, s) {
  let sum = 0;
  for (let i = 0; i < 90; i++) {
    if (b[i] === '.') continue;
    const o = side(b[i]), t = b[i].toLowerCase(), r = Math.floor(i / 9), adv = o === 0 ? 9 - r : r, mid = 4 - Math.abs(i % 9 - 4);
    let v = V[t];
    if (t === 'p' && adv >= 5) v += 80 + mid * 10;
    else if (t === 'n' || t === 'c') v += mid * 6 + Math.min(adv, 6) * 3;
    sum += o === s ? v : -v;
  }
  return sum;
}
function search(b, s, d, alpha, beta) {
  if (d <= 0) {
    const stand = evaluate(b, s);
    if (stand >= beta || d <= -3) return stand;
    alpha = Math.max(alpha, stand);
  }
  let list = pseudo(b, s);
  if (d <= 0) list = list.filter((m) => b[m[1]] !== '.');
  const val = (m) => (b[m[1]] === '.' ? 0 : V[b[m[1]].toLowerCase()]);
  list.sort((x, y) => val(y) - val(x));
  for (const [f, t] of list) {
    if (b[t].toLowerCase() === 'k') return 50000 + d;
    const v = -search(move(b, f, t), 1 - s, d - 1, -beta, -alpha);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}
export function chooseMove(b, s, level, seen = {}) {
  const depth = level === 'easy' ? 1 : 3;
  let best = null, top = -Infinity;
  for (const [f, t] of legal(b, s)) {
    const next = move(b, f, t);
    const v = -search(next, 1 - s, depth - 1, -Infinity, Infinity)
      - (seen[next + (1 - s)] ? 60 : 0) + Math.random() * (level === 'easy' ? 150 : 8);   // tránh đi lặp
    if (v > top) { top = v; best = [f, t]; }
  }
  return best;
}
