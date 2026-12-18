/* Trò Cờ caro (2 người): chủ phòng giữ luật */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { N, newBoard, winLine } from './rules.js';

const MARK = ['✕', '◯'];
const end = () => { clearTimeout(G.crTimer); G.crTimer = setTimeout(finish, 1200); };

/* ---------- chủ phòng ---------- */
function hostStart() {
  const st = G.st, a = st.players.filter((p) => p.online).map((p) => p.cid);
  if (a.length !== 2) { toast('Cần đúng 2 người đang online'); return; }
  const first = a.includes(st.crFirst) ? a.find((c) => c !== st.crFirst) : a[Math.floor(Math.random() * 2)];
  clearTimeout(G.crTimer);
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.crFirst = first;
  st.cr = { seats: [first, a.find((c) => c !== first)], cells: newBoard(), turn: 0, moves: 0, last: null, line: null, over: false, winner: null, block2: st.crBlock !== false };
  broadcast();
}
function hostMove(cid, i) {
  const st = G.st, cr = st.cr;
  if (st.phase !== 'playing' || !cr || cr.over) return;
  if (cr.seats[cr.turn] !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (cr.cells[i] !== -1) { toastTo(cid, 'Ô này không đánh được'); return; }
  cr.cells[i] = cr.turn; cr.moves++; cr.last = i;
  cr.line = winLine(cr.cells, i, cr.block2);
  if (cr.line || cr.moves === N * N) cr.over = true; else cr.turn = 1 - cr.turn;
  broadcast();
  if (cr.over) end();
}
function finish() {
  const st = G.st, cr = st.cr;
  if (!cr || !cr.over || st.phase !== 'playing') return;
  const cid = cr.line ? cr.seats[cr.turn] : null;
  const p = st.players.find((x) => x.cid === cid); if (p) p.wins++;
  cr.winner = { cid, name: cid ? pname(cid) : '' };
  st.phase = 'ended';
  broadcast();
}
const botTurn = (st) => {
  const cr = st.cr;
  if (st.phase !== 'playing' || !cr || cr.over) return null;
  return st.players.some((p) => p.cid === cr.seats[cr.turn] && p.bot) ? cr.seats[cr.turn] : null;
};
const botMove = (cid, level) => { const cr = G.st.cr; hostMove(cid, chooseMove(cr.cells, cr.turn, level, cr.block2)); };

/* ---------- giao diện ---------- */
const myTurn = () => { const st = G.st, cr = st.cr; return st.phase === 'playing' && cr && !cr.over && cr.seats[cr.turn] === G.cid; };
function render() {
  const st = G.st, cr = st.cr, box = $('#rCaro');
  if (!cr) { box.innerHTML = ''; G.crBuilt = null; return; }
  if (G.crBuilt !== st.round || !$('#crBoard')) {
    box.innerHTML = `<div id="crTop"></div><div class="crb" id="crBoard">${cr.cells.map((_, i) => `<button class="crc" data-i="${i}" aria-label="Hàng ${Math.floor(i / N) + 1}, cột ${i % N + 1}"></button>`).join('')}</div><div id="crBot"></div>`;
    G.crBuilt = st.round;
  }
  if (!myTurn()) G.crSel = null;
  [...$('#crBoard').children].forEach((el, i) => {
    const v = cr.cells[i], sel = i === G.crSel;
    el.className = 'crc' + (v === 0 ? ' x' : v === 1 ? ' o' : sel ? (cr.turn ? ' o sel' : ' x sel') : '') + (i === cr.last ? ' last' : '') + (cr.line && cr.line.includes(i) ? ' win' : '');
  });
  const strip = (seat) => {
    const cid = cr.seats[seat], p = st.players.find((x) => x.cid === cid) || { name: '?', online: false };
    return `<div class="oqs${st.phase === 'playing' && !cr.over && cr.turn === seat ? ' turn' : ''}${p.online ? '' : ' off'}"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${cid === G.cid ? ' (bạn)' : ''}</b><span class="sc">${MARK[seat]}</span></div>`;
  };
  const me = cr.seats[1] === G.cid ? 1 : 0;
  $('#crTop').innerHTML = strip(1 - me);
  $('#crBot').innerHTML = strip(me);
}
function renderBar(bar) {
  const st = G.st, cr = st.cr;
  if (!cr || cr.over) { bar.innerHTML = ''; return; }
  const cid = cr.seats[cr.turn], p = st.players.find((x) => x.cid === cid);
  if (cid === G.cid) bar.innerHTML = `<p class="hint center" style="margin:6px">${G.crSel == null ? 'Chạm một ô trống để chọn' : 'Chạm lại ô đó để đánh'}</p>`;
  else bar.innerHTML = `<p class="hint center" style="margin:6px">Chờ ${esc(pname(cid))} đi…</p>` + (G.role === 'host' && p && !p.online ? `<button class="btn big" data-act="crskip">ĐI HỘ (mất kết nối)</button>` : '');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length, block = st.crBlock !== false;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cờ caro (chạm để xem)</summary><ol>
      <li>Hai bên lần lượt đánh ✕ và ◯ lên bàn ${N}×${N}. ✕ đi trước, ván sau đổi người đi trước.</li>
      <li>Ai có <b>5 quân liền nhau</b> trở lên (ngang, dọc hoặc chéo) thì thắng. Kín bàn thì hòa.</li>
      <li>Khi bật <b>chặn 2 đầu</b>: hàng bị quân địch chặn cả hai đầu không được tính (mép bàn không tính là chặn).</li>
    </ol></details>
    ${host ? `<div class="card"><div class="row"><span>Luật chặn 2 đầu</span><div class="segs"><button class="seg${block ? ' on' : ''}" data-act="crblock" data-v="1">Bật</button><button class="seg${block ? '' : ' on'}" data-act="crblock" data-v="0">Tắt</button></div></div></div>${botCardHtml(st)}
      <button class="btn big" data-act="start" ${online !== 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
      <p class="hint center">${online !== 2 ? 'Cờ caro cần đúng 2 người (hoặc 1 người + 1 máy).' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
    : `<p class="hint center">Luật chặn 2 đầu: ${block ? 'bật' : 'tắt'}. Chờ chủ phòng bắt đầu…</p>`}`;
}
function renderOver(el, host) {
  const st = G.st, w = st.cr && st.cr.winner;
  if (!w) { el.hidden = true; return; }
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w.cid ? '🏆' : '🤝'}</div><h2>${w.cid ? esc(w.name) + ' THẮNG!' : 'HÒA!'}</h2>
    <p class="hint">${w.cid ? '5 quân thẳng hàng' : 'Kín bàn'}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function onState(st) {
  const cr = st.cr, prev = G.crPrev, cur = cr ? { round: st.round, moves: cr.moves, phase: st.phase } : null;
  G.crPrev = cur;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round;
  if (fresh) { Snd.sfx('setup'); G.crSel = null; }
  else if (cur.moves !== prev.moves) Snd.sfx('piece');
  if (cr.seats[cr.turn] === G.cid && !cr.over && st.phase === 'playing' && (fresh || cur.moves !== prev.moves)) { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }
  if (prev && prev.phase === 'playing' && st.phase === 'ended' && cr.winner) {
    if (cr.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx(cr.winner.cid ? 'other' : 'pass');
  }
}

registerGame({
  id: 'caro', title: 'CỜ CARO', name: 'Cờ caro', icon: '✕', cardTitle: 'Cờ caro', blurb: '2 người · 5 quân thẳng hàng là thắng',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (đúng 2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rCaro',
  bots: true, botTurn, botAct: (cid) => botMove(cid, G.st.botLevel || 'normal'),
  hostStart, onState, renderLobby, renderGame: render, renderOver, renderBar,
  onResume() { if (G.st.cr && G.st.cr.over && G.st.phase === 'playing') finish(); },
  resetLocal() { clearTimeout(G.crTimer); G.crSel = null; G.crPrev = null; G.crBuilt = null; },
  hostMessage(cid, m) { if (m.t !== 'crmove') return false; hostMove(cid, Number(m.i)); return true; },
  onTap(e) {
    const el = e.target.closest('#crBoard .crc');
    if (!el || G.st.game !== 'caro') return false;
    const i = +el.dataset.i;
    if (!myTurn() || G.st.cr.cells[i] !== -1) return true;
    if (G.crSel !== i) { G.crSel = i; Snd.sfx('lift'); }
    else {
      G.crSel = null;
      if (G.role === 'host') hostMove(G.cid, i);
      else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'crmove', i });
      else toast('Đang mất kết nối, thử lại sau giây lát');
    }
    render(); renderActionBar();
    return true;
  },
  actions: {
    crblock(b) { if (G.role === 'host') { G.st.crBlock = b.dataset.v === '1'; broadcast(); } },
    crskip() {
      const cr = G.st.cr, p = cr && G.st.players.find((x) => x.cid === cr.seats[cr.turn]);
      if (G.role === 'host' && p && !p.online) botMove(p.cid, 'easy');
    },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
