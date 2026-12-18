/* Bộ óc của máy khi chơi Tiến lên (hàm thuần, không đụng giao diện).
   Máy chỉ dùng: bài trên tay mình + thông tin ai cũng thấy (bài trên bàn, số lá còn lại của từng người). Không nhìn lén bài người khác.
   Độ khó:
     'easy'   — đánh lá nhỏ nhất đánh được, đôi lúc bỏ lượt vu vơ, không giữ heo hay bộ đẹp.
     'normal' — tính xem cần ít lượt nhất để hết bài và ưu tiên nước không làm hỏng bộ, luôn đánh lá nhỏ nhất đủ chặt,
                giữ heo cho lúc cần, chặt heo, đánh bộ nhiều lá khi có người sắp hết bài. */
import { analyze, beats } from './rules.js';

function choose(arr, k) {
  const res = [];
  (function rec(start, cur) {
    if (cur.length === k) { res.push(cur.slice()); return; }
    for (let i = start; i < arr.length; i++) { cur.push(arr[i]); rec(i + 1, cur); cur.pop(); }
  })(0, []);
  return res;
}
function product(lists) {
  let acc = [[]];
  for (const l of lists) { const nx = []; for (const a of acc) for (const x of l) nx.push(a.concat(x)); acc = nx; }
  return acc;
}

/* Mọi bộ bài hợp lệ có thể ghép từ tay bài (lẻ, đôi, ba, tứ quý, sảnh, đôi thông), mỗi bộ là mảng id tăng dần */
export function enumerate(hand) {
  const by = Array.from({ length: 13 }, () => []);
  [...hand].sort((a, b) => a - b).forEach((id) => by[id >> 2].push(id));
  const out = [];
  for (let r = 0; r < 13; r++) for (let k = 1; k <= by[r].length; k++) choose(by[r], k).forEach((c) => out.push(c));
  for (let s = 0; s <= 9; s++) {                       // sảnh: 3 lá liên tiếp trở lên, không có heo
    let e = s;
    while (e <= 11 && by[e].length) { if (e - s >= 2) product(by.slice(s, e + 1)).forEach((c) => out.push(c)); e++; }
  }
  for (let s = 0; s <= 9; s++) {                       // đôi thông: 3 đôi liên tiếp trở lên
    let e = s;
    while (e <= 11 && by[e].length >= 2) { if (e - s >= 2) product(by.slice(s, e + 1).map((l) => choose(l, 2))).forEach((c) => out.push(c)); e++; }
  }
  return out;
}

/* Số lượt ít nhất để đánh hết một tập bài con (quy hoạch động trên các bộ bài ghép được) */
function makeSolver(hand) {
  const idx = new Map(hand.map((id, i) => [id, i]));
  const combos = enumerate(hand).map((cards) => ({
    cards, info: analyze(cards),
    mask: cards.reduce((m, id) => m | (1 << idx.get(id)), 0), low: idx.get(cards[0]),
  }));
  const byLow = Array.from({ length: hand.length }, () => []);
  combos.forEach((c) => byLow[c.low].push(c));
  const memo = new Map();
  const turns = (mask) => {
    if (!mask) return 0;
    const hit = memo.get(mask); if (hit !== undefined) return hit;
    const low = 31 - Math.clz32(mask & -mask);
    let best = 99;
    for (const c of byLow[low]) if ((c.mask & mask) === c.mask) { const v = 1 + turns(mask ^ c.mask); if (v < best) best = v; }
    memo.set(mask, best);
    return best;
  };
  return { combos, turns, full: (1 << hand.length) - 1 };
}

const heoIn = (cards) => cards.some((id) => (id >> 2) === 12);

/* Chọn nước đi.
   ctx = { hand, table (mảng id trên bàn hoặc null), counts {cid: số lá}, order [cid], me, level }
   Trả về mảng id cần đánh, hoặc null = bỏ lượt (chỉ khi trên bàn đang có bài). */
export function chooseMove(ctx, rnd = Math.random) {
  const hand = [...ctx.hand].sort((a, b) => a - b);
  if (!hand.length) return null;
  const tc = ctx.table && ctx.table.length ? analyze(ctx.table) : null;
  const S = makeSolver(hand);
  const plays = S.combos.filter((c) => !tc || beats(tc, c.info));
  if (!plays.length) return null;
  const whole = plays.find((p) => p.mask === S.full);
  if (whole) return whole.cards;                                  // đánh hết bài = thắng ngay
  const counts = ctx.counts || {};
  const minOpp = Math.min(13, ...(ctx.order || []).filter((c) => c !== ctx.me).map((c) => (counts[c] == null ? 13 : counts[c])));
  const isChop = (p) => !!tc && !(p.info.type === tc.type && p.info.len === tc.len);
  const asc = (a, b) => a.p.info.top - b.p.info.top || b.p.cards.length - a.p.cards.length;

  if (ctx.level === 'easy') {
    if (!tc) return (rnd() < 0.15 ? plays[Math.floor(rnd() * plays.length)] : plays.slice().sort((a, b) => a.info.top - b.info.top)[0]).cards;
    if (minOpp > 2 && rnd() < 0.25) return null;
    return plays.slice().sort((a, b) => (isChop(a) - isChop(b)) || a.info.top - b.info.top)[0].cards;
  }

  const base = S.turns(S.full);
  const ev = plays.map((p) => ({ p, t: S.turns(S.full ^ p.mask), chop: isChop(p), heo: heoIn(p.cards) }));

  if (!tc) {                                                      // đang cầm quyền: mở bài
    let eff = ev.filter((x) => x.t === base - 1);                // nước gọn: không phá bộ nào
    if (!eff.length) eff = ev;
    if (minOpp === 1) {                                           // có người còn 1 lá: đừng mở bằng lẻ nhỏ
      const multi = eff.filter((x) => x.p.cards.length > 1);
      if (multi.length) return multi.sort(asc)[0].p.cards;
      const singles = ev.filter((x) => x.p.cards.length === 1).sort((a, b) => b.p.info.top - a.p.info.top);
      if (singles.length) return singles[0].p.cards;
    }
    const calm = eff.filter((x) => !x.heo);                       // giữ heo cho lúc cần
    return (calm.length ? calm : eff).sort(asc)[0].p.cards;
  }

  const threat = minOpp <= 3;                                     // có người sắp hết bài: phải cản
  const heoTarget = (tc.top >> 2) === 12;
  const small = hand.length <= 4;
  const same = ev.filter((x) => !x.chop);
  const good = same.filter((x) => x.t <= base && (!x.heo || heoTarget || threat || small));
  if (good.length) return good.sort(asc)[0].p.cards;
  const chops = ev.filter((x) => x.chop);
  if (chops.length && (heoTarget || threat)) return chops.sort((a, b) => a.p.cards.length - b.p.cards.length || a.p.info.top - b.p.info.top)[0].p.cards;
  const cheap = same.filter((x) => !x.heo || heoTarget || threat || small);   // chưa có nước gọn: vẫn đánh lá nhỏ nhất, chỉ không tốn heo
  if (cheap.length) return cheap.sort(asc)[0].p.cards;
  return null;
}
