/* Poker Texas Hold'em: máy trạng thái của một ván (hàm thuần, không đụng giao diện).
   Luật đã chốt: no-limit, mỗi ván mọi người nạp lại CHIPS chip, mù SB/BB cố định, 2–6 người.
   Vì mọi người bắt đầu bằng số chip bằng nhau nên không bao giờ có pot phụ: pot chia đều cho người thắng (dư chip cho người ngồi sau nút).
   pk = phần công khai (gửi cho mọi người), priv = { hole, deck } chỉ chủ phòng giữ. */
import { best, cmp, scoreName } from './rules.js';
export const CHIPS = 1000, SB = 10, BB = 20;

const alive = (pk) => pk.order.filter((c) => !pk.folded[c]);
const actors = (pk) => pk.order.filter((c) => !pk.folded[c] && !pk.allin[c]);
function pay(pk, c, amt) {
  amt = Math.max(0, Math.min(amt, pk.stacks[c]));
  pk.stacks[c] -= amt; pk.bets[c] += amt; pk.total[c] += amt; pk.pot += amt;
  if (pk.stacks[c] === 0) pk.allin[c] = true;
  return amt;
}
/* order: mã người chơi theo thứ tự ngồi; dealerIdx: vị trí nút; deck: bộ bài đã xáo (rút từ cuối) */
export function newHand(order, dealerIdx, deck) {
  const n = order.length, hole = {};
  order.forEach((c) => { hole[c] = [deck.pop(), deck.pop()]; });
  const pk = { order: order.slice(), dealer: order[dealerIdx], sb: null, bb: null, stage: 'pre', board: [], pot: 0, bets: {}, total: {}, stacks: {}, folded: {}, allin: {}, acted: {}, cur: 0, minRaise: BB, turn: null, note: '', seq: 0, last: null, reveal: null, results: null };
  order.forEach((c) => { pk.stacks[c] = CHIPS; pk.bets[c] = 0; pk.total[c] = 0; });
  const sbi = n === 2 ? dealerIdx : (dealerIdx + 1) % n, bbi = n === 2 ? (dealerIdx + 1) % n : (dealerIdx + 2) % n;
  pk.sb = order[sbi]; pk.bb = order[bbi];
  pay(pk, pk.sb, SB); pay(pk, pk.bb, BB);
  pk.cur = Math.max(pk.bets[pk.sb], pk.bets[pk.bb]);
  const priv = { hole, deck };
  next(pk, priv, n === 2 ? dealerIdx - 1 : bbi);        // người đầu tiên: bên trái mù lớn (2 người: nút/mù nhỏ)
  return { pk, priv };
}
/* Tìm người cần đi tiếp, sang vòng mới, hoặc kết thúc. fromIdx = vị trí người vừa đi. */
function next(pk, priv, fromIdx) {
  const n = pk.order.length;
  for (;;) {
    if (alive(pk).length === 1) return finish(pk, priv, false);
    const ca = actors(pk);
    const complete = ca.length === 0 || (ca.length === 1 && pk.bets[ca[0]] >= pk.cur) || ca.every((c) => pk.acted[c] && pk.bets[c] === pk.cur);
    if (!complete) {
      for (let k = 1; k <= n; k++) {
        const c = pk.order[(((fromIdx + k) % n) + n) % n];
        if (ca.includes(c) && (!pk.acted[c] || pk.bets[c] < pk.cur)) { pk.turn = c; return; }
      }
      pk.turn = ca[0]; return;                           // không nên xảy ra
    }
    if (pk.stage === 'river') return finish(pk, priv, true);
    pk.stage = { pre: 'flop', flop: 'turn', turn: 'river' }[pk.stage];
    const k = pk.stage === 'flop' ? 3 : 1;
    for (let i = 0; i < k; i++) pk.board.push(priv.deck.pop());
    pk.order.forEach((c) => { pk.bets[c] = 0; pk.acted[c] = false; });
    pk.cur = 0; pk.minRaise = BB; pk.turn = null;
    fromIdx = pk.order.indexOf(pk.dealer);               // vòng sau chia bài: người đầu tiên sau nút
  }
}
function finish(pk, priv, showdown) {
  const al = alive(pk);
  const scores = {}, names = {};
  let winners;
  if (!showdown || al.length === 1) winners = [al[0]];
  else {
    al.forEach((c) => { scores[c] = best([...priv.hole[c], ...pk.board]); names[c] = scoreName(scores[c]); });
    let top = null;
    al.forEach((c) => { if (!top || cmp(scores[c], top) > 0) top = scores[c]; });
    winners = al.filter((c) => cmp(scores[c], top) === 0);
  }
  const di = pk.order.indexOf(pk.dealer);
  winners.sort((a, b) => ((pk.order.indexOf(a) - di + 12) % 12) - ((pk.order.indexOf(b) - di + 12) % 12));
  const share = Math.floor(pk.pot / winners.length), rem = pk.pot - share * winners.length;
  const payout = {};
  pk.order.forEach((c) => { payout[c] = 0; });
  winners.forEach((c, i) => { payout[c] = share + (i === 0 ? rem : 0); });
  const deltas = {};
  pk.order.forEach((c) => { pk.stacks[c] += payout[c]; deltas[c] = payout[c] - pk.total[c]; });
  pk.turn = null; pk.stage = 'show';
  pk.reveal = showdown && al.length > 1 ? Object.fromEntries(al.map((c) => [c, priv.hole[c].slice()])) : null;
  pk.results = { winners: winners.map((c) => ({ cid: c, amount: payout[c] })), deltas, showdown: !!pk.reveal, names };
}
/* Một hành động: 'fold' | 'check' | 'call' | 'raise' (to = tổng tiền cược của vòng này sau khi tố). Trả về chuỗi lỗi hoặc null. */
export function act(pk, priv, cid, action, to) {
  if (pk.results) return 'Ván đã kết thúc';
  if (pk.turn !== cid) return 'Chưa tới lượt bạn';
  const toCall = pk.cur - pk.bets[cid], stack = pk.stacks[cid], idx = pk.order.indexOf(cid);
  let text;
  if (action === 'fold') { pk.folded[cid] = true; text = 'bỏ bài'; }
  else if (action === 'check') {
    if (toCall > 0) return 'Phải theo hoặc bỏ bài';
    pk.acted[cid] = true; text = 'xem bài';
  } else if (action === 'call') {
    if (toCall <= 0) return 'Không có gì để theo, hãy xem bài';
    const p = pay(pk, cid, toCall); pk.acted[cid] = true; text = pk.allin[cid] ? 'theo ALL-IN ' + p : 'theo ' + p;
  } else if (action === 'raise') {
    to = Math.floor(Number(to));
    const maxTo = pk.bets[cid] + stack;
    if (!Number.isFinite(to) || to > maxTo) return 'Không đủ chip';
    if (to <= pk.cur) {
      if (to !== maxTo || toCall <= 0) return 'Số tố không hợp lệ';
      const p = pay(pk, cid, toCall); pk.acted[cid] = true; text = 'theo ALL-IN ' + p;
    } else {
      if (to < pk.cur + pk.minRaise && to !== maxTo) return 'Tối thiểu phải tố lên ' + (pk.cur + pk.minRaise);
      const size = to - pk.cur, had = pk.cur;
      pay(pk, cid, to - pk.bets[cid]);
      if (size >= pk.minRaise) pk.minRaise = size;
      pk.cur = to;
      pk.order.forEach((c) => { if (c !== cid) pk.acted[c] = false; });
      pk.acted[cid] = true;
      text = (pk.allin[cid] ? 'ALL-IN ' : had === 0 ? 'đặt ' : 'tố lên ') + to;
    }
  } else return 'Hành động không hợp lệ';
  pk.seq++; pk.last = { cid, act: action, allin: !!pk.allin[cid], text }; pk.note = text;
  next(pk, priv, idx);
  return null;
}
/* Vài số tiện cho giao diện / máy */
export function info(pk, cid) {
  const toCall = Math.max(0, pk.cur - pk.bets[cid]), stack = pk.stacks[cid], maxTo = pk.bets[cid] + stack;
  const minTo = Math.min(maxTo, pk.cur + pk.minRaise);
  return { toCall: Math.min(toCall, stack), stack, maxTo, minTo, canRaise: maxTo > pk.cur, pot: pk.pot };
}
