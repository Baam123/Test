/* Trò Cờ vua (2 người, hoặc 1 người với máy): chủ phòng giữ luật, kiểm tra từng nước đi.
   Luật nằm ở rules.js, máy ở bot.js, hình quân ở pieces.js. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { animOn } from '../../core/fx.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { acceptsDraw, chooseMove } from './bot.js';
import { applyMove, CASTLE_K, CASTLE_Q, EP, findMove, inCheck, legalMoves, material, other, outcome, parseFEN, posKey, replay, san, START_FEN, startPos, toFEN } from './rules.js';
import { pieceSvg, PROMO_PIECES } from './pieces.js';

const ANIM_MS = 260, TAIL = 250;
const SIDE = { w: 'Trắng', b: 'Đen' };
const FILES = 'abcdefgh';

/* ---------- chủ phòng ---------- */
export function hostStartCV() {
  const st = G.st;
  if (st.players.some((p) => !p.online && !p.bot)) { toast('Có người đang mất kết nối. Chờ họ vào lại hoặc mời họ ra.'); return; }
  while (st.players.length < 2) { const n = st.players.length; hostAddBot(); if (st.players.length === n) break; }
  if (st.players.length !== 2) { toast('Cờ vua cần đúng 2 người chơi'); return; }
  const host = st.players.find((p) => p.cid === G.cid) || st.players[0], oth = st.players.find((p) => p !== host);
  clearTimeout(G.cvTimer); G.cvBusy = 0;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  const pref = st.cvPref || 'w';
  const hostWhite = pref === 'r' ? Math.random() < 0.5 : (pref === 'w') === (st.round % 2 === 1);        // ván lẻ đúng ý chủ phòng, ván chẵn đổi màu
  st.cv = { seats: { w: hostWhite ? host.cid : oth.cid, b: hostWhite ? oth.cid : host.cid }, fen: START_FEN, moves: [], last: null, over: false, result: null, reason: null, winner: null, draw: null, drawBlock: { w: -1, b: -1 }, note: '' };
  G.cvHist = new Map([[posKey(startPos()), 1]]);
  broadcast();
}
const colorOfCid = (cv, cid) => (cv.seats.w === cid ? 'w' : cv.seats.b === cid ? 'b' : null);

export function hostCVMove(cid, from, to, pr) {
  const st = G.st, cv = st.cv;
  if (!cv || st.phase !== 'playing' || cv.over) return false;
  const pos = parseFEN(cv.fen), color = pos.turn;
  if (cv.seats[color] !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return false; }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 63 || to < 0 || to > 63) return false;
  pr = ['q', 'r', 'b', 'n'].includes(pr) ? pr : '';
  const m = findMove(pos, from, to, pr);
  if (!m) { toastTo(cid, 'Nước đi không hợp lệ'); return false; }
  const s = san(pos, m), np = applyMove(pos, m), nms = legalMoves(np);
  const key = posKey(np, nms), cnt = ((G.cvHist && G.cvHist.get(key)) || 0) + 1;
  if (!G.cvHist) G.cvHist = new Map();
  G.cvHist.set(key, cnt);
  cv.fen = toFEN(np); cv.moves.push([m.f, m.t, m.pr || '', s]);
  cv.last = {
    f: m.f, t: m.t, id: cv.moves.length, cap: m.c, pr: m.pr || '',
    capSq: m.fl === EP ? (color === 'w' ? m.t + 8 : m.t - 8) : (m.c !== '.' ? m.t : -1),
    rook: m.fl === CASTLE_K ? [m.t + 1, m.t - 1] : m.fl === CASTLE_Q ? [m.t - 2, m.t + 1] : null,
  };
  cv.draw = null; cv.note = '';
  G.cvBusy = Date.now() + ANIM_MS + TAIL;
  const o = outcome(np, cnt, nms);
  if (o.over) { cv.over = true; cv.result = o.result; cv.reason = o.reason; broadcast(); clearTimeout(G.cvTimer); G.cvTimer = setTimeout(cvFinish, ANIM_MS + TAIL); return true; }
  broadcast();
  return true;
}
function endNow(result, reason) {
  const cv = G.st.cv;
  cv.over = true; cv.result = result; cv.reason = reason; cv.draw = null;
  cvFinish();
}
export function hostCVResign(cid) {
  const st = G.st, cv = st.cv;
  if (!cv || st.phase !== 'playing' || cv.over) return;
  const c = colorOfCid(cv, cid); if (!c) return;
  endNow(c === 'w' ? '0-1' : '1-0', 'resign');
}
export function hostCVDraw(cid) {
  const st = G.st, cv = st.cv;
  if (!cv || st.phase !== 'playing' || cv.over) return;
  const c = colorOfCid(cv, cid); if (!c) return;
  if (cv.drawBlock[c] >= cv.moves.length) { toastTo(cid, 'Hãy đi một nước rồi hãy xin hòa lại'); return; }
  cv.drawBlock[c] = cv.moves.length;
  const oppCid = cv.seats[other(c)], oppP = st.players.find((p) => p.cid === oppCid);
  if (oppP && oppP.bot) {
    if (acceptsDraw(parseFEN(cv.fen), other(c))) { endNow('1/2-1/2', 'agreed'); return; }
    cv.note = 'Máy không đồng ý hòa'; broadcast(); return;
  }
  cv.draw = c; cv.note = pname(cid) + ' xin hòa'; broadcast();
}
export function hostCVDrawReply(cid, yes) {
  const st = G.st, cv = st.cv;
  if (!cv || st.phase !== 'playing' || cv.over) return;
  const c = colorOfCid(cv, cid);
  if (!c || cv.draw !== other(c)) return;
  if (yes) { endNow('1/2-1/2', 'agreed'); return; }
  cv.draw = null; cv.note = pname(cid) + ' không đồng ý hòa'; broadcast();
}
export function cvFinish() {
  const st = G.st, cv = st.cv;
  if (!cv || !cv.over || st.phase !== 'playing') return;
  const color = cv.result === '1-0' ? 'w' : cv.result === '0-1' ? 'b' : null;
  if (color) {
    const cid = cv.seats[color], p = st.players.find((x) => x.cid === cid);
    if (p) p.wins++;
    cv.winner = { color, cid, name: p ? p.name : '?' };
  }
  st.phase = 'ended';
  broadcast();
}
export function cvOnResume() {
  const st = G.st, cv = st.cv;
  if (!cv) return;
  G.cvHist = replay(cv.moves).counts;
  if (st.phase === 'playing' && cv.over) cvFinish();
}
export function cvHostMessage(cid, m) {
  switch (m.t) {
    case 'cvmove': hostCVMove(cid, Number(m.from), Number(m.to), String(m.pr || '')); return true;
    case 'cvresign': hostCVResign(cid); return true;
    case 'cvdraw': hostCVDraw(cid); return true;
    case 'cvdrawyes': hostCVDrawReply(cid, true); return true;
    case 'cvdrawno': hostCVDrawReply(cid, false); return true;
    default: return false;
  }
}

/* ---------- máy ---------- */
export function cvBotTurn(st) {
  const cv = st.cv;
  if (st.phase !== 'playing' || !cv || cv.over) return null;
  const cid = cv.seats[cv.fen.split(' ')[1]];
  return st.players.some((p) => p.cid === cid && p.bot) ? cid : null;
}
export function cvBotAct(cid) {
  const st = G.st, cv = st.cv;
  if (!cv || cv.over || cv.seats[cv.fen.split(' ')[1]] !== cid) return;
  const pos = parseFEN(cv.fen);
  let m = null;
  try { m = chooseMove(pos, st.botLevel || 'normal'); } catch (e) { m = null; }
  if (!m) m = legalMoves(pos)[0];
  if (m) hostCVMove(cid, m.f, m.t, m.pr || '');
}

/* ---------- phía mọi máy: âm thanh, hoạt ảnh ---------- */
export function cvOnState(st) {
  const cv = st.cv, prev = G.cvPrev;
  G.cvPrev = cv ? { round: st.round, id: cv.last ? cv.last.id : 0, n: cv.moves.length } : null;
  if (!cv) { G.cvAnim = null; G.cvAnimId = null; G.lastPhase = st.phase; return; }
  const fresh = !prev || prev.round !== st.round;
  const id = cv.last ? cv.last.id : 0;
  if (fresh) { G.cvAnim = null; G.cvSel = -1; G.cvPromo = null; if (st.phase === 'playing' && !cv.moves.length) Snd.sfx('setup'); }
  else if (id !== prev.id) {
    G.cvSel = -1; G.cvPromo = null;
    if (cv.last) {
      if (animOn()) { G.cvAnim = cv.last; G.cvAnimUntil = performance.now() + 450; }
      const pos = parseFEN(cv.fen);
      Snd.sfx(inCheck(pos) ? 'check' : cv.last.cap !== '.' ? 'take' : 'piece');
      const mine = colorOfCid(cv, G.cid);
      if (mine && st.phase === 'playing' && !cv.over && pos.turn === mine) { setTimeout(() => Snd.sfx('turn'), 300); vibrate(40); }   // đối thủ vừa đi: tới lượt mình
    }
  }
  if (G.lastPhase === 'playing' && st.phase === 'ended') {
    if (cv.winner) { if (cv.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx('other'); }
    else Snd.sfx('pass');
  }
  G.lastPhase = st.phase;
}
export function cvResetLocal() {
  clearTimeout(G.cvTimer); clearTimeout(G.cvResignTimer);
  G.cvBusy = 0; G.cvBuilt = null; G.cvPrev = null; G.cvAnim = null; G.cvAnimId = null; G.cvSel = -1; G.cvPromo = null; G.cvResignAt = 0; G.cvHist = null; G.cvHtml = null;
}

/* ---------- giao diện ---------- */
const rcOf = (sq, flipped) => { const r = sq >> 3, c = sq & 7; return flipped ? [7 - r, 7 - c] : [r, c]; };
const myColor = (cv) => (colorOfCid(cv, G.cid) || 'w');
const playerOf = (st, cid) => st.players.find((x) => x.cid === cid) || { name: '?', online: false };

function skeleton(flipped) {
  let sq = '';
  for (let d = 0; d < 64; d++) {
    const r = d >> 3, c = d & 7, s = flipped ? 63 - d : d, light = ((s >> 3) + (s & 7)) % 2 === 0;
    sq += `<div class="cvsq ${light ? 'l' : 'd'}" data-sq="${s}" id="cvq${d}">${c === 0 ? `<i class="cvr">${8 - (s >> 3)}</i>` : ''}${r === 7 ? `<i class="cvf">${FILES[s & 7]}</i>` : ''}<span class="cvslot"></span></div>`;
  }
  return `<div class="cvst" id="cvTop"></div><div class="cvb" id="cvBoard">${sq}<div id="cvPromoBox"></div></div><div class="cvst" id="cvBot"></div><div class="cvmoves" id="cvMoves"></div>`;
}
function stripHtml(st, cv, color, pos, turnColor, playing) {
  const p = playerOf(st, cv.seats[color]), diff = material(pos, color) - material(pos, other(color));
  const thinking = playing && turnColor === color && p.bot ? ' <span class="cvthink">…</span>' : '';
  return `<div class="oqs cvstrip${playing && turnColor === color ? ' turn' : ''}${p.online ? '' : ' off'}"><b><i class="cvdot ${color}"></i>${p.bot ? '🤖 ' : ''}${esc(p.name)}${cv.seats[color] === G.cid ? ' (bạn)' : ''}${thinking}</b><span class="sc">${SIDE[color]}${diff > 0 ? ' +' + diff : ''}</span></div>`;
}
function movesHtml(cv) {
  let h = '';
  cv.moves.forEach((m, i) => {
    if (i % 2 === 0) h += `<span class="n">${i / 2 + 1}.</span>`;
    h += `<span class="m${i === cv.moves.length - 1 ? ' cur' : ''}">${esc(m[3])}</span>`;
  });
  return h || '<span class="hint" style="margin:0">Chưa có nước đi nào</span>';
}

export function renderCV() {
  const st = G.st, cv = st.cv, box = $('#rCV');
  if (!cv) { box.innerHTML = ''; G.cvBuilt = null; return; }
  const me = myColor(cv), flipped = me === 'b', key = st.round + ':' + me;
  if (G.cvBuilt !== key || !$('#cvBoard')) { box.innerHTML = skeleton(flipped); G.cvBuilt = key; G.cvHtml = {}; G.cvSel = -1; G.cvPromo = null; }
  const pos = parseFEN(cv.fen), playing = st.phase === 'playing' && !cv.over, myTurn = playing && pos.turn === me && cv.seats[me] === G.cid;
  const legal = myTurn ? legalMoves(pos) : [];
  if (G.cvSel >= 0 && !legal.some((m) => m.f === G.cvSel)) G.cvSel = -1;
  const dests = new Map();
  if (G.cvSel >= 0) legal.filter((m) => m.f === G.cvSel).forEach((m) => dests.set(m.t, m));
  const chk = inCheck(pos) ? pos.ks[pos.turn === 'w' ? 0 : 1] : -1;
  const anim = G.cvAnim && performance.now() < (G.cvAnimUntil || 0) ? G.cvAnim : null;
  const last = cv.last;
  const cache = G.cvHtml || (G.cvHtml = {});
  for (let d = 0; d < 64; d++) {
    const s = flipped ? 63 - d : d, el = $('#cvq' + d); if (!el) continue;
    const base = ((s >> 3) + (s & 7)) % 2 === 0 ? 'l' : 'd';
    let cls = 'cvsq ' + base;
    if (last && (s === last.f || s === last.t)) cls += ' last';
    if (s === G.cvSel) cls += ' sel';
    if (s === chk) cls += ' chk';
    if (dests.has(s)) cls += pos.b[s] !== '.' || dests.get(s).fl === EP ? ' cap' : ' dot';
    if (myTurn && pos.b[s] !== '.' && legal.some((m) => m.f === s)) cls += ' mine';
    if (el.className !== cls) el.className = cls;
    let html = '';
    const ch = pos.b[s];
    if (anim && anim.capSq === s && anim.cap !== '.' && anim.capSq !== anim.t) html += pieceSvg(anim.cap, 'gh');
    else if (anim && anim.t === s && anim.cap !== '.') html += pieceSvg(anim.cap, 'gh');
    if (ch !== '.') {
      let mv = '', style = '';
      if (anim && anim.t === s) { const [r0, c0] = rcOf(anim.f, flipped), [r1, c1] = rcOf(anim.t, flipped); mv = 'mv'; style = `--dx:${c0 - c1};--dy:${r0 - r1}`; }
      else if (anim && anim.rook && anim.rook[1] === s) { const [r0, c0] = rcOf(anim.rook[0], flipped), [r1, c1] = rcOf(anim.rook[1], flipped); mv = 'mv'; style = `--dx:${c0 - c1};--dy:${r0 - r1}`; }
      html += pieceSvg(ch, mv, style);
    }
    if (cache[d] !== html) { cache[d] = html; el.querySelector('.cvslot').innerHTML = html; }
  }
  const top = other(me);
  $('#cvTop').innerHTML = stripHtml(st, cv, top, pos, pos.turn, playing);
  $('#cvBot').innerHTML = stripHtml(st, cv, me, pos, pos.turn, playing);
  const mv = $('#cvMoves'), mh = movesHtml(cv);
  if (mv.dataset.h !== String(cv.moves.length)) { mv.innerHTML = mh; mv.dataset.h = String(cv.moves.length); mv.scrollLeft = mv.scrollWidth; }
  $('#cvPromoBox').innerHTML = G.cvPromo && myTurn
    ? `<div class="cvpromo" data-act="cvpromocancel"><div class="cvpt">Phong thành:</div>${PROMO_PIECES.map((k) => `<button class="cvpb" data-act="cvpromo" data-v="${k}" aria-label="${k}">${pieceSvg(me === 'w' ? k.toUpperCase() : k)}</button>`).join('')}</div>`
    : '';
}

export function resultText(cv) {
  const win = cv.result === '1-0' ? 'w' : cv.result === '0-1' ? 'b' : null;
  switch (cv.reason) {
    case 'checkmate': return 'Chiếu hết! ' + SIDE[win] + ' thắng';
    case 'resign': return SIDE[other(win)] + ' đầu hàng, ' + SIDE[win] + ' thắng';
    case 'stalemate': return 'Hòa: bí nước (không còn nước đi nhưng không bị chiếu)';
    case 'material': return 'Hòa: không còn đủ quân để chiếu hết';
    case 'fifty': return 'Hòa: 50 nước không ăn quân cũng không đi tốt';
    case 'repetition': return 'Hòa: thế cờ lặp lại 3 lần';
    case 'agreed': return 'Hòa: hai bên đồng ý';
    default: return '';
  }
}
export function renderCVBar(bar) {
  const st = G.st, cv = st.cv, hint = (t, c = '') => `<p class="hint center${c}" style="margin:6px">${t}</p>`;
  if (!cv) { bar.innerHTML = ''; return; }
  if (cv.over) { bar.innerHTML = hint('🏁 ' + esc(resultText(cv))); return; }
  const pos = parseFEN(cv.fen), me = colorOfCid(cv, G.cid);
  const myTurn = me && pos.turn === me, p = playerOf(st, cv.seats[pos.turn]);
  let line;
  if (myTurn) line = (inCheck(pos) ? '⚠️ Bạn đang bị chiếu! ' : '') + 'Tới lượt bạn (' + SIDE[me] + ')';
  else line = 'Chờ ' + esc(p.name) + (p.bot ? ' suy nghĩ…' : ' đi…') + (inCheck(pos) ? ' (đang bị chiếu)' : '');
  if (cv.note) line += '<br><small>' + esc(cv.note) + '</small>';
  let btns = '';
  if (me) {
    if (cv.draw && cv.draw !== me) {
      btns = `<div class="cvbtns"><button class="btn" data-act="cvdrawyes">🤝 Đồng ý hòa</button><button class="ghostbtn" data-act="cvdrawno">Từ chối</button></div>`;
    } else {
      const sure = Date.now() - (G.cvResignAt || 0) < 4000;
      btns = `<div class="cvbtns"><button class="ghostbtn" data-act="cvdraw"${cv.draw === me ? ' disabled' : ''}>${cv.draw === me ? 'Đã xin hòa…' : '🤝 Xin hòa'}</button><button class="ghostbtn${sure ? ' warn' : ''}" data-act="cvresign">${sure ? 'Chắc chắn đầu hàng?' : '🏳 Đầu hàng'}</button></div>`;
    }
  }
  bar.innerHTML = hint(line) + btns;
}
export function renderLobbyCV(st, host) {
  const off = st.players.some((p) => !p.online && !p.bot), n = st.players.length, pref = st.cvPref || 'w';
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cờ vua (chạm để xem)</summary><ol>
      <li>Hai bên (Trắng và Đen) thay nhau đi một nước. Trắng đi trước. Ai chiếu hết vua đối phương trước thì thắng.</li>
      <li>Có đủ luật chuẩn: nhập thành, bắt tốt qua đường, phong cấp (tốt đi tới hàng cuối thì chọn hậu, xe, tượng hoặc mã).</li>
      <li>Hòa khi: bí nước, không còn đủ quân để chiếu hết, 50 nước không ăn quân cũng không đi tốt, hoặc lặp lại thế cờ 3 lần. Hai bên cũng có thể xin hòa.</li>
      <li>Chạm quân để xem các ô có thể đi (chấm tròn là ô trống, vòng tròn là ăn quân), rồi chạm ô muốn đến.</li>
    </ol></details>
    ${host ? `<div class="card"><h3>Chủ phòng cầm quân</h3>
      <div class="segs"><button class="seg${pref === 'w' ? ' on' : ''}" data-act="cvpref" data-v="w">Trắng</button><button class="seg${pref === 'b' ? ' on' : ''}" data-act="cvpref" data-v="b">Đen</button><button class="seg${pref === 'r' ? ' on' : ''}" data-act="cvpref" data-v="r">Ngẫu nhiên</button></div>
      <p class="hint" style="margin-bottom:0">${pref === 'r' ? 'Mỗi ván bốc thăm lại màu quân.' : 'Ván đầu theo lựa chọn này, các ván sau tự đổi màu quân.'}</p></div>` : ''}
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${off ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${off ? 'Có người đang mất kết nối. Chờ họ vào lại hoặc bấm ✕ để mời ra.' : (n < 2 ? 'Chưa có ai khác: máy sẽ ngồi chơi cùng bạn.' : 'Đủ 2 người rồi, bắt đầu thôi!')}</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
export function renderOverCV(el, host) {
  const st = G.st, cv = st.cv;
  if (!cv || !cv.over) { el.hidden = true; return; }
  const w = cv.winner, total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${p.bot ? '🤖 ' : ''}${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w ? '🏆' : '🤝'}</div><h2>${w ? esc(w.name) + ' THẮNG!' : 'HÒA'}</h2>
    <p class="hint">${esc(resultText(cv))}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}

function cvDo(msg) {
  if (G.role === 'host') {
    switch (msg.t) {
      case 'cvmove': hostCVMove(G.cid, msg.from, msg.to, msg.pr); break;
      case 'cvresign': hostCVResign(G.cid); break;
      case 'cvdraw': hostCVDraw(G.cid); break;
      case 'cvdrawyes': hostCVDrawReply(G.cid, true); break;
      case 'cvdrawno': hostCVDrawReply(G.cid, false); break;
      default: break;
    }
  } else if (G.hostConn && G.hostConn.open) { try { G.hostConn.send(msg); } catch (e) { toast('Đang mất kết nối, thử lại sau giây lát'); } }
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
const refresh = () => { renderCV(); renderActionBar(); };

registerGame({
  id: 'covua', title: 'CỜ VUA', name: 'Cờ vua', icon: '♞', cardTitle: 'Cờ vua', blurb: 'Luật chuẩn: nhập thành, bắt tốt qua đường, phong cấp · chơi với bạn hoặc với máy',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rCV',
  bots: true, botTurn: cvBotTurn, botAct: cvBotAct, botDelay: () => Math.max(0, (G.cvBusy || 0) - Date.now()),
  hostStart: hostStartCV, onResume: cvOnResume, resetLocal: cvResetLocal, onState: cvOnState,
  renderLobby: renderLobbyCV, renderGame: () => renderCV(), renderOver: renderOverCV, renderBar: (bar) => renderCVBar(bar),
  hostMessage: cvHostMessage,
  onTap(e) {
    const st = G.st, cv = st.cv;
    if (st.game !== 'covua' || !cv) return false;
    const el = e.target.closest('#cvBoard .cvsq');
    if (!el) return false;
    if (G.cvPromo) return true;
    const pos = parseFEN(cv.fen), me = colorOfCid(cv, G.cid);
    if (st.phase !== 'playing' || cv.over || !me || pos.turn !== me) return true;
    const sq = Number(el.dataset.sq), legal = legalMoves(pos);
    if (G.cvSel >= 0) {
      const ms = legal.filter((m) => m.f === G.cvSel && m.t === sq);
      if (ms.length) {
        if (ms.some((m) => m.pr)) { G.cvPromo = { from: G.cvSel, to: sq }; refresh(); return true; }
        const from = G.cvSel; G.cvSel = -1;
        cvDo({ t: 'cvmove', from, to: sq, pr: '' });
        refresh();
        return true;
      }
    }
    if (pos.b[sq] !== '.' && legal.some((m) => m.f === sq)) { G.cvSel = G.cvSel === sq ? -1 : sq; Snd.sfx('lift'); }
    else G.cvSel = -1;
    refresh();
    return true;
  },
  actions: {
    cvpromo(b) { const p = G.cvPromo; if (!p) return; G.cvPromo = null; G.cvSel = -1; cvDo({ t: 'cvmove', from: p.from, to: p.to, pr: b.dataset.v }); refresh(); },
    cvpromocancel() { G.cvPromo = null; G.cvSel = -1; refresh(); },
    cvdraw() { cvDo({ t: 'cvdraw' }); },
    cvdrawyes() { cvDo({ t: 'cvdrawyes' }); },
    cvdrawno() { cvDo({ t: 'cvdrawno' }); },
    cvresign() {
      if (Date.now() - (G.cvResignAt || 0) < 4000) { G.cvResignAt = 0; cvDo({ t: 'cvresign' }); return; }
      G.cvResignAt = Date.now(); renderActionBar();
      clearTimeout(G.cvResignTimer); G.cvResignTimer = setTimeout(() => { G.cvResignAt = 0; renderActionBar(); }, 4100);
    },
    cvpref(b) { if (G.role === 'host') { G.st.cvPref = b.dataset.v; broadcast(); } },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
