/* Trò Cờ chặt (2 người): chủ phòng giữ luật; quân cờ trượt mượt trên bàn */
import { Snd } from '../../core/audio.js';
import { fxFloat } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { ADJ, applyMove, count, isLegal, legalMoves, movesFrom, newGame, outcome, QUIET_LIMIT, rc, SIZE } from './rules.js';

const SETTLE_MS = 900;                       // chờ quân trượt xong rồi mới hiện kết quả
const cellsOf = (pcs) => { const c = Array(SIZE).fill(null); pcs.forEach((p) => { if (p.at >= 0) c[p.at] = p.o; }); return c; };

/* ---------- chủ phòng ---------- */
export function hostStartCC() {
  const st = G.st;
  const ps = st.players.filter((p) => p.online);
  if (ps.length !== 2) { toast('Cần đúng 2 người đang online'); return; }
  const a = ps.map((p) => p.cid);
  const first = a.includes(st.ccFirst) ? a.find((c) => c !== st.ccFirst) : a[Math.floor(Math.random() * 2)];
  const seats = [first, a.find((c) => c !== first)];
  const cells = newGame(), pcs = [];
  cells.forEach((o, i) => { if (o !== null) pcs.push({ o, at: i }); });
  clearTimeout(G.ccTimer);
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.ccFirst = first;
  st.cc = { seats, pcs, turn: 0, moves: 0, quiet: 0, last: null, over: false, winner: null, why: '', note: pname(first) + ' đi trước' };
  G.ccSel = null;
  broadcast();
}
export function hostCCMove(cid, from, to) {
  const st = G.st, cc = st.cc;
  if (st.phase !== 'playing' || !cc || cc.over) return false;
  const seat = cc.seats.indexOf(cid);
  if (seat < 0 || cc.turn !== seat) { toastTo(cid, 'Chưa tới lượt bạn'); return false; }
  const cells = cellsOf(cc.pcs);
  if (!isLegal(cells, seat, from, to)) { toastTo(cid, 'Nước đi không hợp lệ'); return false; }
  const caps = applyMove(cells, seat, from, to);
  const mover = cc.pcs.find((p) => p.at === from);
  caps.forEach((i) => { const p = cc.pcs.find((x) => x.at === i && x !== mover); if (p) p.at = -1; });
  mover.at = to;
  cc.moves++; cc.quiet = caps.length ? 0 : cc.quiet + 1;
  cc.last = { from, to, caps, cid };
  cc.note = pname(cid) + (caps.length ? ' ăn ' + caps.length + ' quân!' : ' đi một nước');
  const o = outcome(cells, seat, cc.quiet);
  if (o) { cc.over = true; cc.turn = null; cc.result = o; } else cc.turn = 1 - seat;
  broadcast();
  if (o) { clearTimeout(G.ccTimer); G.ccTimer = setTimeout(ccFinish, SETTLE_MS); }
  return true;
}
export function ccFinish() {
  const st = G.st, cc = st.cc;
  if (!cc || !cc.over || st.phase !== 'playing') return;
  const o = cc.result, cid = o.winner === null ? null : cc.seats[o.winner];
  if (cid) { const p = st.players.find((x) => x.cid === cid); if (p) p.wins++; }
  cc.winner = { cid, name: cid ? pname(cid) : '' }; cc.why = o.why;
  st.phase = 'ended';
  broadcast();
}
export function ccOnResume() { if (G.st.cc && G.st.cc.over && G.st.phase === 'playing') ccFinish(); }
export function hostCCSkip() {            // đi hộ người đang mất kết nối
  const st = G.st, cc = st.cc;
  if (!cc || st.phase !== 'playing' || cc.over) return;
  const cid = cc.seats[cc.turn], p = st.players.find((x) => x.cid === cid);
  if (!p || p.online) return;
  const m = chooseMove(cellsOf(cc.pcs), cc.turn, 'easy');
  if (m) hostCCMove(cid, m.from, m.to);
}

/* ---------- máy ---------- */
export function ccBotTurn(st) {
  const cc = st.cc;
  if (st.phase !== 'playing' || !cc || cc.over || cc.turn === null) return null;
  const cid = cc.seats[cc.turn];
  return st.players.some((p) => p.cid === cid && p.bot) ? cid : null;
}
export function ccBotAct(cid) {
  const st = G.st, cc = st.cc;
  if (!cc || cc.turn === null || cc.seats[cc.turn] !== cid) return;
  const cells = cellsOf(cc.pcs);
  let m = null;
  try { m = chooseMove(cells, cc.turn, st.botLevel || 'normal'); } catch (e) { m = null; }
  if (!m) m = legalMoves(cells, cc.turn)[0];
  if (m) hostCCMove(cid, m.from, m.to);
}

/* ---------- giao diện ---------- */
const mySeat = (cc) => Math.max(0, cc.seats.indexOf(G.cid));
const view = (cc, i) => (mySeat(cc) === 1 ? SIZE - 1 - i : i);        // người số 1 thấy bàn xoay 180° để quân mình luôn ở phía dưới
const XY = (cc, i) => { const [r, c] = rc(view(cc, i)); return [8 + c * 21, 8 + r * 21]; };
const LINES = (() => { const s = []; for (let i = 0; i < SIZE; i++) for (const j of ADJ[i]) if (i < j) { const [r1, c1] = rc(i), [r2, c2] = rc(j); if (r1 !== r2 && c1 !== c2) s.push([i, j]); } return s; })();
function skeleton(cc) {
  const grid = [0, 1, 2, 3, 4].map((k) => `<line x1="8" y1="${8 + k * 21}" x2="92" y2="${8 + k * 21}"/><line x1="${8 + k * 21}" y1="8" x2="${8 + k * 21}" y2="92"/>`).join('');
  const diag = LINES.map(([i, j]) => { const [a, b] = rc(i), [c, d] = rc(j); return `<line x1="${8 + b * 21}" y1="${8 + a * 21}" x2="${8 + d * 21}" y2="${8 + c * 21}"/>`; }).join('');
  const pcs = cc.pcs.map((p, k) => `<div class="ccp ${p.o === mySeat(cc) ? 'me' : 'op'}" id="ccp${k}" data-k="${k}"></div>`).join('');
  return `<div class="ccs" id="ccTop"></div>
    <div class="ccb" id="ccBoard"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${grid}${diag}</svg><div id="ccMarks"></div>${pcs}</div>
    <div class="ccs" id="ccBot"></div><div class="oqnote" id="ccNote"></div>`;
}
export function renderCC() {
  const st = G.st, cc = st.cc, box = $('#rCC');
  if (!cc) { box.innerHTML = ''; G.ccBuilt = null; return; }
  const me = mySeat(cc), key = st.round + ':' + me;
  if (G.ccBuilt !== key || !$('#ccBoard')) { box.innerHTML = skeleton(cc); G.ccBuilt = key; box.classList.add('fresh'); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.remove('fresh'))); }
  const playing = st.phase === 'playing' && !cc.over, myTurn = playing && cc.turn === me;
  const cells = cellsOf(cc.pcs);
  const movable = new Set(myTurn ? legalMoves(cells, me).map((m) => m.from) : []);
  if (G.ccSel != null && !(myTurn && cells[G.ccSel] === me && movable.has(G.ccSel))) G.ccSel = null;
  cc.pcs.forEach((p, k) => {
    const el = $('#ccp' + k); if (!el) return;
    if (p.at >= 0) { const [x, y] = XY(cc, p.at); el.style.left = x + '%'; el.style.top = y + '%'; el.dataset.at = p.at; }
    el.classList.toggle('dead', p.at < 0);
    el.classList.toggle('can', p.at >= 0 && p.o === me && movable.has(p.at));
    el.classList.toggle('sel', p.at >= 0 && p.at === G.ccSel);
    el.classList.toggle('last', !!cc.last && p.at >= 0 && p.at === cc.last.to);
  });
  const marks = [];
  if (cc.last) { const [x, y] = XY(cc, cc.last.from); marks.push(`<i class="ccm trail" style="left:${x}%;top:${y}%"></i>`); }
  if (G.ccSel != null) movesFrom(cells, G.ccSel).forEach((j) => { const [x, y] = XY(cc, j); marks.push(`<button class="ccd" data-i="${j}" style="left:${x}%;top:${y}%" aria-label="Đi tới đây"></button>`); });
  $('#ccMarks').innerHTML = marks.join('');
  const strip = (seat, you) => {
    const cid = cc.seats[seat], p = st.players.find((x) => x.cid === cid) || { name: '?', online: false };
    return `<div class="oqs${st.phase === 'playing' && !cc.over && cc.turn === seat ? ' turn' : ''}${p.online ? '' : ' off'}"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${you ? ' (bạn)' : ''}</b><span class="sc">${count(cells, seat)} quân</span></div>`;
  };
  $('#ccTop').innerHTML = strip(1 - me, false);
  $('#ccBot').innerHTML = strip(me, true);
  const left = QUIET_LIMIT - cc.quiet;
  $('#ccNote').innerHTML = esc(cc.note || '') + (left <= 12 && playing ? `<br><small>Còn ${left} nước nữa không ai ăn thì hòa</small>` : '');
}
export function renderCCBar(bar) {
  const st = G.st, cc = st.cc;
  if (!cc || cc.over) { bar.innerHTML = ''; return; }
  if (cc.seats[cc.turn] === G.cid) bar.innerHTML = `<p class="hint center" style="margin:6px">${G.ccSel == null ? 'Chạm quân của bạn, rồi chạm điểm sáng để đi' : 'Chạm điểm sáng để đi, hoặc chạm quân khác để đổi'}</p>`;
  else {
    const cid = cc.seats[cc.turn], p = st.players.find((x) => x.cid === cid), off = p && !p.online;
    bar.innerHTML = `<p class="hint center" style="margin:6px">Chờ ${esc(pname(cid))} đi…</p>` + (G.role === 'host' && off ? `<button class="btn big" data-act="ccskip">ĐI HỘ ${esc(pname(cid))} (mất kết nối)</button>` : '');
  }
}
export function renderLobbyCC(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cờ chặt (chạm để xem)</summary><ol>
        <li>Bàn 5×5 điểm có đường chéo, mỗi bên 8 quân. Mỗi lượt đi <b>một quân, một bước</b> sang điểm trống kề bên theo đường kẻ (đường chéo chỉ đi được ở những điểm có kẻ chéo).</li>
        <li><b>Vây:</b> đi quân sao cho một quân địch bị kẹp giữa hai quân của mình trên một đường thẳng thì ăn quân địch đó.</li>
        <li><b>Chặt:</b> đi quân vào điểm nằm giữa hai quân địch trên một đường thẳng thì ăn luôn cả hai quân địch đó.</li>
        <li>Một nước đi có thể ăn nhiều quân cùng lúc. Ai hết quân hoặc hết nước đi thì thua.</li>
        <li>Hòa khi mỗi bên chỉ còn đúng <b>1 quân</b>, hoặc khi đi ${QUIET_LIMIT} nước liên tiếp mà không ai ăn quân nào.</li>
      </ol></details>
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${online !== 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${online !== 2 ? 'Cờ chặt cần đúng 2 người (hoặc 1 người + 1 máy).' : 'Đủ người rồi, bắt đầu thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
export function renderOverCC(el, host) {
  const st = G.st, cc = st.cc, w = cc && cc.winner;
  if (!w) { el.hidden = true; return; }
  const why = { out: 'Đối phương hết quân', stuck: 'Đối phương hết nước đi', lone: 'Mỗi bên chỉ còn 1 quân', draw: 'Đi ' + QUIET_LIMIT + ' nước liên tiếp không ai ăn quân' }[cc.why] || '';
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${w.cid ? '🏆' : '🤝'}</div><h2>${w.cid ? esc(w.name) + ' THẮNG!' : 'HÒA!'}</h2>
    <p class="hint">${esc(why)}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function ccMove(to) {
  const cc = G.st.cc;
  if (!cc || G.ccSel == null) return;
  const from = G.ccSel; G.ccSel = null;
  if (G.role === 'host') hostCCMove(G.cid, from, to);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'ccmove', from, to });
  else toast('Đang mất kết nối, thử lại sau giây lát');
  renderCC(); renderActionBar();
}
export function ccHostMessage(cid, m) {
  if (m.t === 'ccmove') { hostCCMove(cid, Number(m.from), Number(m.to)); return true; }
  return false;
}
export function ccOnState(st) {
  const cc = st.cc, prev = G.ccPrev, cur = cc ? { round: st.round, moves: cc.moves, phase: st.phase, turn: cc.turn } : null;
  G.ccPrev = cur;
  if (cc && cur) {
    const fresh = !prev || prev.round !== cur.round;
    if (fresh) { Snd.sfx('setup'); G.ccSel = null; }
    else if (cur.moves !== prev.moves && cc.last) {
      Snd.sfx(cc.last.caps.length ? 'chop' : 'piece');
      if (cc.last.caps.length) {                       // ăn quân: chữ -N bay lên ở chỗ quân vừa đến
        const n = cc.last.caps.length, to = cc.last.to;
        setTimeout(() => fxFloat(document.querySelector('#ccBoard .ccp[data-at="' + to + '"]') || $('#ccBoard'), '⚔ −' + n, 'neg'), 330);
      }
    }
    if (st.phase === 'playing' && !cc.over && cc.seats[cc.turn] === G.cid && (fresh || prev.turn !== cur.turn)) { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }
    if (G.lastPhase === 'playing' && st.phase === 'ended' && cc.winner) {
      if (cc.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx(cc.winner.cid ? 'other' : 'pass');
    }
  }
  G.lastPhase = st.phase;
}
export function ccResetLocal() { clearTimeout(G.ccTimer); G.ccSel = null; G.ccPrev = null; G.ccBuilt = null; }

registerGame({
  id: 'cochat', title: 'CỜ CHẶT', name: 'Cờ chặt', icon: '⚔', cardTitle: 'Cờ chặt', blurb: '2 người · vây quân, chặt quân, hết quân thì thua',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (đúng 2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rCC',
  bots: true, botTurn: ccBotTurn, botAct: ccBotAct,
  quietActs: ['ccgo'],
  hostStart: hostStartCC, onResume: ccOnResume, resetLocal: ccResetLocal, onState: ccOnState,
  renderLobby: renderLobbyCC, renderGame: () => renderCC(), renderOver: renderOverCC, renderBar: (bar) => renderCCBar(bar),
  hostMessage: ccHostMessage,
  onTap(e) {
    const st = G.st, cc = st.cc;
    if (st.game !== 'cochat' || !cc) return false;
    const d = e.target.closest('#ccBoard .ccd[data-i]');
    if (d) { ccMove(+d.dataset.i); return true; }
    const p = e.target.closest('#ccBoard .ccp');
    if (p && p.classList.contains('can')) { const at = +p.dataset.at; G.ccSel = G.ccSel === at ? null : at; Snd.sfx('lift'); renderCC(); renderActionBar(); return true; }
    return false;
  },
  actions: {
    ccskip() { if (G.role === 'host') hostCCSkip(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
