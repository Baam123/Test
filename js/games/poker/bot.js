/* Bộ óc của máy khi chơi Poker (hàm thuần): ước lượng xác suất thắng bằng cách giả lập ngẫu nhiên rồi so với tỉ lệ pot.
   'normal' — giả lập kỹ hơn, theo khi đủ xác suất, tố khi bài mạnh, thỉnh thoảng đánh liều.
   'easy'   — ước lượng sơ sài, hay theo bừa, ít khi tố. Máy không nhìn bài người khác. */
import { best, cmp, newDeck } from './rules.js';

export function equity(hole, board, nOpp, trials, rnd = Math.random) {
  const known = new Set([...hole, ...board]);
  const rest = newDeck().filter((c) => !known.has(c));
  const need = 5 - board.length + 2 * nOpp;
  let got = 0;
  for (let t = 0; t < trials; t++) {
    for (let i = 0; i < need; i++) { const j = i + Math.floor(rnd() * (rest.length - i)); const x = rest[i]; rest[i] = rest[j]; rest[j] = x; }
    const full = board.concat(rest.slice(0, 5 - board.length));
    const mine = best(hole.concat(full));
    let lose = false, ties = 1;
    for (let o = 0; o < nOpp; o++) {
      const k = 5 - board.length + 2 * o, oh = [rest[k], rest[k + 1]];
      const d = cmp(best(oh.concat(full)), mine);
      if (d > 0) { lose = true; break; }
      if (d === 0) ties++;
    }
    if (!lose) got += 1 / ties;
  }
  return got / trials;
}
const round10 = (x) => Math.round(x / 10) * 10;
/* ctx: { hole, board, pot, toCall, cur, minTo, maxTo, canRaise, nOpp }  ->  { act: 'fold'|'check'|'call'|'raise', to? } */
export function decide(ctx, level = 'normal', rnd = Math.random) {
  const { hole, board, pot, toCall, minTo, maxTo, canRaise, cur } = ctx;
  const eq = equity(hole, board, Math.max(1, ctx.nOpp), level === 'easy' ? 40 : 160, rnd);
  const potOdds = toCall / (pot + toCall || 1);
  const raiseTo = (frac) => Math.max(minTo, Math.min(maxTo, round10(cur + frac * (pot + toCall))));
  if (level === 'easy') {
    if (toCall === 0) return canRaise && eq > 0.8 && rnd() < 0.4 ? { act: 'raise', to: raiseTo(0.4) } : { act: 'check' };
    if (eq > potOdds - 0.1 || rnd() < 0.15) return { act: 'call' };
    return { act: 'fold' };
  }
  if (toCall === 0) {
    if (canRaise && (eq > 0.62 || (eq > 0.3 && rnd() < 0.08))) return { act: 'raise', to: raiseTo(eq > 0.8 ? 0.75 : 0.5) };
    return { act: 'check' };
  }
  if (eq > 0.75 && canRaise && rnd() < 0.8) return { act: 'raise', to: raiseTo(eq > 0.88 ? 1 : 0.6) };
  if (eq > potOdds + 0.04) return { act: 'call' };
  return { act: 'fold' };
}
