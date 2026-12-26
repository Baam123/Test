/* Trò Cờ thú (2 người, hoặc 1 người với máy): chủ phòng giữ luật */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { animOn } from '../../core/fx.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { CELLS, DEN, isWater, legal, move, RANK, side, START, TRAPS, winBy } from './rules.js';

const FACE = { e: '🐘', l: '🦁', t: '🐯', p: '🐆', w: '🐺', d: '🐶', c: '🐱', r: '🐭' };
const NAME = { e: 'Voi', l: 'Sư tử', t: 'Hổ', p: 'Báo', w: 'Sói', d: 'Chó', c: 'Mèo', r: 'Chuột' };
const SKILL = { e: 'không ăn được chuột', l: 'nhảy qua sông được', t: 'nhảy qua sông được', r: 'bơi được, ăn được voi' };
const SIDE = ['Đỏ', 'Xanh'];
const QUIET = 120;                                   // 60 nước mỗi bên không ăn quân thì hòa
const WHY = { den: 'Đã vào được hang đối phương', wipe: 'Ăn hết quân đối phương', stuck: 'Đối phương hết nước đi', repeat: 'Thế cờ lặp lại 3 lần', quiet: '60 nước không ai ăn quân', resign: 'Đối phương xin thua' };
const later = () => { clearTimeout(G.ctTimer); G.ctTimer = setTimeout(finish, 1200); };

/* ---------- chủ phòng ---------- */
function hostStart() {
  const st = G.st, a = st.players.filter((p) => p.online).map((p) => p.cid);
  if (a.length !== 2) { toast('Cần đúng 2 người đang online'); return; }
  const first = a.includes(st.ctFirst) ? a.find((c) => c !== st.ctFirst) : a[Math.floor(Math.random() * 2)];
  clearTimeout(G.ctTimer);
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.ctFirst = first;
  st.ct = { seats: [first, a.find((c) => c !== first)], b: START, turn: 0, moves: 0, quiet: 0, seen: { [START + 0]: 1 }, last: null, cap: '', over: false, win: null, why: '', winner: null };
  broadcast();
}
function hostMove(cid, f, t) {
  const st = G.st, ct = st.ct;
  if (st.phase !== 'playing' || !ct || ct.over) return;
  const s = ct.turn, o = 1 - s;
  if (ct.seats[s] !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (!legal(ct.b, s).some((m) => m[0] === f && m[1] === t)) { toastTo(cid, 'Nước đi không hợp lệ'); return; }
  ct.cap = ct.b[t] === '.' ? '' : ct.b[t];
  ct.b = move(ct.b, f, t); ct.moves++; ct.last = [f, t];
  if (ct.cap) { ct.quiet = 0; ct.seen = {}; } else ct.quiet++;
  const key = ct.b + o;
  ct.seen[key] = (ct.seen[key] || 0) + 1;
  let why = winBy(ct.b, s, t);
  const won = !!why;
  if (!why && ct.seen[key] >= 3) why = 'repeat';
  if (!why && ct.quiet >= QUIET) why = 'quiet';
  if (why) { ct.over = true; ct.why = why; ct.win = won ? cid : null; } else ct.turn = o;
  broadcast();
  if (why) later();
}
function resign(cid) {
  const st = G.st, ct = st.ct;
  if (st.phase !== 'playing' || !ct || ct.over || !ct.seats.includes(cid)) return;
  ct.over = true; ct.why = 'resign'; ct.win = ct.seats.find((c) => c !== cid);
  broadcast(); later();
}
function finish() {
  const st = G.st, ct = st.ct;
  if (!ct || !ct.over || st.phase !== 'playing') return;
  const p = st.players.find((x) => x.cid === ct.win); if (p) p.wins++;
  ct.winner = { cid: ct.win, name: ct.win ? pname(ct.win) : '' };
  st.phase = 'ended';
  broadcast();
}
const botTurn = (st) => {
  const ct = st.ct;
  if (st.phase !== 'playing' || !ct || ct.over) return null;
  return st.players.some((p) => p.cid === ct.seats[ct.turn] && p.bot) ? ct.seats[ct.turn] : null;
};
function botMove(cid, level) {
  const ct = G.st.ct, m = chooseMove(ct.b, ct.turn, level, ct.seen);
  if (m) hostMove(cid, m[0], m[1]);
}

/* ---------- giao diện ---------- */
const playing = () => { const st = G.st, ct = st.ct; return st.phase === 'playing' && ct && !ct.over; };
const myTurn = () => playing() && G.st.ct.seats[G.st.ct.turn] === G.cid;
const flipped = () => G.st.ct.seats[1] === G.cid;              // phe xanh thấy bàn xoay 180°
const real = (v) => (flipped() ? CELLS - 1 - v : v);
function send(msg, local) {
  if (G.role === 'host') local();
  else if (G.hostConn && G.hostConn.open) G.hostConn.send(msg);
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function skeleton() {
  const order = Object.keys(FACE).map((k) => `<span>${FACE[k]}<b>${RANK[k]}</b></span>`).join('');
  return `<div id="ctTop"></div><div class="ctb" id="ctBoard">${Array.from({ length: CELLS }, (_, v) => `<button class="ctc" data-v="${v}"></button>`).join('')}</div><div id="ctBot"></div><div class="ctorder">${order}</div><div class="oqnote" id="ctNote"></div>`;
}
/* một quân: đĩa màu theo phe, hình con vật và số sức mạnh (đang sa bẫy địch thì còn 0) */
function piece(x, i, cls = '', style = '') {
  const s = side(x), k = x.toLowerCase(), weak = TRAPS[1 - s].includes(i);
  return `<span class="ctp s${s}${weak ? ' weak' : ''}${cls}"${style ? ` style="${style}"` : ''}><span>${FACE[k]}</span><i>${weak ? 0 : RANK[k]}</i></span>`;
}
function render() {
  const st = G.st, ct = st.ct, box = $('#rCThu');
  if (!ct) { box.innerHTML = ''; G.ctBuilt = null; return; }
  if (G.ctBuilt !== st.round || !$('#ctBoard')) { box.innerHTML = skeleton(); G.ctBuilt = st.round; G.ctHtml = []; }
  if (!myTurn() || (G.ctSel != null && side(ct.b[G.ctSel]) !== ct.turn)) G.ctSel = null;
  const targets = new Set(G.ctSel == null ? [] : legal(ct.b, ct.turn).filter((m) => m[0] === G.ctSel).map((m) => m[1]));
  const anim = G.ctAnim && performance.now() < G.ctAnim.until ? G.ctAnim : null;
  const sign = flipped() ? -1 : 1;
  $('#ctBoard').querySelectorAll('.ctc').forEach((el, v) => {
    const i = real(v), x = ct.b[i];
    const den = DEN.indexOf(i), trap = TRAPS[0].includes(i) ? 0 : TRAPS[1].includes(i) ? 1 : -1;
    const ground = isWater(i) ? ' water' : den >= 0 ? ' den s' + den : trap >= 0 ? ' trap s' + trap : '';
    el.className = 'ctc' + ground + (i === G.ctSel ? ' sel' : '') + (targets.has(i) ? (x === '.' ? ' dot' : ' cap') : '') + (ct.last && ct.last.includes(i) ? ' last' : '');
    let html = den >= 0 ? '<em>HANG</em>' : trap >= 0 ? '<em>BẪY</em>' : '';
    if (x !== '.') {
      let cls = '', style = '';
      if (anim && anim.t === i) {                              // trượt từ ô cũ tới ô mới; đi xa hơn 1 ô là cú nhảy qua sông
        const dx = (anim.f % 7) - (i % 7), dy = Math.floor(anim.f / 7) - Math.floor(i / 7);
        cls = Math.abs(dx) + Math.abs(dy) > 1 ? ' mv jump' : ' mv';
        style = `--dx:${dx * sign};--dy:${dy * sign}`;
        if (anim.cap) html += piece(anim.cap, i, ' gh');
      }
      html += piece(x, i, cls, style);
    }
    if (G.ctHtml[v] !== html) { G.ctHtml[v] = html; el.innerHTML = html; }        // chỉ vẽ lại ô có đổi, để hoạt ảnh không chạy lại
    const what = x === '.' ? (isWater(i) ? 'Sông' : den >= 0 ? 'Hang ' + SIDE[den] : trap >= 0 ? 'Bẫy ' + SIDE[trap] : 'Ô trống') : NAME[x.toLowerCase()] + ' ' + SIDE[side(x)].toLowerCase();
    el.setAttribute('aria-label', what);
  });
  const strip = (seat) => {
    const cid = ct.seats[seat], p = st.players.find((y) => y.cid === cid) || { name: '?', online: false };
    return `<div class="oqs ctstrip${playing() && ct.turn === seat ? ' turn' : ''}${p.online ? '' : ' off'}"><b><i class="ctdot s${seat}"></i>${p.bot ? '🤖 ' : ''}${esc(p.name)}${cid === G.cid ? ' (bạn)' : ''}</b><span class="sc">${SIDE[seat]}</span></div>`;
  };
  const me = flipped() ? 1 : 0;
  $('#ctTop').innerHTML = strip(1 - me);
  $('#ctBot').innerHTML = strip(me);
  const k = G.ctSel == null ? '' : ct.b[G.ctSel].toLowerCase();
  $('#ctNote').textContent = k ? `${NAME[k]} (${RANK[k]})${SKILL[k] ? ': ' + SKILL[k] : ''}` : '';
}
function renderBar(bar) {
  const st = G.st, ct = st.ct;
  if (!ct || ct.over) { bar.innerHTML = ''; return; }
  const cid = ct.seats[ct.turn], p = st.players.find((x) => x.cid === cid);
  bar.innerHTML = `<p class="hint center" style="margin:6px">${cid === G.cid ? 'Chạm quân của bạn, rồi chạm ô có chấm để đi' : 'Chờ ' + esc(pname(cid)) + ' đi…'}</p>`
    + (G.role === 'host' && p && !p.online ? '<button class="btn big" data-act="ctskip">ĐI HỘ (mất kết nối)</button>' : '')
    + (ct.seats.includes(G.cid) ? '<button class="ghostbtn" data-act="ctresign">Xin thua</button>' : '');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cờ thú (chạm để xem)</summary><ol>
      <li>Đưa được 1 quân vào hang đối phương, hoặc làm đối phương hết quân / hết nước đi là thắng. Đỏ đi trước, ván sau đổi bên.</li>
      <li>Mạnh → yếu: ${Object.keys(FACE).map((k) => `${FACE[k]} ${NAME[k]} ${RANK[k]}`).join(' · ')}.</li>
      <li>Mỗi lượt đi 1 ô ngang hoặc dọc. Ăn được quân bằng hoặc yếu hơn. Riêng chuột ăn được voi, còn voi không ăn được chuột.</li>
      <li>Chỉ chuột được xuống sông. Chuột dưới sông không ăn quân trên bờ, chuột trên bờ cũng không ăn chuột dưới sông.</li>
      <li>Hổ và sư tử nhảy thẳng qua sông (ngang hoặc dọc), trừ khi có chuột chắn giữa đường.</li>
      <li>Quân đứng trong bẫy của đối phương còn sức 0: quân nào của họ cũng ăn được. Không được vào hang của mình.</li>
      <li>Hòa khi thế cờ lặp 3 lần, hoặc 60 nước mỗi bên không ai ăn quân.</li>
    </ol></details>
    ${host ? `${botCardHtml(st)}<button class="btn big" data-act="start" ${online !== 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
      <p class="hint center">${online !== 2 ? 'Cờ thú cần đúng 2 người (hoặc 1 người + 1 máy).' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
    : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
function renderOver(el, host) {
  const st = G.st, ct = st.ct, w = ct && ct.winner;
  if (!w) { el.hidden = true; return; }
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w.cid ? '🏆' : '🤝'}</div><h2>${w.cid ? esc(w.name) + ' THẮNG!' : 'HÒA!'}</h2>
    <p class="hint">${WHY[ct.why] || ''}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function onState(st) {
  const ct = st.ct, prev = G.ctPrev, cur = ct ? { round: st.round, moves: ct.moves, phase: st.phase } : null;
  G.ctPrev = cur;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round, moved = !fresh && cur.moves !== prev.moves;
  if (fresh) { Snd.sfx('setup'); G.ctSel = null; G.ctAnim = null; }
  else if (moved && ct.last) {
    const [f, t] = ct.last;
    G.ctAnim = animOn() ? { f, t, cap: ct.cap, until: performance.now() + 450 } : null;
    Snd.sfx(ct.cap ? 'take' : isWater(t) && !isWater(f) ? 'splash' : 'piece');
  }
  if ((fresh || moved) && !ct.over && st.phase === 'playing' && ct.seats[ct.turn] === G.cid) { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }
  if (prev && prev.phase === 'playing' && st.phase === 'ended' && ct.winner) {
    if (ct.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx(ct.winner.cid ? 'other' : 'pass');
  }
}

registerGame({
  id: 'cothu', title: 'CỜ THÚ', name: 'Cờ thú', icon: '🦁', cardTitle: 'Cờ thú', blurb: '2 người · đưa quân vào hang đối phương',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (đúng 2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rCThu',
  bots: true, botTurn, botAct: (cid) => botMove(cid, G.st.botLevel || 'normal'),
  hostStart, onState, renderLobby, renderGame: render, renderOver, renderBar,
  onResume() { if (G.st.ct && G.st.ct.over && G.st.phase === 'playing') finish(); },
  resetLocal() { clearTimeout(G.ctTimer); G.ctSel = null; G.ctPrev = null; G.ctBuilt = null; G.ctAnim = null; },
  hostMessage(cid, m) {
    if (m.t === 'ctmove') hostMove(cid, Number(m.f), Number(m.to));
    else if (m.t === 'ctresign') resign(cid);
    else return false;
    return true;
  },
  onTap(e) {
    const el = e.target.closest('#ctBoard .ctc');
    if (!el || G.st.game !== 'cothu') return false;
    if (!myTurn()) return true;
    const ct = G.st.ct, i = real(+el.dataset.v);
    if (side(ct.b[i]) === ct.turn) { G.ctSel = G.ctSel === i ? null : i; Snd.sfx('lift'); }
    else if (el.classList.contains('dot') || el.classList.contains('cap')) {
      const f = G.ctSel; G.ctSel = null;
      send({ t: 'ctmove', f, to: i }, () => hostMove(G.cid, f, i));
    }
    render(); renderActionBar();
    return true;
  },
  actions: {
    ctresign() { if (confirm('Bạn chắc chắn xin thua ván này?')) send({ t: 'ctresign' }, () => resign(G.cid)); },
    ctskip() {
      const ct = G.st.ct, p = ct && G.st.players.find((x) => x.cid === ct.seats[ct.turn]);
      if (G.role === 'host' && p && !p.online) botMove(p.cid, 'easy');
    },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
