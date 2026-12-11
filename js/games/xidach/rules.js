/* Luật Xì dách (hàm thuần).
   Lá bài: id = hạng * 4 + chất, hạng 0..12 = A,2,3,…,10,J,Q,K ; chất ♠ ♣ ♦ ♥.
   Một người làm cái, những người còn lại là con; mỗi con so với cái.
   Bài đặc biệt (xếp từ mạnh tới yếu): Xì bàng (2 Át, ăn gấp 3) > Xì dách (Át + 10/J/Q/K, gấp 2) > Ngũ linh (5 lá mà không quá 21, gấp 2) > điểm thường (1).
   Quắc = quá 21 thì thua. Át tính 1 hoặc 11 (cách nào tốt hơn mà không quắc). Con phải có ≥16 điểm mới được dằn, cái phải ≥15; tối đa 5 lá.
   Hai ngũ linh gặp nhau: ai tổng thấp hơn thắng. Điểm thường bằng nhau thì hòa. Con quắc là thua trước, kể cả khi cái cũng quắc.
   Không có tiền cược: người thắng nhận 🏆 bằng hệ số bài thắng (1, 2 hoặc 3). Thua hoặc hòa không mất gì. */
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['♠', '♣', '♦', '♥'];
export const MIN_CON = 16, MIN_CAI = 15, MAX_CARDS = 5;
export const newDeck = () => Array.from({ length: 52 }, (_, i) => i);
const isAce = (id) => id >> 2 === 0;
const isTen = (id) => id >> 2 >= 9;
export function total(hand) {
  let t = 0, aces = 0;
  for (const id of hand) { if (isAce(id)) { aces++; t += 11; } else t += isTen(id) ? 10 : (id >> 2) + 1; }
  while (t > 21 && aces > 0) { t -= 10; aces--; }
  return t;
}
/* { k: 'xb' | 'xd' | 'nl' | 'pt' | 'bust', v: tổng điểm } */
export function kind(hand) {
  const n = hand.length, v = total(hand);
  if (n === 2 && isAce(hand[0]) && isAce(hand[1])) return { k: 'xb', v: 22 };
  if (n === 2 && ((isAce(hand[0]) && isTen(hand[1])) || (isAce(hand[1]) && isTen(hand[0])))) return { k: 'xd', v: 21 };
  if (v > 21) return { k: 'bust', v };
  if (n >= MAX_CARDS) return { k: 'nl', v };
  return { k: 'pt', v };
}
export const MULT = { xb: 3, xd: 2, nl: 2, pt: 1, bust: 1 };
const STRENGTH = { xb: 5, xd: 4, nl: 3, pt: 2, bust: 0 };
export const kindName = (k, v) => ({ xb: 'Xì bàng', xd: 'Xì dách', nl: 'Ngũ linh', bust: 'Quắc ' + v, pt: v + ' điểm' }[k]);
export const handName = (hand) => { const x = kind(hand); return kindName(x.k, x.v); };
export const canStand = (hand, isDealer) => hand.length >= MAX_CARDS || total(hand) >= (isDealer ? MIN_CAI : MIN_CON);
export const canHit = (hand) => hand.length < MAX_CARDS && total(hand) <= 21 && kind(hand).k === 'pt';
/* So một con với cái -> { win: 'con' | 'cai' | null, mult } */
export function compare(conHand, caiHand) {
  const a = kind(conHand), d = kind(caiHand);
  if (a.k === 'bust') return { win: 'cai', mult: MULT[d.k] };
  if (d.k === 'bust') return { win: 'con', mult: MULT[a.k] };
  if (STRENGTH[a.k] !== STRENGTH[d.k]) return STRENGTH[a.k] > STRENGTH[d.k] ? { win: 'con', mult: MULT[a.k] } : { win: 'cai', mult: MULT[d.k] };
  if (a.k === 'pt') return a.v === d.v ? { win: null, mult: 0 } : a.v > d.v ? { win: 'con', mult: 1 } : { win: 'cai', mult: 1 };
  if (a.k === 'nl') return a.v === d.v ? { win: null, mult: 0 } : a.v < d.v ? { win: 'con', mult: 2 } : { win: 'cai', mult: 2 };
  return { win: null, mult: 0 };
}
/* Máy quyết định rút hay dằn. level: 'easy' đôi khi liều rút thêm khi đã đủ điểm. Trả về 'hit' | 'stand'. */
export function botDecide(hand, isDealer, level = 'normal', rnd = Math.random) {
  if (!canHit(hand)) return 'stand';
  if (!canStand(hand, isDealer)) return 'hit';
  if (level === 'easy' && total(hand) <= 18 && rnd() < 0.25) return 'hit';
  return 'stand';
}
/* Chọn người làm cái từ phiếu bầu: nhiều phiếu nhất; hòa/không ai bầu thì giữ cái cũ, không có thì người đầu tiên. */
export function pickDealer(players, votes, prev) {
  const ids = players.map((p) => p.cid), count = {};
  for (const p of players) {
    if (p.bot) continue;
    const t = votes && votes[p.cid];
    if (t && ids.includes(t)) count[t] = (count[t] || 0) + 1;
  }
  const top = Math.max(0, ...Object.values(count));
  const tied = top > 0 ? ids.filter((c) => count[c] === top) : ids;
  return tied.includes(prev) ? prev : tied[0];
}
