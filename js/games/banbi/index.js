/* Bắn bi (2–4 người): bắn bi cái từ vạch, bi nào văng khỏi vòng là của bạn. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname } from '../../core/host.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { CX, CY, H, LINE, MAXV, R, RING, W, botShot, newBalls, simulate } from './rules.js';

const COLORS = ['#e8505b', '#2b9fd9', '#4fbf5a', '#ffc933', '#a66cf0'];
const current = () => G.st.bb && G.st.bb.order[G.st.bb.turn];
const myTurn = () => G.st.phase === 'playing' && !G.st.bb.over && current() === G.cid && !G.bbAnim;

/* ---------- chủ phòng ---------- */
function hostStart() {
  const st = G.st, order = st.players.filter((p) => p.online).map((p) => p.cid).slice(0, 4);
  if (order.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  clearTimeout(G.bbTimer); G.bbBusy = 0;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.bb = { order, turn: (st.round - 1) % order.length, balls: newBalls(), score: Object.fromEntries(order.map((c) => [c, 0])), seq: 0, shot: null, over: false, winners: [] };
  broadcast();
}
function finish() {
  const st = G.st, bb = st.bb;
  if (st.phase !== 'playing' || !bb || !bb.over) return;
  const top = Math.max(...Object.values(bb.score));
  bb.winners = bb.order.filter((c) => bb.score[c] === top);
  bb.winners.forEach((c) => { const p = st.players.find((x) => x.cid === c); if (p) p.wins++; });
  st.phase = 'ended'; broadcast();
}
function hostShoot(cid, m) {
  const st = G.st, bb = st.bb;
  if (st.phase !== 'playing' || !bb || bb.over || current() !== cid || Date.now() < G.bbBusy) return;
  let { x, vx, vy } = m;
  if (![x, vx, vy].every(Number.isFinite)) return;
  x = Math.min(W - 30, Math.max(30, x));
  const k = Math.min(1, MAXV / (Math.sqrt(vx * vx + vy * vy) || 1)); vx *= k; vy *= k;
  const res = simulate(bb.balls, x, vx, vy);
  bb.shot = { x, vx, vy, before: bb.balls, by: cid, n: res.out.length };
  bb.balls = res.balls; bb.seq++; bb.score[cid] += res.out.length;
  if (!res.out.length) bb.turn = (bb.turn + 1) % bb.order.length;
  G.bbBusy = Date.now() + res.frames.length * 16.7;
  if (bb.balls.every((b) => !b)) { bb.over = true; G.bbTimer = setTimeout(finish, res.frames.length * 16.7 + 600); }
  broadcast();
}
const autoShoot = (cid) => hostShoot(cid, botShot(G.st.bb.balls, G.st.botLevel));

/* ---------- giao diện ---------- */
const marble = (p, c) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="${R}" fill="${c}" stroke="#3a1f0f" stroke-width="1.5"/><circle cx="${p[0] - 3}" cy="${p[1] - 3}" r="2.5" fill="#fff" opacity=".7"/>` : '');
function draw(balls, shooter) {
  const g = $('#bbBalls');
  if (g) g.innerHTML = balls.map((b, i) => marble(b, COLORS[i % 5])).join('') + marble(shooter, '#fff4dc');
}
const rest = () => draw(G.st.bb.balls, G.st.phase === 'playing' && !G.st.bb.over ? [G.bbX || CX, LINE] : null);
function animate(frames) {
  cancelAnimationFrame(G.bbRaf); G.bbAnim = true;
  const t0 = performance.now();
  const step = (t) => {
    const f = frames[Math.max(0, Math.floor((t - t0) / 16.7))];
    if (f) { draw(f.slice(0, -1), f[f.length - 1]); G.bbRaf = requestAnimationFrame(step); }
    else { G.bbAnim = false; rest(); }
  };
  step(t0);
}
function send(shot) {
  if (G.role === 'host') hostShoot(G.cid, shot);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'bbshot', ...shot });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function build(box) {
  box.innerHTML = `<p class="hint center" id="bbScore"></p>
    <svg id="bbField" viewBox="0 0 ${W} ${H}" style="display:block;width:100%;max-width:360px;margin:auto;touch-action:none;background:#b9804a;border-radius:16px">
    <circle cx="${CX}" cy="${CY}" r="${RING}" fill="#0000001a" stroke="#fff4dc" stroke-width="3"/><path d="M15 ${LINE}H${W - 15}" stroke="#fff4dc" stroke-width="2" stroke-dasharray="7 7"/>
    <g id="bbBalls"></g><path id="bbAim" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/></svg>`;
  const svg = $('#bbField');
  let drag = false;
  const at = (e) => { const r = svg.getBoundingClientRect(), s = W / r.width; return [(e.clientX - r.left) * s, (e.clientY - r.top) * s]; };
  const power = (e) => { const [x, y] = at(e); let vx = ((G.bbX || CX) - x) * 0.1, vy = (LINE - y) * 0.1; const k = Math.min(1, MAXV / (Math.sqrt(vx * vx + vy * vy) || 1)); return [vx * k, vy * k]; };
  svg.onpointerdown = (e) => {
    if (!myTurn()) return;
    const [x, y] = at(e);
    if (Math.hypot(x - (G.bbX || CX), y - LINE) < 40) { drag = true; svg.setPointerCapture(e.pointerId); }
    else if (Math.abs(y - LINE) < 40) { G.bbX = Math.min(W - 30, Math.max(30, x)); rest(); }
  };
  svg.onpointermove = (e) => {
    if (!drag) return;
    const [vx, vy] = power(e);
    $('#bbAim').setAttribute('d', `M${G.bbX || CX} ${LINE}l${vx * 14} ${vy * 14}`);
  };
  svg.onpointerup = svg.onpointercancel = (e) => {
    if (!drag) return;
    drag = false; $('#bbAim').setAttribute('d', '');
    const [vx, vy] = power(e);
    if (e.type === 'pointerup' && myTurn() && Math.hypot(vx, vy) > 1) send({ x: G.bbX || CX, vx, vy });
  };
}
function renderGame(st) {
  const bb = st.bb, box = $('#rBB');
  if (!bb) return;
  if (!$('#bbField')) { build(box); G.bbSeen = null; }
  $('#bbScore').innerHTML = bb.order.map((c) => `${st.phase === 'playing' && c === current() ? '👉 ' : ''}${esc(pname(c))}: <b>${bb.score[c]}</b>`).join(' &nbsp; ');
  const key = st.round + ':' + bb.seq, prev = G.bbSeen;
  G.bbSeen = key;
  if (prev && prev !== key && bb.shot) animate(simulate(bb.shot.before, bb.shot.x, bb.shot.vx, bb.shot.vy).frames);
  else if (!G.bbAnim) rest();
}
function renderBar(bar) {
  const cur = current(), off = G.role === 'host' && G.st.players.some((p) => p.cid === cur && !p.online && !p.bot);
  bar.innerHTML = `<p class="hint center" style="margin:6px">${G.st.bb.over ? 'Hết bi!' : cur === G.cid ? 'Kéo bi trắng ra sau rồi thả · chạm vạch để đổi chỗ đứng' : 'Tới lượt ' + esc(pname(cur)) + '…'}</p>` + (off ? '<button class="btn big" data-act="bbskip">BẮN HỘ (mất kết nối)</button>' : '');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `<details class="card how"><summary>Luật Bắn bi (chạm để xem)</summary><ol>
      <li>9 viên bi nằm trong vòng. Lần lượt bắn bi trắng từ vạch.</li>
      <li>Bi nào dừng ngoài vòng thì bạn ăn, và được bắn tiếp.</li>
      <li>Hết bi trong vòng, ai ăn nhiều nhất thắng.</li></ol></details>
    ${host ? botCardHtml(st) + `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>BẮT ĐẦU</button>` : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
function renderOver(el, host) {
  const bb = G.st.bb;
  if (!bb) { el.hidden = true; return; }
  el.innerHTML = `<div class="modal"><h2>${esc(bb.winners.map(pname).join(', '))} thắng!</h2><div class="scores">${bb.order.map((c) => `<div class="srow"><span>${esc(pname(c))}</span><b>${bb.score[c]} bi</b></div>`).join('')}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại sân</button></div>`;
}
function onState(st) {
  const bb = st.bb, prev = G.bbPrev;
  const cur = G.bbPrev = bb ? { round: st.round, phase: st.phase, seq: bb.seq } : null;
  if (!cur || !prev) return;
  if (cur.seq > prev.seq) Snd.sfx('click');
  if (st.phase === 'ended' && prev.phase === 'playing') {
    const won = bb.winners.includes(G.cid);
    Snd.sfx(won ? 'win' : 'other');
    if (won) { vibrate([80, 60, 80]); confetti(); }
  }
}

registerGame({
  id: 'banbi', title: 'BẮN BI', name: 'Bắn bi', icon: '🔮', cardTitle: 'Bắn bi', blurb: '2–4 người · bắn bi khỏi vòng để ăn',
  createHint: 'Bạn làm chủ phòng. Gửi mã phòng cho người chơi cùng (2–4 người).',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rBB', soloBots: 1,
  bots: true,
  botTurn: (st) => (st.bb && !st.bb.over && st.players.some((p) => p.cid === st.bb.order[st.bb.turn] && p.bot) ? st.bb.order[st.bb.turn] : null),
  botAct: autoShoot, botDelay: () => Math.max(0, (G.bbBusy || 0) - Date.now()),
  hostStart, renderLobby, renderGame, renderOver, renderBar, onState,
  onResume: finish,
  resetLocal() { cancelAnimationFrame(G.bbRaf); clearTimeout(G.bbTimer); G.bbAnim = false; G.bbBusy = 0; G.bbSeen = G.bbPrev = G.bbX = null; $('#rBB').innerHTML = ''; },
  hostMessage(cid, m) { if (m.t !== 'bbshot') return false; hostShoot(cid, m); return true; },
  actions: {
    bbskip() { if (G.role === 'host') autoShoot(current()); },
    botadd: hostAddBot, botdel: hostRemoveBot, botlvl: (b) => hostSetBotLevel(b.dataset.v),
  },
});
