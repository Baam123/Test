/* Trò Cờ tướng (2 người): chủ phòng giữ luật */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { inCheck, legal, move, side, START } from './rules.js';

const HAN = { K: '帥', A: '仕', B: '相', N: '傌', R: '俥', C: '炮', P: '兵', k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' };
const NAME = { k: 'Tướng', a: 'Sĩ', b: 'Tượng', n: 'Mã', r: 'Xe', c: 'Pháo', p: 'Tốt' };
const QUIET = 120;                                   // 60 nước mỗi bên không ăn quân thì hòa
const WHY = { mate: 'Chiếu bí', stuck: 'Đối phương hết nước đi', repeat: 'Thế cờ lặp lại 3 lần', quiet: '60 nước không ai ăn quân', bare: 'Không còn quân tấn công', resign: 'Đối phương xin thua' };
const later = () => { clearTimeout(G.xqTimer); G.xqTimer = setTimeout(finish, 1200); };

/* ---------- chủ phòng ---------- */
function hostStart() {
  const st = G.st, a = st.players.filter((p) => p.online).map((p) => p.cid);
  if (a.length !== 2) { toast('Cần đúng 2 người đang online'); return; }
  const first = a.includes(st.xqFirst) ? a.find((c) => c !== st.xqFirst) : a[Math.floor(Math.random() * 2)];
  clearTimeout(G.xqTimer);
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.xqFirst = first;
  st.xq = { seats: [first, a.find((c) => c !== first)], b: START, turn: 0, moves: 0, quiet: 0, seen: { [START + 0]: 1 }, last: null, cap: false, check: false, over: false, win: null, why: '', winner: null };
  broadcast();
}
function hostMove(cid, f, t) {
  const st = G.st, xq = st.xq;
  if (st.phase !== 'playing' || !xq || xq.over) return;
  const s = xq.turn, o = 1 - s;
  if (xq.seats[s] !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (!legal(xq.b, s).some((m) => m[0] === f && m[1] === t)) { toastTo(cid, 'Nước đi không hợp lệ'); return; }
  xq.cap = xq.b[t] !== '.';
  xq.b = move(xq.b, f, t); xq.moves++; xq.last = [f, t];
  if (xq.cap) { xq.quiet = 0; xq.seen = {}; } else xq.quiet++;
  const key = xq.b + o;
  xq.seen[key] = (xq.seen[key] || 0) + 1;
  xq.check = inCheck(xq.b, o);
  let why = '';
  if (!legal(xq.b, o).length) why = xq.check ? 'mate' : 'stuck';
  else if (xq.seen[key] >= 3) why = 'repeat';
  else if (xq.quiet >= QUIET) why = 'quiet';
  else if (!/[rncp]/i.test(xq.b)) why = 'bare';
  if (why) { xq.over = true; xq.why = why; xq.win = why === 'mate' || why === 'stuck' ? cid : null; } else xq.turn = o;
  broadcast();
  if (why) later();
}
function resign(cid) {
  const st = G.st, xq = st.xq;
  if (st.phase !== 'playing' || !xq || xq.over || !xq.seats.includes(cid)) return;
  xq.over = true; xq.check = false; xq.why = 'resign'; xq.win = xq.seats.find((c) => c !== cid);
  broadcast(); later();
}
function finish() {
  const st = G.st, xq = st.xq;
  if (!xq || !xq.over || st.phase !== 'playing') return;
  const p = st.players.find((x) => x.cid === xq.win); if (p) p.wins++;
  xq.winner = { cid: xq.win, name: xq.win ? pname(xq.win) : '' };
  st.phase = 'ended';
  broadcast();
}
const botTurn = (st) => {
  const xq = st.xq;
  if (st.phase !== 'playing' || !xq || xq.over) return null;
  return st.players.some((p) => p.cid === xq.seats[xq.turn] && p.bot) ? xq.seats[xq.turn] : null;
};
function botMove(cid, level) {
  const xq = G.st.xq, m = chooseMove(xq.b, xq.turn, level, xq.seen);
  if (m) hostMove(cid, m[0], m[1]);
}

/* ---------- giao diện ---------- */
const playing = () => { const st = G.st, xq = st.xq; return st.phase === 'playing' && xq && !xq.over; };
const myTurn = () => playing() && G.st.xq.seats[G.st.xq.turn] === G.cid;
const flipped = () => G.st.xq.seats[1] === G.cid;              // bên đen thấy bàn xoay 180°
const real = (v) => (flipped() ? 89 - v : v);
function send(msg, local) {
  if (G.role === 'host') local();
  else if (G.hostConn && G.hostConn.open) G.hostConn.send(msg);
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function skeleton() {
  let d = '';
  for (let r = 0; r < 10; r++) d += `M.5 ${r + .5}H8.5`;
  for (let c = 0; c < 9; c++) d += c === 0 || c === 8 ? `M${c + .5} .5V9.5` : `M${c + .5} .5V4.5M${c + .5} 5.5V9.5`;
  d += 'M3.5 .5l2 2M5.5 .5l-2 2M3.5 7.5l2 2M5.5 7.5l-2 2';
  return `<div id="xqTop"></div><div class="xqb" id="xqBoard"><svg viewBox="0 0 9 10"><path d="${d}" vector-effect="non-scaling-stroke"/></svg><div class="xqg">${Array.from({ length: 90 }, (_, v) => `<button class="xqc" data-v="${v}"></button>`).join('')}</div></div><div id="xqBot"></div><div class="oqnote" id="xqNote"></div>`;
}
function render() {
  const st = G.st, xq = st.xq, box = $('#rXQ');
  if (!xq) { box.innerHTML = ''; G.xqBuilt = null; return; }
  if (G.xqBuilt !== st.round || !$('#xqBoard')) { box.innerHTML = skeleton(); G.xqBuilt = st.round; }
  if (!myTurn() || (G.xqSel != null && side(xq.b[G.xqSel]) !== xq.turn)) G.xqSel = null;
  const targets = new Set(G.xqSel == null ? [] : legal(xq.b, xq.turn).filter((m) => m[0] === G.xqSel).map((m) => m[1]));
  const checked = xq.over ? 1 - xq.turn : xq.turn;
  const king = xq.check ? xq.b.indexOf(checked ? 'k' : 'K') : -1;
  $('#xqBoard .xqg').querySelectorAll('.xqc').forEach((el, v) => {
    const i = real(v), x = xq.b[i];
    el.className = 'xqc' + (i === G.xqSel ? ' sel' : '') + (targets.has(i) ? ' dot' : '') + (xq.last && xq.last.includes(i) ? ' last' : '') + (i === king ? ' chk' : '');
    el.innerHTML = x === '.' ? '' : `<span class="${side(x) ? 'b' : ''}">${HAN[x]}</span>`;
    el.setAttribute('aria-label', x === '.' ? 'Ô trống' : NAME[x.toLowerCase()] + (side(x) ? ' đen' : ' đỏ'));
  });
  const strip = (seat) => {
    const cid = xq.seats[seat], p = st.players.find((y) => y.cid === cid) || { name: '?', online: false };
    return `<div class="oqs${playing() && xq.turn === seat ? ' turn' : ''}${p.online ? '' : ' off'}"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${cid === G.cid ? ' (bạn)' : ''}</b><span class="sc">${seat ? 'Đen' : 'Đỏ'}</span></div>`;
  };
  const me = flipped() ? 1 : 0;
  $('#xqTop').innerHTML = strip(1 - me);
  $('#xqBot').innerHTML = strip(me);
  $('#xqNote').textContent = xq.why === 'mate' ? 'Chiếu bí!' : xq.check && !xq.over ? 'Chiếu tướng!' : '';
}
function renderBar(bar) {
  const st = G.st, xq = st.xq;
  if (!xq || xq.over) { bar.innerHTML = ''; return; }
  const cid = xq.seats[xq.turn], p = st.players.find((x) => x.cid === cid);
  bar.innerHTML = `<p class="hint center" style="margin:6px">${cid === G.cid ? 'Chạm quân của bạn, rồi chạm điểm xanh để đi' : 'Chờ ' + esc(pname(cid)) + ' đi…'}</p>`
    + (G.role === 'host' && p && !p.online ? '<button class="btn big" data-act="xqskip">ĐI HỘ (mất kết nối)</button>' : '')
    + (xq.seats.includes(G.cid) ? '<button class="ghostbtn" data-act="xqresign">Xin thua</button>' : '');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cờ tướng (chạm để xem)</summary><ol>
      <li>Đỏ đi trước, ván sau đổi bên. Chiếu bí hoặc làm đối phương hết nước đi là thắng.</li>
      <li>${Object.keys(NAME).map((k) => `${HAN[k.toUpperCase()]}/${HAN[k]} ${NAME[k]}`).join(' · ')}</li>
      <li>Hai tướng không được nhìn thẳng mặt nhau. Hòa khi thế cờ lặp 3 lần, 60 nước không ăn quân, hoặc hết quân tấn công.</li>
    </ol></details>
    ${host ? `${botCardHtml(st)}<button class="btn big" data-act="start" ${online !== 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
      <p class="hint center">${online !== 2 ? 'Cờ tướng cần đúng 2 người (hoặc 1 người + 1 máy).' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
    : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
function renderOver(el, host) {
  const st = G.st, xq = st.xq, w = xq && xq.winner;
  if (!w) { el.hidden = true; return; }
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w.cid ? '🏆' : '🤝'}</div><h2>${w.cid ? esc(w.name) + ' THẮNG!' : 'HÒA!'}</h2>
    <p class="hint">${WHY[xq.why] || ''}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function onState(st) {
  const xq = st.xq, prev = G.xqPrev, cur = xq ? { round: st.round, moves: xq.moves, phase: st.phase } : null;
  G.xqPrev = cur;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round, moved = !fresh && cur.moves !== prev.moves;
  if (fresh) { Snd.sfx('setup'); G.xqSel = null; }
  else if (moved) Snd.sfx(xq.cap ? 'chop' : 'piece');
  if ((fresh || moved) && !xq.over && st.phase === 'playing' && xq.seats[xq.turn] === G.cid) { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }
  if (prev && prev.phase === 'playing' && st.phase === 'ended' && xq.winner) {
    if (xq.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx(xq.winner.cid ? 'other' : 'pass');
  }
}

registerGame({
  id: 'cotuong', title: 'CỜ TƯỚNG', name: 'Cờ tướng', icon: '帥', cardTitle: 'Cờ tướng', blurb: '2 người · chiếu bí tướng đối phương',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (đúng 2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rXQ',
  bots: true, botTurn, botAct: (cid) => botMove(cid, G.st.botLevel || 'normal'),
  hostStart, onState, renderLobby, renderGame: render, renderOver, renderBar,
  onResume() { if (G.st.xq && G.st.xq.over && G.st.phase === 'playing') finish(); },
  resetLocal() { clearTimeout(G.xqTimer); G.xqSel = null; G.xqPrev = null; G.xqBuilt = null; },
  hostMessage(cid, m) {
    if (m.t === 'xqmove') hostMove(cid, Number(m.f), Number(m.to));
    else if (m.t === 'xqresign') resign(cid);
    else return false;
    return true;
  },
  onTap(e) {
    const el = e.target.closest('#xqBoard .xqc');
    if (!el || G.st.game !== 'cotuong') return false;
    if (!myTurn()) return true;
    const xq = G.st.xq, i = real(+el.dataset.v);
    if (side(xq.b[i]) === xq.turn) { G.xqSel = G.xqSel === i ? null : i; Snd.sfx('lift'); }
    else if (el.classList.contains('dot')) {
      const f = G.xqSel; G.xqSel = null;
      send({ t: 'xqmove', f, to: i }, () => hostMove(G.cid, f, i));
    }
    render(); renderActionBar();
    return true;
  },
  actions: {
    xqresign() { if (confirm('Bạn chắc chắn xin thua ván này?')) send({ t: 'xqresign' }, () => resign(G.cid)); },
    xqskip() {
      const xq = G.st.xq, p = xq && G.st.players.find((x) => x.cid === xq.seats[xq.turn]);
      if (G.role === 'host' && p && !p.online) botMove(p.cid, 'easy');
    },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
