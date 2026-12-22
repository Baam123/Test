/* Trò Cờ lật / Othello (2 người): chủ phòng giữ luật. Đen đi trước, ván sau đổi người đi trước. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { N, applyMove, counts, legalMoves, newBoard, nextTurn } from './rules.js';

const MARK = ['Đen', 'Trắng'];
const end = () => { clearTimeout(G.otTimer); G.otTimer = setTimeout(finish, 1200); };

/* ---------- chủ phòng ---------- */
function hostStart() {
  const st = G.st, a = st.players.filter((p) => p.online).map((p) => p.cid);
  if (a.length !== 2) { toast('Cần đúng 2 người đang online'); return; }
  const first = a.includes(st.otFirst) ? a.find((c) => c !== st.otFirst) : a[Math.floor(Math.random() * 2)];
  clearTimeout(G.otTimer);
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.otFirst = first;
  st.ot = { seats: [first, a.find((c) => c !== first)], cells: newBoard(), turn: 0, moves: 0, last: null, flips: [], over: false, winner: null, note: '' };
  broadcast();
}
function hostMove(cid, i) {
  const st = G.st, ot = st.ot;
  if (st.phase !== 'playing' || !ot || ot.over) return;
  if (ot.seats[ot.turn] !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (!Number.isInteger(i) || i < 0 || i >= N * N) return;
  const flips = applyMove(ot.cells, i, ot.turn);
  if (!flips) { toastTo(cid, 'Ô này không kẹp được quân nào'); return; }
  ot.moves++; ot.last = i; ot.flips = flips; ot.note = '';
  const nx = nextTurn(ot.cells, ot.turn);
  if (nx.over) ot.over = true;
  else {
    if (nx.pass) ot.note = pname(ot.seats[1 - ot.turn]) + ' (' + MARK[1 - ot.turn] + ') không có nước đi, bị bỏ lượt';
    ot.turn = nx.turn;
  }
  broadcast();
  if (ot.over) end();
}
function finish() {
  const st = G.st, ot = st.ot;
  if (!ot || !ot.over || st.phase !== 'playing') return;
  const [k0, k1] = counts(ot.cells), seat = k0 === k1 ? -1 : k0 > k1 ? 0 : 1;
  const cid = seat < 0 ? null : ot.seats[seat];
  const p = cid && st.players.find((x) => x.cid === cid); if (p) p.wins++;
  ot.winner = { cid, name: cid ? pname(cid) : '', seat };
  st.phase = 'ended';
  broadcast();
}
const botTurn = (st) => {
  const ot = st.ot;
  if (st.phase !== 'playing' || !ot || ot.over) return null;
  return st.players.some((p) => p.cid === ot.seats[ot.turn] && p.bot) ? ot.seats[ot.turn] : null;
};
const botMove = (cid, level) => {
  const ot = G.st.ot, i = chooseMove(ot.cells, ot.turn, level);
  if (i !== null) hostMove(cid, i);
};

/* ---------- giao diện ---------- */
const mySeat = (ot) => (ot.seats[1] === G.cid ? 1 : 0);
const myTurn = () => { const st = G.st, ot = st.ot; return st.phase === 'playing' && ot && !ot.over && ot.seats[ot.turn] === G.cid; };
function render() {
  const st = G.st, ot = st.ot, box = $('#rOT');
  if (!ot) { box.innerHTML = ''; G.otBuilt = null; return; }
  if (G.otBuilt !== st.round || !$('#otBoard')) {
    box.innerHTML = `<div id="otTop"></div><div class="otb" id="otBoard">${ot.cells.map((_, i) => `<button class="otc" data-i="${i}" aria-label="Hàng ${Math.floor(i / N) + 1}, cột ${i % N + 1}"></button>`).join('')}</div><div id="otBot"></div>`;
    G.otBuilt = st.round;
  }
  const legal = new Set(myTurn() ? legalMoves(ot.cells, ot.turn) : []), flips = new Set(ot.flips || []);
  const fl = ' fl' + (ot.moves % 2);                                   // đổi tên class mỗi nước để hoạt ảnh lật chạy lại
  [...$('#otBoard').children].forEach((el, i) => {
    const v = ot.cells[i];
    el.className = 'otc' + (v === 0 ? ' b' : v === 1 ? ' w' : '') + (i === ot.last ? ' last' : '') + (flips.has(i) ? fl : '') + (legal.has(i) ? ' hint' : '');
  });
  const sc = counts(ot.cells);
  const strip = (seat) => {
    const cid = ot.seats[seat], p = st.players.find((x) => x.cid === cid) || { name: '?', online: false };
    return `<div class="oqs${st.phase === 'playing' && !ot.over && ot.turn === seat ? ' turn' : ''}${p.online ? '' : ' off'}"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${cid === G.cid ? ' (bạn)' : ''}</b><span class="sc"><i class="otdot ${seat ? 'w' : 'b'}"></i>${sc[seat]}</span></div>`;
  };
  const me = mySeat(ot);
  $('#otTop').innerHTML = strip(1 - me);
  $('#otBot').innerHTML = strip(me);
}
function renderBar(bar) {
  const st = G.st, ot = st.ot;
  if (!ot || ot.over) { bar.innerHTML = ''; return; }
  const hint = (t) => `<p class="hint center" style="margin:6px">${t}</p>`;
  const cid = ot.seats[ot.turn], p = st.players.find((x) => x.cid === cid), note = ot.note ? hint(esc(ot.note)) : '';
  if (cid === G.cid) bar.innerHTML = note + hint('Chạm vào ô có chấm để đặt quân (' + MARK[ot.turn] + ')');
  else bar.innerHTML = note + hint('Chờ ' + esc(pname(cid)) + ' đi…') + (G.role === 'host' && p && !p.online ? '<button class="btn big" data-act="otskip">ĐI HỘ (mất kết nối)</button>' : '');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cờ lật (chạm để xem)</summary><ol>
      <li>Hai bên đặt quân <b>đen</b> và <b>trắng</b> lên bàn ${N}×${N}. Đen đi trước, ván sau đổi người đi trước.</li>
      <li>Mỗi lượt đặt một quân vào ô trống sao cho <b>kẹp</b> được quân đối phương giữa quân mới đặt và một quân của mình (theo hàng ngang, dọc hoặc chéo). Các quân bị kẹp được <b>lật</b> sang màu của mình. Ô đi được sẽ hiện chấm.</li>
      <li>Không có ô nào kẹp được thì <b>bị bỏ lượt</b>. Khi cả hai bên đều hết nước đi (hoặc kín bàn) thì ván kết thúc, ai có <b>nhiều quân hơn</b> thì thắng, bằng nhau thì hòa.</li>
    </ol></details>
    ${host ? `${botCardHtml(st)}
      <button class="btn big" data-act="start" ${online !== 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
      <p class="hint center">${online !== 2 ? 'Cờ lật cần đúng 2 người (hoặc 1 người + 1 máy).' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
    : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
function renderOver(el, host) {
  const st = G.st, ot = st.ot, w = ot && ot.winner;
  if (!w) { el.hidden = true; return; }
  const [k0, k1] = counts(ot.cells);
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w.cid ? '🏆' : '🤝'}</div><h2>${w.cid ? esc(w.name) + ' THẮNG!' : 'HÒA!'}</h2>
    <p class="hint">Đen ${k0} · Trắng ${k1}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function onState(st) {
  const ot = st.ot, prev = G.otPrev, cur = ot ? { round: st.round, moves: ot.moves, phase: st.phase } : null;
  G.otPrev = cur;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round;
  if (fresh) Snd.sfx('setup');
  else if (cur.moves !== prev.moves) { Snd.sfx('piece'); if (ot.note) setTimeout(() => Snd.sfx('pass'), 250); }
  if (ot.seats[ot.turn] === G.cid && !ot.over && st.phase === 'playing' && (fresh || cur.moves !== prev.moves)) { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }
  if (prev && prev.phase === 'playing' && st.phase === 'ended' && ot.winner) {
    if (ot.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx(ot.winner.cid ? 'other' : 'pass');
  }
}

registerGame({
  id: 'othello', title: 'CỜ LẬT', name: 'Cờ lật', icon: '⚫', cardTitle: 'Cờ lật (Othello)', blurb: '2 người · kẹp quân đối phương để lật màu, nhiều quân hơn thì thắng',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (đúng 2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rOT',
  bots: true, botTurn, botAct: (cid) => botMove(cid, G.st.botLevel || 'normal'),
  hostStart, onState, renderLobby, renderGame: render, renderOver, renderBar,
  onResume() { if (G.st.ot && G.st.ot.over && G.st.phase === 'playing') finish(); },
  resetLocal() { clearTimeout(G.otTimer); G.otPrev = null; G.otBuilt = null; },
  hostMessage(cid, m) { if (m.t !== 'otmove') return false; hostMove(cid, Number(m.i)); return true; },
  onTap(e) {
    const el = e.target.closest('#otBoard .otc');
    if (!el || G.st.game !== 'othello') return false;
    const i = +el.dataset.i, ot = G.st.ot;
    if (!myTurn() || ot.cells[i] !== -1) return true;
    if (!legalMoves(ot.cells, ot.turn).includes(i)) { toast('Ô này không kẹp được quân nào, chọn ô có chấm'); return true; }
    if (G.role === 'host') hostMove(G.cid, i);
    else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'otmove', i });
    else toast('Đang mất kết nối, thử lại sau giây lát');
    return true;
  },
  actions: {
    otskip() {
      const ot = G.st.ot, p = ot && G.st.players.find((x) => x.cid === ot.seats[ot.turn]);
      if (G.role === 'host' && p && !p.online) botMove(p.cid, 'easy');
    },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
