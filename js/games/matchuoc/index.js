/* Trò Mạt chược (4 người, thiếu thì máy ngồi vào). Chủ phòng giữ tường bài và bài trên tay mọi người. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { animOn } from '../../core/fx.js';
import { broadcast, pname, sendTo } from '../../core/host.js';
import { render } from '../../core/room.js';
import { G } from '../../core/state.js';
import { toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseClaim, chooseTurn } from './bot.js';
import * as E from './engine.js';
import './land.js';
import { animateTable, resetMotion } from './motion.js';
import { WINDS, claimsFor, hasClaim, isWin, kindOf, selfKongs, sortHand, tileName } from './rules.js';
import { back, tile } from './tiles.js';

const data = () => G.mjData || (G.mjData = { hands: {}, wall: [], drawn: null, pend: {}, resp: {} });
const save = () => G.local || LS.set('bc_matchuoc', { code: G.code, d: data() });
const seatOf = (cid) => (G.st.mj ? G.st.mj.order.indexOf(cid) : -1);
const isBotCid = (st, cid) => st.players.some((p) => p.cid === cid && p.bot);
const isOff = (cid) => G.st.players.some((p) => p.cid === cid && !p.online && !p.bot);

/* ---------- chủ phòng ---------- */
function sendHandTo(cid) {
  const hand = data().hands[cid], mj = G.st.mj;
  if (!hand || !mj) return;
  if (cid === G.cid) { render(); return; }
  sendTo(cid, { t: 'mjhand', round: G.st.round, hand, drawn: mj.order[mj.turn] === cid ? data().drawn : null });
}
const sendHands = () => G.st.mj.order.forEach(sendHandTo);
function finish() {
  const st = G.st, w = st.mj.winner;
  st.phase = 'ended';
  if (!w) return;                                                   // hòa: giữ nguyên nhà cái
  const cid = st.mj.order[w.seat], p = st.players.find((x) => x.cid === cid);
  if (p) p.wins++;
  st.mjDealer = cid;                                                // ai ù thì làm cái ván sau
}
function hostStart() {
  const st = G.st;
  if (st.players.some((p) => !p.online && !p.bot)) { toast('Có người đang mất kết nối. Chờ họ vào lại hoặc mời họ ra.'); return; }
  while (st.players.length < 4) { const n = st.players.length; hostAddBot(); if (st.players.length === n) break; }
  if (st.players.length !== 4) { toast('Mạt chược cần đúng 4 người'); return; }
  const ids = st.players.map((p) => p.cid);
  let d = ids.indexOf(st.mjDealer);
  if (d < 0) d = Math.floor(Math.random() * 4);
  const order = [0, 1, 2, 3].map((i) => ids[(d + i) % 4]);       // chỗ ngồi giữ nguyên, chỉ đổi người đi đầu
  const g = E.newGame(order, shuffle(Array.from({ length: 144 }, (_, i) => i)));
  G.mjData = g.priv;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.mj = g.pub; st.mjDealer = order[0];
  if (g.pub.phase === 'over') finish();
  save(); sendHands(); broadcast();
}
function act(fn) {
  const st = G.st;
  if (st.phase !== 'playing' || !st.mj || !fn(st.mj, data())) return;
  if (st.mj.phase === 'over') finish();
  save(); sendHands(); broadcast();
}
/* mọi thao tác của người thật (tại máy chủ phòng hoặc gửi từ máy khách) và của máy đều đi qua đây */
function hostMove(cid, m) {
  const s = seatOf(cid);
  if (s < 0) return;
  if (m.kind === 'discard') act((pub, priv) => E.discard(pub, priv, s, m.tile));
  else if (m.kind === 'hu') act((pub, priv) => E.selfWin(pub, priv, s));
  else if (m.kind === 'kong') act((pub, priv) => E.selfKong(pub, priv, s, m.k));
  else if (m.kind === 'claim' && m.seq === G.st.mj.seq) act((pub, priv) => E.respond(pub, priv, s, m.type, m.v || 0));   // seq cũ = trả lời cho quân đã qua
}

/* ---------- máy ---------- */
function botTurn(st) {
  const mj = st.mj;
  if (!mj || st.phase !== 'playing' || mj.phase === 'over') return null;
  if (mj.phase === 'claim') {
    const s = E.waitingSeats(data()).find((x) => isBotCid(st, mj.order[x]));
    return s === undefined ? null : mj.order[s];
  }
  const cid = mj.order[mj.turn];
  return isBotCid(st, cid) ? cid : null;
}
function botAct(cid, level = G.st.botLevel || 'normal') {
  const mj = G.st.mj, s = seatOf(cid);
  if (s < 0) return;
  if (mj.phase === 'claim') {
    const o = data().pend[s];
    if (!o || data().resp[s]) return;
    const d = chooseClaim(E.viewFor(mj, data(), s), o, level);
    hostMove(cid, { kind: 'claim', type: d.type, v: d.v, seq: mj.seq });
  } else if (mj.turn === s) {
    const d = chooseTurn(E.viewFor(mj, data(), s), level);
    hostMove(cid, d.type === 'hu' ? { kind: 'hu' } : d.type === 'kong' ? { kind: 'kong', k: d.kind } : { kind: 'discard', tile: d.id });
  }
}
/* người đang được chờ mà mất kết nối */
function offlineNow() {
  const mj = G.st.mj;
  const seats = mj.phase === 'claim' ? E.waitingSeats(data()) : mj.phase === 'discard' ? [mj.turn] : [];
  return seats.map((s) => mj.order[s]).filter(isOff);
}

/* ---------- bài của mình ---------- */
const myHand = () => (G.role === 'host' ? data().hands[G.cid] : G.mjRound === G.st.round && G.mjHand) || [];
function myDrawn() {
  const mj = G.st.mj;
  if (!mj || mj.order[mj.turn] !== G.cid) return null;
  if (G.role === 'host') return data().drawn;
  return G.mjRound === G.st.round ? G.mjDrawn : null;
}
const askKey = () => G.st.round + ':' + G.st.mj.seq;
/* Mình có đang được hỏi ăn / phỗng / khui / ù không. Trả về các lựa chọn, hoặc null */
function myClaim() {
  const st = G.st, mj = st.mj, me = seatOf(G.cid);
  if (st.phase !== 'playing' || !mj || mj.phase !== 'claim' || me < 0 || me === mj.last.by) return null;
  if (G.role === 'host') return data().resp[me] ? null : data().pend[me] || null;
  if (G.mjDone === askKey()) return null;                            // đã trả lời, đang chờ người khác
  const hand = myHand();
  if (!hand.length) return null;
  if (mj.rob) return isWin([...hand, mj.last.id]) ? { hu: true, kong: null, pong: null, chi: [] } : null;
  const o = claimsFor(hand, mj.last.id, me === (mj.last.by + 1) % 4);
  if (!mj.wall) o.kong = null;
  return hasClaim(o) ? o : null;
}
function send(m) {
  if (G.role === 'host') { hostMove(G.cid, m); return true; }
  if (G.hostConn && G.hostConn.open) { G.hostConn.send({ t: 'mjmove', ...m }); return true; }
  toast('Đang mất kết nối, thử lại sau giây lát');
  return false;
}

/* ---------- giao diện ---------- */
const who = (cid) => (cid === G.cid ? 'Bạn' : esc(pname(cid)));
const WIND_CH = '東南西北';
function meldHtml(m, small = ' sm') {
  const t = m.type === 'ckong' ? [back(small), tile(m.tiles[1], small), tile(m.tiles[2], small), back(small)] : m.tiles.map((id) => tile(id, small));
  return `<span class="mjmeld">${t.join('')}</span>`;
}
const meldsHtml = (mj, cid) => mj.melds[cid].map((m) => meldHtml(m)).join('');
function noteText(mj) {
  const ev = mj.ev;
  if (!ev) return '';
  const name = who(mj.order[ev.seat]);
  if (ev.type === 'deal') return `${name} đánh trước`;
  if (ev.type === 'discard') return `${name} đánh ${tileName(ev.id)}`;
  if (ev.type === 'flower') return `${name} bốc ${tileName(ev.id)}, bốc bù`;
  if (ev.type === 'chi') return `${name} ăn ${tileName(ev.id)}`;
  if (ev.type === 'pong') return `${name} phỗng ${tileName(ev.id)}`;
  if (ev.type === 'kong') return `${name} khui`;
  if (ev.type === 'rob') return `${name} khui thêm ${tileName(ev.id)}`;
  if (ev.type === 'hu') return `${name} ù!`;
  return 'Hết bài';
}
const CALL = { chi: 'ĂN!', pong: 'PHỖNG!', kong: 'KHUI!', rob: 'KHUI!', hu: 'Ù!' };
function seatInfo(mj, s) {
  const cid = mj.order[s], p = G.st.players.find((x) => x.cid === cid) || { name: '?', online: false, wins: 0 };
  const turn = G.st.phase === 'playing' && mj.phase === 'discard' && mj.turn === s;
  const win = mj.winner && mj.winner.seat === s;
  const fl = mj.flowers[cid].length;
  return { cid, p, stats: `🏆${p.wins}${fl ? ' ✿' + fl : ''}`, cls: (turn ? ' turn' : '') + (win ? ' win' : '') + (p.online ? '' : ' off') };
}
const revealHtml = (ids) => `<div class="mjreveal">${sortHand(ids).map((id) => tile(id)).join('')}</div>`;
/* người ngồi đối diện: một hàng ngang trên đầu bàn */
function topHtml(mj, s) {
  const { cid, p, stats, cls } = seatInfo(mj, s);
  return `<div class="mjtop${cls}">
    <span class="mjplate"><i class="mjwd">${WIND_CH[s]}</i><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}</b><small>${stats}</small></span>
    ${mj.reveal ? revealHtml(mj.reveal[cid]) : `<span class="mjstrip">${back().repeat(mj.counts[cid])}</span>`}${meldsHtml(mj, cid)}</div>`;
}
/* người hai bên: một cột dọc, mỗi vạch xanh là một quân đang úp */
function sideHtml(mj, s, side) {
  const { cid, p, stats, cls } = seatInfo(mj, s);
  return `<div class="mjside ${side}${cls}"><i class="mjwd">${WIND_CH[s]}</i>
    <b>${p.bot ? '🤖 ' : ''}${esc(p.name)}</b><small>${stats}</small>
    <div class="mjmelds">${meldsHtml(mj, cid)}</div>${mj.reveal ? revealHtml(mj.reveal[cid]) : `<div class="mjstack">${'<i></i>'.repeat(mj.counts[cid])}</div>`}</div>`;
}
/* quân người này đã đánh. Hai bên xếp tối đa 3 hàng, trên dưới 2 hàng, nhiều hơn thì nới ngang nên không đè nhau */
function poolHtml(mj, s, spot, last) {
  const ids = mj.river.filter((r) => r[1] === s).map((r) => r[0]);
  const rows = spot === 'left' || spot === 'right' ? 3 : 2;
  const cols = Math.max(rows === 3 ? 6 : 11, Math.ceil(ids.length / rows));
  return `<div class="mjpool p-${spot}" style="--c:${cols}">${ids.map((id) => tile(id, id === last ? ' last' : '')).join('')}</div>`;
}
function renderGame() {
  const st = G.st, mj = st.mj, box = $('#rMJ');
  if (!mj) { box.innerHTML = ''; resetMotion(); return; }
  const me = seatOf(G.cid), base = Math.max(me, 0), playing = st.phase === 'playing';
  /* đi ngược chiều kim đồng hồ: người sau mình bên phải, đối diện ở trên, người ngay trước mình (được ăn quân của họ) bên trái */
  const at = (d) => (base + d) % 4;
  const asking = myClaim();
  const end = mj.river[mj.river.length - 1], last = end && mj.ev && mj.ev.id === end[0] ? end[0] : -1;
  const pools = ['bottom', 'right', 'top', 'left'].map((spot, d) => poolHtml(mj, at(d), spot, last)).join('');
  const now = !playing ? -1 : mj.phase === 'discard' ? mj.turn : mj.phase === 'claim' ? mj.last.by : -1;
  const dial = `<div class="mjdial"><b>${mj.wall}</b><span>quân còn</span>${[0, 1, 2, 3].map((d) => `<i class="d${d}${now === at(d) ? ' on' : ''}">${WIND_CH[at(d)]}</i>`).join('')}</div>`;
  const callLeft = G.mjCall ? G.mjCall.until - performance.now() : 0;          // vẽ lại giữa chừng thì chữ hô chạy tiếp, không diễn lại
  const mineInfo = seatInfo(mj, base), myTurn = playing && mj.phase === 'discard' && mj.turn === me;
  const flowers = mj.flowers[mineInfo.cid];
  let cells = '<p class="mjwatch">Bạn đang xem ván này.</p>';
  if (me >= 0) {
    const drawn = myDrawn(), hand = sortHand(myHand());
    if (drawn !== null && hand.includes(drawn)) { hand.splice(hand.indexOf(drawn), 1); hand.push(drawn); }   // quân vừa bốc để cuối
    const hot = new Set(asking ? [...(asking.pong || []), ...(asking.kong || []), ...asking.chi.flat()] : []);
    cells = hand.map((id) => tile(id, (G.mjSel === id && myTurn ? ' sel' : '') + (id === drawn ? ' drawn' : '') + (hot.has(id) ? ' hot' : ''), 'button')).join('');
  }
  box.innerHTML = `<div class="mjtable">${topHtml(mj, at(2))}${sideHtml(mj, at(3), 'l')}${sideHtml(mj, at(1), 'r')}${pools}${dial}
    ${callLeft > 0 ? `<div class="mjcall${G.mjCall.type === 'hu' ? ' hu' : ''}" style="animation-duration:${G.mjCall.ms}ms;animation-delay:-${Math.round(G.mjCall.ms - callLeft)}ms">${CALL[G.mjCall.type]}</div>` : ''}
    <div class="mjnote${myTurn ? ' turn' : ''}"><span>${noteText(mj)}</span><b>${me >= 0 ? 'Bạn' : esc(mineInfo.p.name)} · gió ${WINDS[base]} · 🏆${mineInfo.p.wins}</b></div>
    <div class="mjmine">${meldsHtml(mj, mineInfo.cid)}${flowers.length ? `<span class="mjmeld flowers">${flowers.map((id) => tile(id)).join('')}</span>` : ''}</div>
  </div><div class="mjhand">${cells}</div>`;
  const ready = me < 0 || G.role === 'host' || myHand().length === mj.counts[G.cid];
  animateTable(box, { mj, round: st.round, base, playing, ready, drawn: me >= 0 ? myDrawn() : null });
}
function renderBar(bar) {
  const st = G.st, mj = st.mj;
  if (!mj) return;
  const me = seatOf(G.cid);
  const hint = (t) => `<p class="mjhint">${t}</p>`;
  const skip = G.role === 'host' && offlineNow().length ? '<button class="btn" data-act="mjskip">ĐÁNH HỘ (mất kết nối)</button>' : '';
  const one = (html) => { bar.innerHTML = `<div class="mjact one">${html}</div>`; };
  if (mj.phase === 'claim') {
    const o = myClaim();
    if (!o) { one(skip); return; }
    const id = mj.last.id;
    const btn = (v, label, cls = 'btn') => `<button class="${cls}" data-act="mjclaim" data-v="${v}">${label}</button>`;
    bar.innerHTML = `<div class="mjact many"><div class="mjask"><div class="mjlast">${tile(id, ' mjbig')}<small>${who(mj.order[mj.last.by])}</small></div><div class="mjbtns">
      ${o.hu ? btn('hu', 'Ù!', 'btn red') : ''}${o.kong ? btn('kong', 'KHUI') : ''}${o.pong ? btn('pong', 'PHỖNG') : ''}
      ${o.chi.map((ids, i) => btn('chi:' + i, 'ĂN ' + sortHand([...ids, id]).map((x) => tile(x)).join(''), 'btn mjchi')).join('')}
      ${btn('pass', 'BỎ QUA', 'ghostbtn')}</div></div></div>`;
    return;
  }
  if (mj.turn !== me) { one(skip); return; }
  const hand = myHand(), drawn = myDrawn(), btns = [];
  if (drawn !== null && isWin(hand)) btns.push('<button class="btn red" data-act="mjhu">Ù!</button>');
  if (drawn !== null && mj.wall) selfKongs(hand, mj.melds[G.cid]).forEach((k) => {
    const id = hand.find((x) => kindOf(x) === k.kind);
    btns.push(`<button class="ghostbtn" data-act="mjkong" data-v="${k.kind}">KHUI ${tileName(id)}</button>`);
  });
  if (G.mjSel != null && hand.includes(G.mjSel)) btns.push(`<button class="btn" data-act="mjdiscard">ĐÁNH ${tileName(G.mjSel).toUpperCase()}</button>`);
  if (btns.length > 1) bar.innerHTML = `<div class="mjact many"><div class="mjbtns">${btns.join('')}</div></div>`;
  else one(btns[0] || hint('Tới lượt bạn: chạm quân để chọn, chạm lần nữa để đánh'));
}
function renderLobby(st, host) {
  $('#rLobby').innerHTML = `<details class="card how"><summary>Luật Mạt chược (chạm để xem)</summary><ol>
      <li>144 quân: <b>Vạn, Sách, Văn</b> (số 1–9), gió <b>Đông Nam Tây Bắc</b>, <b>Trung Phát Bạch</b> (mỗi quân 4 lá) và 8 quân <b>hoa</b>.</li>
      <li>Mỗi người 13 quân. Tới lượt thì bốc 1, đánh 1.</li>
      <li><b>Ù</b> khi bài thành <b>4 phu + 1 đôi mắt</b>. Phu là 3 quân giống nhau, hoặc 3 số liên tiếp cùng chất.</li>
      <li><b>Ăn</b>: chỉ lấy quân của người ngay trước mình để thành dây. <b>Phỗng</b>: lấy quân của bất kỳ ai khi đang có đôi.</li>
      <li><b>Khui</b>: đủ 4 quân giống nhau, được bốc bù 1 quân. Khui thêm vào bộ đã phỗng mà người khác đang chờ quân đó thì họ được cướp để ù.</li>
      <li><b>Hoa</b>: bốc phải thì lật ra, bốc bù. Hoa không tính vào bài.</li>
      <li>Ưu tiên: ù → phỗng/khui → ăn. Hai người cùng ù thì người gần lượt hơn thắng. Hết bài mà chưa ai ù là hòa. Ai ù làm cái ván sau.</li></ol></details>
    <p class="hint center">📱 Vào ván màn hình xoay ngang, bạn cầm ngang máy nhé.</p>
    ${host ? botCardHtml(st) + '<button class="btn big" data-act="start">CHIA BÀI</button><p class="hint center">Thiếu người thì máy tự ngồi vào cho đủ 4.</p>' : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
function renderOver(el, host) {
  const st = G.st, mj = st.mj;
  if (!mj || st.phase !== 'ended') { el.hidden = true; return; }
  const wait = (G.mjOverAt || 0) - performance.now();               // có người ù: cho xem hiệu ứng trên bàn rồi mới hiện bảng kết quả
  if (wait > 0) {
    el.hidden = true; el.innerHTML = '';
    clearTimeout(G.mjOverTimer); G.mjOverTimer = setTimeout(render, wait + 20);
    return;
  }
  const w = mj.winner;
  let top = '<div class="big">🤝</div><h2>HÒA!</h2><p class="hint">Hết bài mà chưa ai ù</p>';
  if (w) {
    const cid = mj.order[w.seat];
    const rest = mj.reveal[cid].slice();
    rest.splice(rest.indexOf(w.tile), 1);
    const how = w.self ? 'Tự bốc được quân ù' : w.rob ? 'Cướp khui của ' + who(mj.order[w.from]) : 'Ù quân ' + who(mj.order[w.from]) + ' vừa đánh';
    top = `<div class="big">🀄</div><h2>${esc(pname(cid))} Ù!</h2><p class="hint">${how}</p>
      <div class="mjwin">${meldsHtml(mj, cid)}<span class="mjmeld shown">${rest.map((id) => tile(id, ' sm')).join('')}${tile(w.tile, ' sm last')}</span></div>`;
  }
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal mjres"><div>${top}</div><div><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem bài cả bàn</button></div></div>`;
}
function onState(st) {
  const mj = st.mj, prev = G.mjPrev;
  const cur = G.mjPrev = mj ? { round: st.round, seq: mj.seq, phase: st.phase } : null;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round, step = !fresh && prev.seq !== cur.seq;
  if (fresh || step) G.mjSel = null;
  if (fresh && st.phase === 'playing') { Snd.sfx('mjShuffle'); G.mjCall = null; }
  else if (step && mj.ev) {
    const t = mj.ev.type;
    if (t === 'discard') Snd.sfx('mjClack');
    else if (t === 'flower') Snd.sfx('mjFlower');
    else if (CALL[t]) { const ms = t === 'hu' ? 2000 : 1100; G.mjCall = { type: t, ms, until: performance.now() + ms }; if (t !== 'hu') Snd.sfx('mjCall'); }
  }
  const mine = st.phase === 'playing' && ((mj.phase === 'discard' && mj.order[mj.turn] === G.cid) || myClaim());
  if (mine && G.mjAlert !== askKey()) { G.mjAlert = askKey(); setTimeout(() => Snd.sfx('turn'), fresh ? 1400 : 250); vibrate(40); }
  if (st.phase === 'ended' && prev && prev.phase === 'playing') {
    const won = mj.winner && mj.order[mj.winner.seat] === G.cid;
    Snd.sfx(won ? 'win' : mj.winner ? 'other' : 'pass');
    if (won) vibrate([80, 60, 80]);
    G.mjOverAt = mj.winner && animOn() ? performance.now() + 2300 : 0;
  }
}

registerGame({
  id: 'matchuoc', title: 'MẠT CHƯỢC', name: 'Mạt chược', icon: '🀄', cardTitle: 'Mạt chược', blurb: '4 người, thiếu thì máy ngồi vào · 144 quân, có hoa',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng; thiếu người thì máy ngồi vào cho đủ 4.',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rMJ',
  bots: true, botTurn, botAct: (cid) => botAct(cid),
  botDelay: () => { const mj = G.st.mj; return !mj ? 0 : CALL[mj.ev?.type] ? 700 : mj.river.length ? 0 : 1300; },   // đầu ván chờ chia bài xong
  quietActs: ['mjdiscard', 'mjclaim', 'mjhu', 'mjkong'],
  hostStart, renderLobby, renderGame, renderOver, renderBar, onState,
  onPlayerJoined: sendHandTo,
  onResume() { const s = LS.get('bc_matchuoc', null); if (s && s.code === G.code) G.mjData = s.d; },
  resetLocal() { G.mjData = null; G.mjHand = null; G.mjDrawn = null; G.mjRound = null; G.mjSel = null; G.mjPrev = null; G.mjDone = null; G.mjAlert = null; G.mjCall = null; G.mjOverAt = 0; clearTimeout(G.mjOverTimer); resetMotion(); },
  hostMessage(cid, m) { if (m.t !== 'mjmove') return false; hostMove(cid, m); return true; },
  guestMessage(m) {
    if (m.t !== 'mjhand') return false;
    const ok = (i) => Number.isInteger(i) && i >= 0 && i < 144;
    G.mjHand = Array.isArray(m.hand) ? m.hand.filter(ok) : [];
    G.mjDrawn = ok(m.drawn) ? m.drawn : null;
    G.mjRound = m.round; render(); return true;
  },
  onTap(e) {
    const el = e.target.closest && e.target.closest('#rMJ .mjhand .mjt');
    if (!el) return false;
    const mj = G.st.mj;
    if (!mj || G.st.phase !== 'playing' || mj.phase !== 'discard' || mj.order[mj.turn] !== G.cid) return true;
    const id = Number(el.dataset.i);
    if (G.mjSel === id) { G.mjSel = null; send({ kind: 'discard', tile: id }); }
    else { G.mjSel = id; Snd.sfx('mjPick'); }
    render(); return true;
  },
  actions: {
    mjdiscard() { const id = G.mjSel; if (id != null) { G.mjSel = null; send({ kind: 'discard', tile: id }); } },
    mjhu() { send({ kind: 'hu' }); },
    mjkong(b) { send({ kind: 'kong', k: Number(b.dataset.v) }); },
    mjclaim(b) {
      const [type, v] = b.dataset.v.split(':'), key = askKey();
      if (send({ kind: 'claim', type, v: Number(v || 0), seq: G.st.mj.seq }) && G.role !== 'host') { G.mjDone = key; render(); }
    },
    mjskip() {
      if (G.role !== 'host') return;
      offlineNow().forEach((cid) => {
        const mj = G.st.mj, s = seatOf(cid);
        if (G.st.phase !== 'playing') return;
        if (mj.phase === 'claim') hostMove(cid, { kind: 'claim', type: data().pend[s]?.hu ? 'hu' : 'pass', seq: mj.seq });
        else if (mj.turn === s) botAct(cid, 'normal');
      });
    },
    botadd: hostAddBot, botdel: hostRemoveBot,
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
