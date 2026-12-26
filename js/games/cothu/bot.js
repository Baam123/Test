/* Máy đánh cờ thú: alpha-beta sâu dần có giới hạn thời gian, tìm tiếp các nước ăn quân để không nhìn nhầm */
import { CELLS, DEN, legal, move, side, TRAPS } from './rules.js';

const VAL = { r: 450, c: 200, d: 300, w: 400, p: 500, t: 800, l: 900, e: 1000 };   // chuột quý vì ăn được voi
const WIN = 100000;

function evaluate(a, s) {
  let sum = 0;
  for (let i = 0; i < CELLS; i++) {
    const x = a[i];
    if (x === '.') continue;
    const o = side(x), den = DEN[1 - o], k = x.toLowerCase();
    const dist = Math.abs(Math.floor(i / 7) - Math.floor(den / 7)) + Math.abs(i % 7 - den % 7);
    let v = TRAPS[1 - o].includes(i) ? VAL[k] * 0.6 : VAL[k];          // đang đứng trong bẫy địch thì dễ mất
    v += (11 - dist) * (k === 'r' || k === 'c' ? 5 : 10);              // càng áp sát hang địch càng tốt
    sum += o === s ? v : -v;
  }
  return sum;
}
function order(a, list, s) {
  const val = ([f, t]) => (t === DEN[1 - s] ? 1e6 : a[t] === '.' ? 0 : VAL[a[t].toLowerCase()] * 10 - VAL[a[f].toLowerCase()]);
  return list.sort((x, y) => val(y) - val(x));
}
function search(a, s, d, alpha, beta, ply, S) {
  if ((++S.nodes & 511) === 0 && Date.now() > S.deadline) S.abort = true;
  if (S.abort) return 0;
  let list = legal(a, s);
  if (!list.length) return -WIN + ply;                                 // hết quân hoặc hết nước đi là thua
  if (d <= 0) {
    const stand = evaluate(a, s);
    if (stand >= beta || d <= -4) return stand;
    alpha = Math.max(alpha, stand);
    list = list.filter(([, t]) => a[t] !== '.' || t === DEN[1 - s]);
  }
  for (const [f, t] of order(a, list, s)) {
    if (t === DEN[1 - s]) return WIN - ply;
    const x = a[f], y = a[t];
    a[t] = x; a[f] = '.';
    const v = -search(a, 1 - s, d - 1, -beta, -alpha, ply + 1, S);
    a[f] = x; a[t] = y;
    if (S.abort) return 0;
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

const LEVELS = { easy: { depth: 2, ms: 250, noise: 180 }, normal: { depth: 9, ms: 700, noise: 0 } };

export function chooseMove(b, s, level, seen = {}) {
  const L = LEVELS[level] || LEVELS.normal, a = b.split('');
  let list = legal(b, s);
  if (!list.length) return null;
  const goal = list.find(([, t]) => t === DEN[1 - s]);
  if (goal) return goal;
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }   // các ván không giống hệt nhau
  list = order(a, list, s);
  const S = { nodes: 0, abort: false, deadline: Date.now() + L.ms };
  let best = list[0];
  for (let d = 1; d <= L.depth && !S.abort; d++) {
    let top = -Infinity, pick = null;
    for (const m of list) {
      const [f, t] = m, x = a[f], y = a[t], times = seen[move(b, f, t) + (1 - s)] || 0;
      const penalty = times ? 60 : 0, noise = Math.random() * L.noise;          // tránh đi lặp; mức dễ chấm điểm lệch
      a[t] = x; a[f] = '.';
      const floor = L.noise || top === -Infinity ? -Infinity : top + penalty;
      let v = -search(a, 1 - s, d - 1, -Infinity, -floor, 1, S);
      a[f] = x; a[t] = y;
      if (S.abort && d > 1) break;
      v = times >= 2 ? 0 : v - penalty + noise;                                  // lặp lần thứ 3 là hòa
      if (v > top) { top = v; pick = m; }
    }
    if (pick && (!S.abort || d === 1)) { best = pick; list = [pick, ...list.filter((m) => m !== pick)]; }
  }
  return best;
}
