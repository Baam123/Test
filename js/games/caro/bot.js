/* Máy đánh caro: chấm điểm từng ô theo mọi đoạn 5 ô đi qua nó (cả công lẫn thủ) */
import { at, DIRS, N, winLine } from './rules.js';

const W = [0, 1, 12, 150, 2000, 100000];

function score(b, i, p) {
  const r = Math.floor(i / N), c = i % N;
  let total = 0;
  for (const [dr, dc] of DIRS) for (let start = -4; start <= 0; start++) {
    let own = 1, ok = true;
    for (let k = start; k < start + 5 && ok; k++) {
      if (!k) continue;
      const v = at(b, r + dr * k, c + dc * k);
      if (v === p) own++; else if (v !== -1) ok = false;
    }
    if (ok) total += W[own];
  }
  return total;
}
const wins = (b, i, p, block2) => { b[i] = p; const w = !!winLine(b, i, block2); b[i] = -1; return w; };

export function chooseMove(board, p, level, block2) {
  const b = [...board], empty = b.map((v, i) => (v === -1 ? i : -1)).filter((i) => i >= 0);
  if (empty.length === b.length) return (N * N - 1) / 2;
  const win = empty.find((i) => wins(b, i, p, block2));
  if (win !== undefined) return win;
  const block = empty.find((i) => wins(b, i, 1 - p, block2));
  if (block !== undefined && (level !== 'easy' || Math.random() < 0.7)) return block;
  const ranked = empty.map((i) => [score(b, i, p) * 1.1 + score(b, i, 1 - p) + Math.random(), i]).sort((x, y) => y[0] - x[0]);
  return ranked[level === 'easy' ? Math.floor(Math.random() * Math.min(5, ranked.length)) : 0]?.[1];
}
