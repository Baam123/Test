/* Trò Ô ăn quan (2 người): phía chủ phòng, hoạt ảnh rải quân, giao diện */
import { Snd } from '../../core/audio.js';
import { fxDiff, fxFloat } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, sendTo, toastTo } from '../../core/host.js';
import { render, renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { MAX_MOVES, applyMove, clone, forceEnd, isLegal, newGame, sideCells, winnerSeat } from './rules.js';

const STEP_MAX = 240, ANIM_CAP = 6500, TAIL = 350;
const fmt = (v) => (v < 0 ? 'nợ ' + (-v) : String(v));

/* ---------- chủ phòng: giữ luật ---------- */
export function hostStartOQ() {
  const st = G.st;
  const ps = st.players.filter((p) => p.online);
  if (ps.length !== 2) { toast('Cần đủ 2 người đang online'); return; }
  const a = ps.map((p) => p.cid);
  const first = a.includes(st.oqFirst) ? a.find((c) => c !== st.oqFirst) : a[Math.floor(Math.random() * 2)];
  const seats = [first, a.find((c) => c !== first)];
  clearTimeout(G.omTimer); G.omBusy = 0;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.oqFirst = first;
  st.oq = { seats, g: newGame(), turn: 0, moves: 0, last: null, anim: null, over: false, capped: false, winner: null };
  broadcast();
}
export function hostOQMove(cid, cell, dir, force) {
  const st = G.st, oq = st.oq;
  if (st.phase !== 'playing' || !oq || oq.over) return;
  const seat = oq.seats.indexOf(cid);
  if (seat < 0 || oq.turn !== seat) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (!force && Date.now() < (G.omBusy || 0)) { toastTo(cid, 'Chờ rải xong đã'); return; }
  if (!Number.isInteger(cell) || !isLegal(oq.g, seat, cell, dir)) { toastTo(cid, 'Nước đi không hợp lệ'); return; }
  const start = clone(oq.g), g = clone(oq.g), rec = [];
  const r = applyMove(g, seat, cell, dir, rec);
  oq.moves++;
  let over = r.over;
  if (!over && oq.moves >= MAX_MOVES) { forceEnd(g, rec); over = true; oq.capped = true; }
  const n = rec.length, step = Math.max(90, Math.min(STEP_MAX, Math.floor(ANIM_CAP / Math.max(1, n))));
  oq.g = g; oq.turn = 1 - seat; oq.over = over;
  oq.last = { cid, gain: r.gained, quan: r.quan };
  oq.note = pname(cid) + (r.gained > 0 ? ' ăn ' + r.gained + ' điểm' + (r.quan ? ' · ĂN QUAN!' : '') : ' không ăn được gì');
  oq.anim = { id: Date.now() + ':' + oq.moves, start, frames: rec, step };
  G.omBusy = Date.now() + n * step + TAIL;
  clearTimeout(G.omTimer);
  broadcast();
  if (over) G.omTimer = setTimeout(oqFinish, n * step + TAIL);
}
export function oqFinish() {
  const st = G.st, oq = st.oq;
  if (!oq || st.phase !== 'playing' || !oq.over) return;
  const w = winnerSeat(oq.g), cid = w === null ? null : oq.seats[w];
  if (cid) { const p = st.players.find((x) => x.cid === cid); if (p) p.wins++; }
  st.phase = 'ended';
  oq.winner = { cid, name: cid ? pname(cid) : '', s: oq.g.s.slice() };
  broadcast();
}
export function hostOQSkip() {          // đi hộ người đang mất kết nối
  const st = G.st, oq = st.oq;
  if (!oq || st.phase !== 'playing' || oq.over) return;
  const cid = oq.seats[oq.turn], p = st.players.find((x) => x.cid === cid);
  if (!p || p.online) return;
  const m = chooseMove(oq.g, oq.turn, 'easy');
  if (m) hostOQMove(cid, m.cell, m.dir, true);
}
export function oqOnResume() { if (G.st.oq && G.st.oq.over && G.st.phase === 'playing') oqFinish(); }

/* ---------- máy ---------- */
export function oqBotTurn(st) {
  const oq = st.oq;
  if (st.phase !== 'playing' || !oq || oq.over) return null;
  const cid = oq.seats[oq.turn];
  return st.players.some((p) => p.cid === cid && p.bot) ? cid : null;
}
export function oqBotAct(cid) {
  const st = G.st, oq = st.oq;
  if (!oq || oq.seats[oq.turn] !== cid) return;
  let m = null;
  try { m = chooseMove(oq.g, oq.turn, st.botLevel || 'normal'); } catch (e) { m = null; }
  if (!m) { const l = []; for (const c of sideCells(oq.turn)) if (oq.g.b[c] > 0) l.push({ cell: c, dir: 1 }); m = l[0]; }
  if (m) hostOQMove(cid, m.cell, m.dir, true);
}

/* ---------- hoạt ảnh phía mọi máy ---------- */
export const oqAnimating = () => !!G.omView;
function stopAnim() { clearInterval(G.omAnimTimer); G.omAnimTimer = null; G.omView = null; }
function frameSound(f) {
  if (f.kind === 'sow') Snd.sfx('sow');
  else if (f.kind === 'pick') Snd.sfx('pickup');
  else if (f.kind === 'cap') Snd.sfx(f.x ? 'scoopq' : 'scoop');
  else if (f.kind === 'refill') Snd.sfx('pour');
}
function startAnim(anim) {
  stopAnim(); G.omSel = null;
  G.omView = Object.assign({ hl: null, kind: 'start', h: 0, x: 0 }, anim.start);
  let i = 0;
  G.omAnimTimer = setInterval(() => {
    if (!G.role || !G.st.oq) { stopAnim(); return; }
    if (i >= anim.frames.length) {
      stopAnim(); renderOQ(); renderActionBar();
      const oq = G.st.oq;
      if (G.st.phase === 'playing' && !oq.over && oq.seats[oq.turn] === G.cid) { Snd.sfx('turn'); vibrate(40); }
      return;
    }
    const f = anim.frames[i++]; G.omView = f; frameSound(f); renderOQ();
  }, anim.step);
}
export function oqOnState(st) {
  const oq = st.oq;
  if (!oq) { stopAnim(); G.omSel = null; if (G.omAnimId == null) G.omAnimId = 0; G.lastPhase = st.phase; return; }
  if (G.omAnimId == null) G.omAnimId = oq.anim ? oq.anim.id : 0;          // vào giữa chừng: không chiếu lại nước cũ
  else if (oq.anim && oq.anim.id !== G.omAnimId) { G.omAnimId = oq.anim.id; startAnim(oq.anim); }
  if (st.phase === 'playing' && G.omRound !== st.round) {
    G.omRound = st.round; G.omSel = null; stopAnim(); Snd.sfx('pour');
    if (oq.seats[oq.turn] === G.cid) setTimeout(() => Snd.sfx('turn'), 500);
  }
  if (G.lastPhase === 'playing' && st.phase === 'ended' && oq.winner) {
    stopAnim();
    if (oq.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx('other');
  }
  G.lastPhase = st.phase;
}

/* ---------- giao diện ---------- */
const mySeat = (oq) => Math.max(0, oq.seats.indexOf(G.cid));
function cellHtml(i, v, hl, view, myTurn) {
  const oq = G.st.oq, me = mySeat(oq), p = (i - 6 * me + 12) % 12;
  const n = v.b[i], quan = i === 0 || i === 6;
  const area = p === 0 ? '1/1/3/2' : p === 6 ? '1/7/3/8' : p <= 5 ? `2/${p + 1}` : `1/${13 - p}`;
  const mine = sideCells(me).includes(i);
  const canPick = mine && myTurn && n > 0;
  const cls = ['oqc', quan ? 'q' : '', mine ? 'mine' : '', canPick ? 'can' : '', G.omSel === i ? 'sel' : '', hl === i ? 'hl' : '', hl === i && view && view.kind === 'cap' ? 'cap' : '', !n && !v.q[i] ? 'empty' : ''].filter(Boolean).join(' ');
  const dots = '<i></i>'.repeat(Math.min(n, 14));
  return `<div class="${cls}" style="grid-area:${area}" data-i="${i}">${v.q[i] ? '<span class="king">👑</span>' : ''}<div class="dots">${dots}</div>${n || v.q[i] ? `<b data-k="c${i}-${n}" data-fx="drop">${n}${v.q[i] && n < 5 ? '<small> non</small>' : ''}</b>` : ''}</div>`;
}
export function renderOQ() {
  const st = G.st, oq = st.oq, box = $('#rOQ');
  if (!oq) { box.innerHTML = ''; return; }
  const view = G.omView, v = view || oq.g, me = mySeat(oq), opp = 1 - me;
  const playing = st.phase === 'playing', anim = !!view;
  const myTurn = playing && !anim && !oq.over && oq.seats[oq.turn] === G.cid;
  if (G.omSel != null && !(myTurn && v.b[G.omSel] > 0 && sideCells(me).includes(G.omSel))) G.omSel = null;
  const strip = (seat, you) => {
    const cid = oq.seats[seat], p = st.players.find((x) => x.cid === cid) || { name: '?', online: false };
    const turn = playing && !oq.over && oq.turn === seat;
    return `<div class="oqs${turn ? ' turn' : ''}${p.online ? '' : ' off'}"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${you ? ' (bạn)' : ''}</b><span class="sc" data-seat="${seat}">${fmt(v.s[seat])} điểm</span></div>`;
  };
  let cells = '';
  for (let i = 0; i < 12; i++) cells += cellHtml(i, v, view ? view.hl : null, view, myTurn);
  let note = oq.note || '';
  if (anim) note = view.h > 0 ? '✋ Đang cầm ' + view.h + ' dân…' : 'Đang rải…';
  else if (playing && !oq.moves) note = esc(pname(oq.seats[0])) + ' đi trước';
  const refill = !anim && playing && oq.last && v.s.some((x) => x < 0) ? '<p class="hint center" style="margin:4px 0">Điểm âm = đang nợ, cuối ván sẽ trừ.</p>' : '';
  box.innerHTML = `${strip(opp, false)}<div class="oqb" id="oqBoard">${cells}</div>${strip(me, true)}
    <div class="oqnote">${note}</div>${refill}`;
  const key = G.code + ':' + st.round;
  fxDiff(box, 'oq', key);
  /* điểm tăng (ăn quân): +N bay lên ở chỗ điểm của người ăn */
  if (G.omPrevKey === key && G.omPrevS) {
    [0, 1].forEach((seat) => {
      const d = v.s[seat] - G.omPrevS[seat];
      if (d > 0) fxFloat(box.querySelector('.sc[data-seat="' + seat + '"]'), '+' + d, 'win');
    });
  }
  G.omPrevKey = key; G.omPrevS = [v.s[0], v.s[1]];
}
export function renderOQBar(bar) {
  const st = G.st, oq = st.oq;
  if (!oq) return;
  if (oqAnimating()) { bar.innerHTML = '<p class="hint center" style="margin:6px">Đang rải quân…</p>'; return; }
  if (oq.seats[oq.turn] === G.cid) {
    if (G.omSel == null) bar.innerHTML = '<p class="hint center" style="margin:6px">Chạm vào một ô dân của bạn (hàng dưới), rồi chọn hướng rải</p>';
    else bar.innerHTML = '<div class="two"><button class="btn" data-act="oqgo" data-dir="-1">◀ RẢI TRÁI</button><button class="btn" data-act="oqgo" data-dir="1">RẢI PHẢI ▶</button></div>';
  } else {
    const cid = oq.seats[oq.turn], p = st.players.find((x) => x.cid === cid), off = p && !p.online;
    bar.innerHTML = `<p class="hint center" style="margin:6px">Chờ ${esc(pname(cid))} đi…</p>` +
      (G.role === 'host' && off ? `<button class="btn big" data-act="oqskip">ĐI HỘ ${esc(pname(cid))} (mất kết nối)</button>` : '');
  }
}
export function renderLobbyOQ(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Ô ăn quan (chạm để xem)</summary><ol>
        <li>Bàn 12 ô: 2 ô <b>quan</b> ở hai đầu (1 quan = 10 điểm) và 10 ô <b>dân</b>, mỗi ô 5 dân (1 dân = 1 điểm). Mỗi người làm chủ 5 ô dân ở hàng của mình.</li>
        <li>Tới lượt: chọn một ô dân của mình có quân, chọn <b>chiều rải</b>. Bốc hết quân ở ô đó, rải từng quân vào các ô kế tiếp.</li>
        <li>Rải xong, nhìn ô kế: nếu có dân thì <b>bốc lên rải tiếp</b>; nếu là ô quan còn quan thì <b>dừng lượt</b>; nếu là ô <b>trống</b> thì <b>ăn</b> ô liền sau nó (nếu có quân), rồi ăn tiếp nếu lại cách một ô trống.</li>
        <li><b>Quan non:</b> ô quan có chưa tới 5 dân thì chưa ăn được.</li>
        <li>Tới lượt mà 5 ô dân của mình hết sạch thì lấy 5 điểm đã ăn rải lại mỗi ô 1 dân (thiếu điểm thì ghi nợ, cuối ván trừ).</li>
        <li>Cả hai quan bị ăn là hết ván: dân còn trên bàn về phía ai người đó thu. Ai nhiều điểm hơn thắng.</li>
      </ol></details>
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${online !== 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${online !== 2 ? 'Ô ăn quan cần đúng 2 người (hoặc 1 người + 1 máy).' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
export function renderOverOQ(el, host) {
  const st = G.st, oq = st.oq, w = oq && oq.winner;
  if (!w) { el.hidden = true; return; }
  const rows = oq.seats.map((c, i) => `<div class="srow"><span>${esc(pname(c))}</span><b>${fmt(w.s[i])} điểm</b></div>`).join('');
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w.cid ? '🏆' : '🤝'}</div><h2>${w.cid ? esc(w.name) + ' THẮNG!' : 'HÒA!'}</h2>
    ${oq.capped ? '<p class="hint">Ván đi quá lâu nên được chốt: mỗi người thu dân phía mình, quan còn lại không tính.</p>' : ''}
    <div class="scores">${rows}</div><div class="scores">${total}</div>
    ${host
      ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>'
      : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function oqSelect(i) {
  const st = G.st, oq = st.oq;
  if (st.game !== 'oanquan' || !oq || st.phase !== 'playing' || oqAnimating() || oq.over || oq.seats[oq.turn] !== G.cid) return;
  if (!sideCells(mySeat(oq)).includes(i) || oq.g.b[i] <= 0) return;
  G.omSel = G.omSel === i ? null : i;
  Snd.sfx('select'); renderOQ(); renderActionBar();
}
function oqGo(dir) {
  const st = G.st, oq = st.oq;
  if (!oq || G.omSel == null || oqAnimating() || (dir !== 1 && dir !== -1)) return;
  const cell = G.omSel; G.omSel = null;
  if (G.role === 'host') hostOQMove(G.cid, cell, dir);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'oqmove', cell, dir });
  else toast('Đang mất kết nối, thử lại sau giây lát');
  renderOQ(); renderActionBar();
}
export function oqHostMessage(cid, m) {
  if (m.t === 'oqmove') { hostOQMove(cid, m.cell, m.dir); return true; }
  return false;
}
export function oqResetLocal() { stopAnim(); clearTimeout(G.omTimer); G.omSel = null; G.omAnimId = null; G.omRound = null; G.omBusy = 0; }

registerGame({
  id: 'oanquan', title: 'Ô ĂN QUAN', name: 'Ô ăn quan', icon: '🌰', cardTitle: 'Ô ăn quan', blurb: '2 người · rải quân, ăn quan, ăn dân',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (đúng 2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rOQ',
  bots: true, botTurn: oqBotTurn, botAct: oqBotAct, botDelay: () => Math.max(0, (G.omBusy || 0) - Date.now()),
  quietActs: ['oqgo'],
  hostStart: hostStartOQ, onResume: oqOnResume, resetLocal: oqResetLocal, onState: oqOnState,
  renderLobby: renderLobbyOQ, renderGame: () => renderOQ(), renderOver: renderOverOQ, renderBar: (bar) => renderOQBar(bar),
  hostMessage: oqHostMessage,
  onTap(e) {
    const c = e.target.closest('#oqBoard .oqc[data-i]');
    if (c) { oqSelect(+c.dataset.i); return true; }
    return false;
  },
  actions: {
    oqgo(b) { oqGo(+b.dataset.dir); },
    oqskip() { if (G.role === 'host') hostOQSkip(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
