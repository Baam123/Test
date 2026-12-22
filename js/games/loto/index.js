/* Trò Lô tô: phía chủ phòng, giao diện, thao tác */
import { Snd } from '../../core/audio.js';
import { fxDiff } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, sendTo } from '../../core/host.js';
import { onState, renderLobby, renderOver } from '../../core/room.js';
import { saveMy } from '../../core/session.js';
import { Say } from '../../core/speech.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { MAX_PLAYERS, doneAt, findClaim, genTickets } from './rules.js';
import { registerGame } from '../registry.js';

export function hostDraw() {
  const st = G.st;
  if (st.phase !== 'playing') return;
  if (!G.deck.length) {
    st.phase = 'ended'; st.winner = null; st.auto = false; clearTimeout(G.autoTimer);
    broadcast(); return;
  }
  const n = G.deck.pop();
  st.called.push(n); st.last = n;
  broadcast();
}
export function scheduleAuto() {
  clearTimeout(G.autoTimer);
  G.autoTimer = setTimeout(() => {
    if (G.role !== 'host' || !G.st.auto || G.st.phase !== 'playing') return;
    hostDraw();
    if (G.st.auto && G.st.phase === 'playing') scheduleAuto();
  }, G.st.interval * 1000);
}
export function setAuto(on) {
  G.st.auto = on;
  clearTimeout(G.autoTimer);
  if (on && G.st.phase === 'playing') scheduleAuto();
  broadcast();
}
/* Chủ phòng tự kiểm tra: chỉ xét các tờ do chính chủ phòng đã chia cho người đó (st.lt[cid]),
   không tin hàng số do máy khách gửi lên. pref = { ti, r } là hàng người chơi định kinh (có thể bỏ trống). */
export function hostClaim(cid, pref) {
  const st = G.st;
  if (st.phase !== 'playing') return;
  const p = st.players.find((x) => x.cid === cid);
  if (!p) return;
  const tickets = st.lt && st.lt[cid];
  const f = findClaim(tickets, st.called, pref);
  if (!f) {
    sendTo(cid, { t: 'toast', msg: 'Kinh nhầm rồi! Hàng đó có số chưa được hô.' });
    return;
  }
  p.wins++;
  st.phase = 'ended';
  st.winner = { cid, name: p.name, row: f.row.slice().sort((a, b) => a - b), ticket: tickets[f.ti], r: f.r };
  st.auto = false; clearTimeout(G.autoTimer);
  broadcast();
}

/* ---- máy ----
   Máy có tờ như người (chủ phòng chia sẵn trong st.lt), tự dò theo số đã hô. Hàng nào đủ 5 số thì máy kinh sau một lúc
   (như người đang nhìn tờ), để người chơi còn kịp kinh trước. Nhiều máy cùng đủ hàng thì máy đủ sớm hơn kinh. */
export function lotoBotTurn(st) {
  if (st.phase !== 'playing' || !st.lt) return null;
  let who = null, at = Infinity;
  st.players.forEach((p) => {
    if (!p.bot) return;
    const i = doneAt(st.lt[p.cid], st.called);
    if (i >= 0 && i < at) { who = p.cid; at = i; }
  });
  return who;
}
export function lotoBotAct(cid) { hostClaim(cid, null); }
export const lotoBotDelay = (st) => (st.botLevel === 'easy' ? 3300 + Math.random() * 2500 : 1300 + Math.random() * 1800);

/* =====================================================================
   Khi trạng thái ván thay đổi
   ===================================================================== */
export function myNumbers() {
  const s = new Set();
  G.my.tickets.forEach((t) => t.forEach((r) => r.forEach((n) => { if (n !== null) s.add(n); })));
  return s;
}
export function renderStage() {
  const st = G.st, host = G.role === 'host';
  const recent = st.called.slice(-8, -1).reverse();
  const run = st.phase === 'playing' && st.auto && st.called.length < 90;       // tự hô: vòng đếm ngược tới lần hô kế
  const gone = Math.max(0, Math.min(st.interval, (performance.now() - (G.callAt || 0)) / 1000));
  const ring = run ? `<svg class="ring" viewBox="0 0 80 80" aria-hidden="true"><circle class="rt" cx="40" cy="40" r="38"/><circle class="rp" cx="40" cy="40" r="38" style="--iv:${st.interval}s;--rd:-${gone.toFixed(2)}s"/></svg>` : '';
  $('#rStage').innerHTML = `
    <div class="strip">
      <div class="ballwrap">${ring}<div class="ball" id="ball">${st.last == null ? '–' : st.last}</div></div>
      <div class="sinfo">
        <div class="count">Đã hô <b>${st.called.length}</b>/90<button class="link" data-act="board">Bảng số ›</button></div>
        <div class="recent">${recent.map((n) => `<span class="mini">${n}</span>`).join('')}</div>
      </div>
    </div>
    ${host && st.phase === 'playing'
      ? `<div class="hostctl"><button class="btn" data-act="draw">QUAY SỐ</button>
         <button class="ghostbtn${st.auto ? ' on' : ''}" data-act="auto">Tự hô: ${st.auto ? 'BẬT' : 'TẮT'}</button>
         <button class="ghostbtn${G.prefs.autoMark ? ' on' : ''}" data-act="automark">Tự dò: ${G.prefs.autoMark ? 'BẬT' : 'TẮT'}</button></div>`
      : ''}`;
  if (G.popNext) {
    G.popNext = false;
    const b = $('#ball'); b && b.classList.add('pop');
    const m = $('#rStage .recent .mini'); m && m.classList.add('new');
  }
}
export function renderTickets() {
  const mk = new Set(G.my.marked);
  let ready = false;
  const html = G.my.tickets.map((t, i) => {
    const waits = new Set(), done = new Set();
    t.forEach((row, r) => {
      const nums = row.map((n, c) => ({ n, c })).filter((x) => x.n !== null);
      const un = nums.filter((x) => !mk.has(x.n));
      if (un.length === 1) waits.add(r + ',' + un[0].c);
      if (nums.length === 5 && !un.length) { ready = true; nums.forEach((x) => done.add(r + ',' + x.c)); }
    });
    const cells = t.map((row, r) => row.map((n, c) => {
      if (n === null) return '<div class="cell empty"></div>';
      const k = r + ',' + c, on = mk.has(n);
      return `<div class="cell${on ? ' mk' : ''}${done.has(k) ? ' done' : ''}${waits.has(k) ? ' wait' : ''}" data-n="${n}"${on ? ` data-k="m${n}" data-fx="stamp"` : ''}>${n}</div>`;
    }).join('')).join('');
    return `<div class="ticket" data-k="t${i}" data-from="down"><div class="grid">${cells}</div></div>`;
  }).join('');
  const box = $('#rTickets');
  box.innerHTML = html;
  fxDiff(box, 'loto', G.code + ':' + G.st.round);
  G.kinhReady = ready;
  const kb = $('#rKinhBar .kinh'); if (kb) kb.classList.toggle('ready', ready);
}
export function renderBoard() {
  const cs = new Set(G.st.called);
  let h = '';
  for (let n = 1; n <= 90; n++) h += `<span class="bc${cs.has(n) ? ' on' : ''}${n === G.st.last ? ' cur' : ''}">${n}</span>`;
  $('#boardGrid').innerHTML = h;
}
/* =====================================================================
   Hành động của người chơi
   ===================================================================== */
export function tapCell(n, el) {
  if (G.st.phase !== 'playing') return;
  const mk = new Set(G.my.marked);
  if (mk.has(n)) { mk.delete(n); Snd.sfx('daubOff'); }
  else if (G.st.called.includes(n)) { mk.add(n); Snd.sfx('daub'); }
  else {
    toast('Số ' + n + ' chưa được hô'); vibrate(60); Snd.sfx('err');
    if (el) { el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 350); }
    return;
  }
  G.my.marked = [...mk]; saveMy(); renderTickets();
}
export function pressKinh() {
  if (G.st.phase !== 'playing') return;
  const mk = new Set(G.my.marked);
  let pick = null;
  outer: for (let ti = 0; ti < G.my.tickets.length; ti++) {
    const t = G.my.tickets[ti];
    for (let r = 0; r < t.length; r++) {
      const nums = t[r].filter((n) => n !== null);
      if (nums.length === 5 && nums.every((n) => mk.has(n))) { pick = { ti, r }; break outer; }
    }
  }
  if (!pick) { toast('Chưa có hàng nào đủ 5 số đã dò'); vibrate(60); Snd.sfx('err'); return; }
  if (G.role === 'host') hostClaim(G.cid, pick);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'kinh', ti: pick.ti, r: pick.r });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}

/* ---- phần Lô tô nối vào khuôn chung ---- */
export function lotoOnState(st) {
  if (st.phase !== 'lobby') {
    const mine = (st.lt && st.lt[G.cid]) || null;               // tờ do chủ phòng chia (chủ phòng tự kiểm tra khi kinh)
    if (G.my.round !== st.round || G.my.code !== G.code) {
      G.my = { round: st.round, code: G.code, tickets: mine || [], marked: [] };
      saveMy();
    } else if (mine && JSON.stringify(mine) !== JSON.stringify(G.my.tickets)) {
      G.my.tickets = mine;                                      // giữ nguyên các số đã dò
      saveMy();
    }
  }
  // Hiệu ứng khi có số mới
  const sameRound = G.seen.round === st.round;
  const isNew = sameRound && st.called.length > G.seen.n && st.phase !== 'lobby';
  const justEnded = sameRound && G.lastPhase === 'playing' && st.phase === 'ended' && st.winner;
  if (!sameRound && st.phase === 'playing' && !st.called.length) Snd.sfx('start');
  if (isNew && st.last != null) {
    G.popNext = true; vibrate(40); Snd.sfx('ballDraw');
    { const ball = st.last; setTimeout(() => Say.speak(ball), 700); }
  }
  if (justEnded) { vibrate([80, 60, 80]); confetti(); Snd.sfx(st.winner.cid === G.cid ? 'kinh' : 'other'); }
  if (!sameRound || isNew || G.autoPrev !== st.auto) G.callAt = performance.now();
  G.autoPrev = st.auto;
  G.seen = { round: st.round, n: st.called.length };
  G.lastPhase = st.phase;

  // Tự động dò
  if (G.role === 'host' && G.prefs.autoMark && st.phase === 'playing') {   // tự dò: chỉ chủ phòng (người đọc)
    const mine = myNumbers();
    const mk = new Set(G.my.marked);
    let changed = false;
    st.called.forEach((n) => { if (mine.has(n) && !mk.has(n)) { mk.add(n); changed = true; } });
    if (changed) { G.my.marked = [...mk]; saveMy(); }
  }
}
export function renderLobbyLoto(st, host) {
  const dis = host ? '' : 'disabled';
  const seg = [4, 6, 8, 10].map((s) => `<button class="seg${st.interval === s ? ' on' : ''}" data-act="iv" data-v="${s}" ${dis}>${s}s</button>`).join('');
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <div class="card">
      <h3>CÀI ĐẶT VÁN</h3>
      <div class="row"><span>Số tờ mỗi người</span>
        <div class="stepper"><button data-act="tk" data-v="-1" ${dis}>−</button><b>${st.tickets}</b><button data-act="tk" data-v="1" ${dis}>+</button></div></div>
      <div class="row"><span>Tự động hô mỗi</span><div class="segs">${seg}</div></div>
    </div>
    ${host ? botCardHtml(st) : ''}
    <details class="card how"><summary>Cách chơi (chạm để xem)</summary><ol>
        <li>Chủ phòng bấm <b>QUAY SỐ</b> (hoặc bật <b>TỰ HÔ</b>) để hô số.</li>
        <li>Số nào ra, chạm vào ô đó trên tờ của bạn để dò.</li>
        <li>Đủ 5 số đã dò trên một hàng thì bấm <b>KINH!</b>. Ai kinh đúng trước là thắng.</li>
        <li>Có thể thêm <b>máy</b> vào phòng: máy tự dò và tự kinh sau vài giây (mức Dễ thì chậm hơn). Chơi một mình với máy thì số được hô tự động.</li>
      </ol></details>
    ${host
      ? `<button class="btn big" data-act="start">BẮT ĐẦU VÁN</button>
         <p class="hint center">${online < 2 ? 'Đang chờ người chơi vào phòng… (vẫn bắt đầu được để chơi thử)' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu ván…</p>'}`;
}
export function renderGameLoto() { renderStage(); renderTickets(); renderBoard(); }
/* Cả tờ vừa kinh: số đã hô đỏ lên, hàng thắng viền vàng */
function winTicketHtml(w, called) {
  const cs = new Set(called);
  const cells = w.ticket.map((row, r) => { let k = 0; return row.map((n) =>
    n === null ? '<div class="cell empty"></div>'
      : `<div class="cell${cs.has(n) ? ' mk' : ''}${r === w.r ? ' win' : ''}"${r === w.r ? ` style="--i:${k++}"` : ''}>${n}</div>`).join(''); }).join('');
  return `<div class="ticket show"><div class="grid">${cells}</div></div>`;
}
export function renderOverLoto(el, host) {
  const st = G.st;
  const w = st.winner;
  const scores = [...st.players].sort((a, b) => b.wins - a.wins)
    .map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    ${w ? `<div class="big">🎉</div><h2>${esc(w.name)} KINH!</h2>
           ${w.ticket ? winTicketHtml(w, st.called) : `<div class="winrow">${w.row.map((n) => `<span class="mini gold">${n}</span>`).join('')}</div>`}`
        : '<div class="big">🎲</div><h2>Hết số rồi!</h2><p class="hint">Đã hô đủ 90 số mà chưa ai kinh.</p>'}
    <div class="scores${st.players.length > 8 ? ' many' : ''}">${scores}</div>
    ${host
      ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Chỉnh cài đặt</button>'
      : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại tờ của mình</button>
  </div>`;
}
export function hostStartLoto() {
  const st = G.st;
  st.round++; st.phase = 'playing'; st.called = []; st.last = null; st.winner = null; st.auto = false;
  st.lt = {};                                                   // chủ phòng chia tờ cho từng người (kể cả người đang offline)
  st.players.forEach((p) => { st.lt[p.cid] = genTickets(st.tickets); });
  G.deck = shuffle(Array.from({ length: 90 }, (_, i) => i + 1));
  clearTimeout(G.autoTimer); G.dismissed = 0;
  if (G.local) setAuto(true);                                   // một mình với máy thì không ai bấm QUAY SỐ hộ: tự hô (vẫn tắt được)
  else broadcast();
}
/* Người vào giữa ván: chia tờ cho họ (người cũ vào lại thì giữ nguyên tờ đã có) */
export function lotoOnJoined(cid) {
  const st = G.st;
  if (st.phase !== 'playing') return;
  st.lt = st.lt || {};
  if (!st.lt[cid]) { st.lt[cid] = genTickets(st.tickets); broadcast(); }
}
export function lotoResume() {
  const calledSet = new Set(G.st.called);
  G.deck = shuffle(Array.from({ length: 90 }, (_, i) => i + 1).filter((n) => !calledSet.has(n)));
  if (G.st.phase === 'playing') {                               // phòng lưu từ bản cũ chưa có tờ do chủ phòng chia
    G.st.lt = G.st.lt || {};
    G.st.players.forEach((p) => { if (!G.st.lt[p.cid]) G.st.lt[p.cid] = genTickets(G.st.tickets); });
  }
  if (G.st.auto && G.st.phase === 'playing') scheduleAuto();
}
export function lotoResetLocal() {
  G.deck = [];
  G.my = { round: 0, code: '', tickets: [], marked: [] }; saveMy();
  G.seen = { round: -1, n: 0 };
  G.kinhReady = false; G.callAt = 0; G.autoPrev = false;
}

registerGame({
  id: 'loto', title: 'LÔ TÔ', name: 'Lô tô', icon: '🎱', cardTitle: 'Lô tô', blurb: `2–${MAX_PLAYERS} người · hô số, dò số, KINH!`,
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn sẽ hô số. Gửi mã phòng cho người chơi cùng.',
  maxPlayers: MAX_PLAYERS, joinMidGame: true, kickMidGame: true, panel: '#rGame',
  bots: true, botTurn: lotoBotTurn, botAct: lotoBotAct, botDelay: lotoBotDelay,
  quietActs: ['kinh', 'draw'],
  hostStart: hostStartLoto, onResume: lotoResume, onPlayerJoined: lotoOnJoined, resetLocal: lotoResetLocal, onState: lotoOnState,
  renderLobby: renderLobbyLoto, renderGame: renderGameLoto, renderOver: renderOverLoto,
  renderBar(bar) { bar.innerHTML = `<button class="kinh${G.kinhReady ? ' ready' : ''}" data-act="kinh">KINH!</button>`; },
  hostMessage(cid, m) { if (m.t === 'kinh') { hostClaim(cid, { ti: m.ti, r: m.r }); return true; } return false; },
  onTap(e) {
    const cell = e.target.closest('.cell[data-n]');
    if (cell) { tapCell(+cell.dataset.n, cell); return true; }
    return false;
  },
  actions: {
    tk(b) { if (G.role === 'host') { G.st.tickets = Math.max(1, Math.min(3, G.st.tickets + (+b.dataset.v))); broadcast(); } },
    iv(b) { if (G.role === 'host') { G.st.interval = +b.dataset.v; broadcast(); } },
    draw() { if (G.role === 'host') hostDraw(); },
    auto() { if (G.role === 'host') setAuto(!G.st.auto); },
    automark() { if (G.role === 'host') { G.prefs.autoMark = !G.prefs.autoMark; LS.set('bc_prefs', G.prefs); onState(); } },
    board() { $('#rSheet').hidden = false; },
    closeboard() { $('#rSheet').hidden = true; },
    kinh() { pressKinh(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
