/* Luật Bầu cua (hàm thuần, dễ kiểm thử).
   6 mặt: Nai, Bầu, Gà, Cá, Cua, Tôm. Ba con xúc xắc, mỗi con một mặt.
   Cược vào một mặt: trúng k con xúc xắc thì lời k lần tiền cược (và giữ lại tiền cược); không trúng con nào thì mất tiền cược.
   Nhà cái là máy, nên mọi người trong phòng đều là người cược. */
export const SYMBOLS = [
  { id: 0, name: 'Nai', icon: '🦌' },
  { id: 1, name: 'Bầu', icon: '🍐' },
  { id: 2, name: 'Gà', icon: '🐓' },
  { id: 3, name: 'Cá', icon: '🐟' },
  { id: 4, name: 'Cua', icon: '🦀' },
  { id: 5, name: 'Tôm', icon: '🦐' },
];
export const CHIPS = 1000;                 // chip khi bắt đầu, hoặc khi hết sạch thì được nạp lại
export const UNITS = [10, 50, 100, 500];   // các mức chip bấm một lần
export const DICE = 3;

export const emptyBets = () => Array(SYMBOLS.length).fill(0);
export const totalBet = (bets) => (bets || []).reduce((a, b) => a + (b || 0), 0);

export function rollDice(rng = Math.random) {
  return Array.from({ length: DICE }, () => Math.min(SYMBOLS.length - 1, Math.floor(rng() * SYMBOLS.length)));
}

/* Tiền lời (+) hoặc lỗ (−) của một người sau khi lắc */
export function payout(bets, dice) {
  let d = 0;
  bets.forEach((b, s) => {
    if (!b) return;
    const k = dice.filter((x) => x === s).length;
    d += k > 0 ? b * k : -b;
  });
  return d;
}

/* Thêm / bớt cược một mặt. Trả về mảng cược mới, hoặc null nếu không hợp lệ (quá số chip, âm, sai mặt…) */
export function adjustBet(bets, sym, delta, chips) {
  if (!Number.isInteger(sym) || sym < 0 || sym >= SYMBOLS.length) return null;
  if (!Number.isInteger(delta) || delta === 0 || !UNITS.includes(Math.abs(delta))) return null;
  const cur = bets || emptyBets();
  const next = cur.slice();
  next[sym] = (next[sym] || 0) + delta;
  if (next[sym] < 0) { if (cur[sym] > 0) next[sym] = 0; else return null; }   // bớt quá tay thì về 0
  if (totalBet(next) > chips) return null;
  return next;
}

/* Máy tự đặt cược: 1–3 mặt, mỗi mặt một mức chip, tổng không quá một nửa số chip đang có */
export function botBets(chips, rng = Math.random) {
  const bets = emptyBets();
  let room = Math.floor(chips / 2);
  const n = 1 + Math.floor(rng() * 3), picked = new Set();
  while (picked.size < n) picked.add(Math.floor(rng() * SYMBOLS.length));
  for (const s of picked) {
    const opts = UNITS.filter((u) => u <= room);
    if (!opts.length) break;
    const u = opts[Math.floor(rng() * opts.length)];
    bets[s] = u; room -= u;
  }
  if (!totalBet(bets) && chips >= UNITS[0]) bets[Math.floor(rng() * SYMBOLS.length)] = UNITS[0];
  return bets;
}
