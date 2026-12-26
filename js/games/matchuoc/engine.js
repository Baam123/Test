/* Diễn biến một ván Mạt chược (thuần, không đụng giao diện hay mạng).
   pub  = phần ai cũng thấy (nằm trong st.mc, gửi cho cả phòng)
   priv = phần chỉ chủ phòng giữ: bài trên tay, tường bài, ai đang được hỏi ăn/phỗng/ù
   Ghế 0 là nhà cái (Đông), đi theo thứ tự 0 → 1 → 2 → 3. Bốc thường lấy ở cuối mảng tường (pop), bốc bù lấy ở đầu (shift). */
import { claimsFor, counts, hasClaim, isFlower, isWin, kindOf, selfKongs, sortHand } from './rules.js';

export const RANK = { hu: 3, kong: 2, pong: 2, chi: 1, pass: 0 };
const nextSeat = (s) => (s + 1) % 4;

const handOf = (pub, priv, s) => priv.hands[pub.order[s]];
const meldsOf = (pub, s) => pub.melds[pub.order[s]];
function note(pub, type, seat, id = null) { pub.seq++; pub.ev = { type, seat, id }; }
function tidy(pub, priv) {
  pub.order.forEach((c) => { pub.counts[c] = priv.hands[c].length; });
  pub.wall = priv.wall.length;
}
function take(pub, priv, s, ids) {
  const c = pub.order[s];
  priv.hands[c] = priv.hands[c].filter((id) => !ids.includes(id));
}

function endGame(pub, priv, winner) {
  pub.phase = 'over'; pub.winner = winner;
  pub.reveal = Object.fromEntries(pub.order.map((c) => [c, sortHand(priv.hands[c])]));
  priv.pend = {}; priv.resp = {}; priv.drawn = null;
}

/* Đổi mọi quân hoa đang cầm lấy quân bù. Trả về false nếu hết tường */
function replaceFlowers(pub, priv, s) {
  const c = pub.order[s];
  let f;
  while ((f = priv.hands[c].find(isFlower)) !== undefined) {
    if (!priv.wall.length) return false;
    take(pub, priv, s, [f]); pub.flowers[c].push(f);
    priv.hands[c].push(priv.wall.shift());
  }
  return true;
}

/* Ghế s bốc một quân (back = bốc bù sau khi khui). Gặp hoa thì lật ra rồi bốc bù tiếp */
function draw(pub, priv, s, back = false) {
  const c = pub.order[s];
  pub.turn = s; pub.phase = 'discard'; priv.pend = {}; priv.resp = {}; priv.drawn = null;
  for (;;) {
    if (!priv.wall.length) { note(pub, 'drawn', s); endGame(pub, priv, null); return; }
    const id = back ? priv.wall.shift() : priv.wall.pop();
    if (isFlower(id)) { pub.flowers[c].push(id); note(pub, 'flower', s, id); back = true; continue; }
    priv.hands[c].push(id); priv.drawn = id;
    return;
  }
}

export function newGame(order, deck) {
  const pub = {
    order, turn: 0, phase: 'discard', wall: 0, river: [], seq: 0, ev: null, last: null, rob: false, winner: null, reveal: null,
    melds: Object.fromEntries(order.map((c) => [c, []])), flowers: Object.fromEntries(order.map((c) => [c, []])), counts: {},
  };
  const wall = deck.slice();
  const priv = { wall, hands: {}, drawn: null, pend: {}, resp: {} };
  order.forEach((c) => { priv.hands[c] = []; });
  for (let i = 0; i < 13; i++) order.forEach((c) => priv.hands[c].push(wall.pop()));
  note(pub, 'deal', 0);
  for (let s = 0; s < 4; s++) replaceFlowers(pub, priv, s);
  draw(pub, priv, 0);
  tidy(pub, priv);
  return { pub, priv };
}

export function discard(pub, priv, s, id) {
  if (pub.phase !== 'discard' || pub.turn !== s || !handOf(pub, priv, s).includes(id)) return false;
  take(pub, priv, s, [id]);
  priv.drawn = null;
  pub.river.push([id, s]); pub.last = { id, by: s }; pub.rob = false;
  note(pub, 'discard', s, id);
  const pend = {};
  for (let d = 1; d < 4; d++) {
    const x = (s + d) % 4, o = claimsFor(handOf(pub, priv, x), id, d === 1);
    if (!priv.wall.length) { o.kong = null; }          // hết tường thì không còn quân bù để khui
    if (hasClaim(o)) pend[x] = o;
  }
  if (Object.keys(pend).length) { pub.phase = 'claim'; priv.pend = pend; priv.resp = {}; } else draw(pub, priv, nextSeat(s));
  tidy(pub, priv);
  return true;
}

export function selfWin(pub, priv, s) {
  if (pub.phase !== 'discard' || pub.turn !== s || priv.drawn === null || !isWin(handOf(pub, priv, s))) return false;
  const tile = priv.drawn;
  note(pub, 'hu', s, tile);
  endGame(pub, priv, { seat: s, self: true, tile, from: s });
  tidy(pub, priv);
  return true;
}

function finishAddKong(pub, priv) {
  const s = pub.turn, id = priv.kongTile;
  const m = meldsOf(pub, s).find((x) => x.type === 'pong' && kindOf(x.tiles[0]) === kindOf(id));
  m.type = 'kong'; m.tiles.push(id);
  pub.rob = false; priv.kongTile = null;
  note(pub, 'kong', s, id);
  draw(pub, priv, s, true);
}

export function selfKong(pub, priv, s, kind) {
  if (pub.phase !== 'discard' || pub.turn !== s || priv.drawn === null || !priv.wall.length) return false;
  const hand = handOf(pub, priv, s);
  const k = selfKongs(hand, meldsOf(pub, s)).find((x) => x.kind === kind);
  if (!k) return false;
  const ids = hand.filter((id) => kindOf(id) === kind);
  if (k.type === 'ckong') {
    take(pub, priv, s, ids);
    meldsOf(pub, s).push({ type: 'ckong', tiles: sortHand(ids), from: s });
    note(pub, 'kong', s, ids[0]);
    draw(pub, priv, s, true);
  } else {                                              // thêm vào bộ phỗng: người khác được cướp nếu ù được bằng đúng quân đó
    const id = ids[0], pend = {};
    take(pub, priv, s, [id]);
    priv.kongTile = id; priv.drawn = null;
    for (let d = 1; d < 4; d++) {
      const x = (s + d) % 4;
      if (isWin([...handOf(pub, priv, x), id])) pend[x] = { hu: true, kong: null, pong: null, chi: [] };
    }
    if (Object.keys(pend).length) {
      pub.phase = 'claim'; pub.rob = true; pub.last = { id, by: s }; priv.pend = pend; priv.resp = {};
      note(pub, 'rob', s, id);
    } else finishAddKong(pub, priv);
  }
  tidy(pub, priv);
  return true;
}

/* Những gì người ở ghế s nhìn thấy được, để máy suy nghĩ: bài của mình, quân đã đánh và các bộ đã hạ */
export function viewFor(pub, priv, s) {
  const hand = handOf(pub, priv, s);
  const open = [...pub.river.map((r) => r[0]), ...pub.order.flatMap((c) => pub.melds[c].flatMap((m) => m.tiles))];
  return { hand, melds: meldsOf(pub, s), seen: counts([...hand, ...open].filter((id) => !isFlower(id))), drawn: priv.drawn };
}

export const waitingSeats = (priv) => Object.keys(priv.pend).map(Number).filter((s) => !priv.resp[s]);

/* Một người trả lời lời hỏi: type = hu | kong | pong | chi | pass; chi thì v là số thứ tự kiểu ăn */
export function respond(pub, priv, s, type, v = 0) {
  const o = priv.pend[s];
  if (pub.phase !== 'claim' || !o || priv.resp[s] || !['hu', 'kong', 'pong', 'chi', 'pass'].includes(type)) return false;   // type đến từ máy khách: chỉ nhận đúng 5 loại
  if (type === 'chi') { if (!Number.isInteger(v) || !o.chi[v]) return false; } else if (type !== 'pass' && !o[type]) return false;
  priv.resp[s] = { type, v };
  resolve(pub, priv);
  tidy(pub, priv);
  return true;
}

/* Ù được ưu tiên hơn phỗng/khui, phỗng/khui hơn ăn; nhiều người cùng ù thì người gần lượt nhất thắng.
   Chỉ chờ tiếp khi còn người chưa trả lời mà có thể giành được quân. */
function resolve(pub, priv) {
  const by = pub.last.by, dist = (s) => (s - by + 4) % 4;
  let best = null;
  Object.entries(priv.resp).forEach(([k, r]) => {
    const s = Number(k), rank = RANK[r.type];
    if (rank && (!best || rank > best.rank || (rank === best.rank && dist(s) < dist(best.s)))) best = { s, rank, ...r };
  });
  const blocked = waitingSeats(priv).some((s) => {
    const o = priv.pend[s], max = o.hu ? 3 : o.pong || o.kong ? 2 : 1;
    return !best || max > best.rank || (max === best.rank && dist(s) < dist(best.s));
  });
  if (blocked) return;

  if (!best) {
    if (pub.rob) finishAddKong(pub, priv); else draw(pub, priv, nextSeat(by));
    return;
  }
  const { s, type, v } = best, o = priv.pend[s], id = pub.last.id;
  if (type === 'hu') {
    if (!pub.rob) pub.river.pop();
    handOf(pub, priv, s).push(id);
    note(pub, 'hu', s, id);
    endGame(pub, priv, { seat: s, self: false, tile: id, from: by, rob: pub.rob });
    return;
  }
  const mine = type === 'chi' ? o.chi[v] : type === 'pong' ? o.pong : o.kong;
  pub.river.pop();
  take(pub, priv, s, mine);
  meldsOf(pub, s).push({ type, tiles: sortHand([...mine, id]), from: by });
  note(pub, type, s, id);
  if (type === 'kong') { draw(pub, priv, s, true); return; }
  pub.turn = s; pub.phase = 'discard'; priv.drawn = null; priv.pend = {}; priv.resp = {};
}
