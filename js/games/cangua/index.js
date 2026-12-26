/* Trò Cá ngựa (2–4 người, mỗi người một màu): chủ phòng giữ luật và tung xúc xắc; ngựa chạy từng ô trên bàn.
   Không tự thêm máy: ghế nào không có ai thì để trống (ld.seats[s] = null), lượt đi bỏ qua ghế đó. Luật chi tiết nằm ở rules.js. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { animOn, fxDiff, fxFloat } from '../../core/fx.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { applyMove, cellOf, clonePos, isSpecial, LANE0, laneCell, legalMoves, newGame, pathOf, PER_SEAT, RING, rollDice, isWin } from './rules.js';

const ROLL_MS = 1000, STEP_MS = 150, TAIL = 350, KICK_EXTRA = 350;   // xúc xắc lắc, mỗi ô ngựa đi, chờ thêm cuối nước, chờ thêm khi đá quân
const SEAT = [
  { n: 'Đỏ', c: '#e5484d', l: '#ffc9cb', d: '#8f1d22' },
  { n: 'Vàng', c: '#f2b632', l: '#ffe9b0', d: '#7a5600' },
  { n: 'Xanh dương', c: '#3b8de0', l: '#bddcfb', d: '#164b84' },
  { n: 'Xanh lá', c: '#2fb36d', l: '#b7efd0', d: '#12683c' },
];
const LD_V = 2;                       // đời bàn: 2 = vòng 56 ô + luật chặn (ván lưu từ bản 52 ô không dùng lại được)
const PREF = [0, 2, 1, 3];            // ngồi ghế nào trước (người thật rồi tới máy): 2 người thì ngồi đối diện nhau
const activeOf = (ld) => ld.seats.map(Boolean);   // ghế nào có người ngồi

/* ---------- chủ phòng ---------- */
/* Ai đã chọn màu thì ngồi đúng ghế đó; còn lại (kể cả máy) ưu tiên ngồi đối diện người đã có chỗ */
function assignSeats(players) {
  const seats = [null, null, null, null];
  const list = [...players.filter((p) => !p.bot), ...players.filter((p) => p.bot)];
  list.forEach((p) => { if (!p.bot && SEAT[p.ldColor] && !seats[p.ldColor]) seats[p.ldColor] = p.cid; });
  list.forEach((p) => {
    if (seats.includes(p.cid)) return;
    const opp = seats.map((c, i) => (c ? (i + 2) % 4 : -1)).find((i) => i >= 0 && !seats[i]);
    seats[opp ?? PREF.find((i) => !seats[i])] = p.cid;
  });
  return seats;
}
/* chọn màu ở phòng chờ; chạm lại màu đang chọn để bỏ */
function hostLDColor(cid, c) {
  const st = G.st, p = st.players.find((x) => x.cid === cid);
  if (st.game !== 'cangua' || st.phase === 'playing' || !p || !SEAT[c]) return;
  if (st.players.some((x) => x !== p && x.ldColor === c)) { toastTo(cid, 'Màu này có người chọn rồi'); return; }
  p.ldColor = p.ldColor === c ? null : c;
  broadcast();
}
function colorCard(st) {
  const btns = SEAT.map((s, i) => {
    const owner = st.players.find((p) => p.ldColor === i), mine = !!owner && owner.cid === G.cid;
    return `<button class="seg" data-act="ldcolor" data-v="${i}" aria-pressed="${mine}" style="border:2px solid ${mine ? s.c : 'var(--line)'}" ${owner && !mine ? 'disabled' : ''}><i class="lddot" style="background:${s.c}"></i>${s.n}${owner ? `<small style="display:block">${mine ? '✓ Bạn' : esc(owner.name)}</small>` : ''}</button>`;
  }).join('');
  return `<div class="card"><h3>Chọn màu ngựa</h3><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${btns}</div><p class="hint">Chạm lần nữa để bỏ chọn. Ai không chọn sẽ được xếp vào màu còn trống.</p></div>`;
}
export function hostStartLD() {
  const st = G.st;
  if (st.players.some((p) => !p.online && !p.bot)) { toast('Có người đang mất kết nối. Chờ họ vào lại hoặc mời họ ra.'); return; }
  if (st.players.length < 2) { toast('Cần ít nhất 2 người (hoặc bấm + để thêm máy)'); return; }
  if (st.players.length > 4) { toast('Tối đa 4 người'); return; }
  const seats = assignSeats(st.players);
  const act = seats.map((c, s) => (c ? s : -1)).filter((s) => s >= 0);
  clearTimeout(G.ldTimer); G.ldBusy = 0;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  const turn = act[(st.round - 1) % act.length];
  st.ld = { v: LD_V, seats, pos: newGame(), turn, stage: 'roll', dice: null, rolls: 0, special: false, moves: 0, last: null, anim: null, over: false, winSeat: null, winner: null, note: 'Ván mới! ' + pname(seats[turn]) + ' tung trước' };
  broadcast();
}
const rollText = (ld, cid) => pname(cid) + ' tung ' + ld.dice[0] + ' + ' + ld.dice[1] + ' = ' + (ld.dice[0] + ld.dice[1]);

export function hostLDRoll(cid, force) {
  const st = G.st, ld = st.ld;
  if (st.phase !== 'playing' || !ld || ld.over || ld.stage !== 'roll') return false;
  const seat = ld.seats.indexOf(cid);
  if (seat < 0 || ld.turn !== seat) { toastTo(cid, 'Chưa tới lượt bạn'); return false; }
  if (!force && Date.now() < (G.ldBusy || 0)) { toastTo(cid, 'Chờ ngựa chạy xong đã'); return false; }
  ld.dice = rollDice(); ld.rolls++; ld.special = isSpecial(ld.dice); ld.stage = 'rolling'; ld.anim = null;
  ld.note = rollText(ld, cid) + (ld.special ? ' · số đặc biệt!' : '');
  G.ldBusy = Date.now() + ROLL_MS;
  clearTimeout(G.ldTimer); G.ldTimer = setTimeout(ldResolve, ROLL_MS);
  broadcast();
  return true;
}
function ldResolve() {                                  // xúc xắc đã lắc xong: xem có nước đi nào không
  const st = G.st, ld = st.ld;
  if (!ld || st.phase !== 'playing' || ld.over || ld.stage !== 'rolling') return;
  const ms = legalMoves(ld.pos, ld.turn, ld.dice);
  if (!ms.length) { ld.note += ms.blocked.length ? ' — ngựa bị chặn, không đi được' : ' — không đi được'; ldEndRoll(); return; }
  if (ms.length === 1) { ldApply(ld.turn, ms[0]); return; }          // chỉ có một cách đi thì đi luôn
  ld.stage = 'move';
  broadcast();
}
function ldApply(seat, mv) {
  const st = G.st, ld = st.ld, cid = ld.seats[seat];
  const r = applyMove(ld.pos, seat, mv);
  ld.moves++;
  ld.last = { s: seat, h: mv.h };
  ld.anim = { id: st.round + ':' + ld.moves, seat, h: mv.h, from: mv.from, to: mv.to, kind: mv.kind, caps: r.caps };
  const act = mv.kind === 'exit' ? 'ra quân' : mv.kind === 'step' ? 'lên 1 ô' : 'đi ' + (mv.to - mv.from) + ' ô' + (mv.kind === 'half' ? ' (nửa số đôi)' : '');
  ld.note = rollText(ld, cid) + ' → ' + act + (r.caps.length ? ', đá ' + r.caps.length + ' ngựa về chuồng!' : '');
  const busy = pathOf(mv.from, mv.to).length * STEP_MS + TAIL + (r.caps.length ? KICK_EXTRA : 0);
  G.ldBusy = Date.now() + busy;
  clearTimeout(G.ldTimer);
  if (isWin(ld.pos, seat)) {
    ld.over = true; ld.stage = 'over'; ld.winSeat = seat; ld.note += ' · VỀ ĐÍCH!';
    broadcast();
    G.ldTimer = setTimeout(ldFinish, busy);
    return;
  }
  ldEndRoll();
}
function nextSeat(ld) {                                 // ghế kế tiếp có người (bỏ qua ghế trống)
  for (let i = 1; i <= 4; i++) { const s = (ld.turn + i) % 4; if (ld.seats[s]) return s; }
  return ld.turn;
}
function ldEndRoll() {
  const ld = G.st.ld;
  if (ld.special) ld.note += ' · được tung tiếp!';
  else ld.turn = nextSeat(ld);
  ld.stage = 'roll';
  broadcast();
}
export function hostLDMove(cid, h, force) {
  const st = G.st, ld = st.ld;
  if (st.phase !== 'playing' || !ld || ld.over || ld.stage !== 'move') return false;
  const seat = ld.seats.indexOf(cid);
  if (seat < 0 || ld.turn !== seat) { toastTo(cid, 'Chưa tới lượt bạn'); return false; }
  if (!force && Date.now() < (G.ldBusy || 0)) return false;
  if (!Number.isInteger(h) || h < 0 || h > 3) return false;
  const ms = legalMoves(ld.pos, seat, ld.dice);
  const mv = ms.find((m) => m.h === h) || (ld.pos[seat][h] < 0 ? ms.find((m) => m.kind === 'exit') : null);   // chạm ngựa nào trong chuồng cũng là ra quân
  if (!mv) { toastTo(cid, ms.blocked.includes(h) ? 'Ngựa này đang bị chặn' : 'Ngựa này không đi được'); return false; }
  ldApply(seat, mv);
  return true;
}
export function ldFinish() {
  const st = G.st, ld = st.ld;
  if (!ld || !ld.over || st.phase !== 'playing') return;
  const cid = ld.seats[ld.winSeat], p = st.players.find((x) => x.cid === cid);
  if (p) p.wins++;
  ld.winner = { cid, seat: ld.winSeat, name: p ? p.name : '?' };
  st.phase = 'ended';
  broadcast();
}
export function ldOnResume() {
  const st = G.st, ld = st.ld;
  if (ld && ld.v !== LD_V) { clearTimeout(G.ldTimer); st.ld = null; st.phase = 'lobby'; return; }   // ván cũ của bản bàn 52 ô: bỏ, về phòng chờ
  if (!ld || st.phase !== 'playing') return;
  if (ld.over) ldFinish(); else if (ld.stage === 'rolling') ldResolve();
}
export function hostLDSkip() {                           // đi hộ người đang mất kết nối
  const st = G.st, ld = st.ld;
  if (!ld || st.phase !== 'playing' || ld.over) return;
  const cid = ld.seats[ld.turn], p = st.players.find((x) => x.cid === cid);
  if (!p || p.online) return;
  if (ld.stage === 'roll') hostLDRoll(cid, true);
  else if (ld.stage === 'move') { const m = chooseMove(ld.pos, ld.turn, ld.dice, 'easy', Math.random, activeOf(ld)); if (m) hostLDMove(cid, m.h, true); }
}

/* ---------- máy ---------- */
export function ldBotTurn(st) {
  const ld = st.ld;
  if (st.phase !== 'playing' || !ld || ld.over || (ld.stage !== 'roll' && ld.stage !== 'move')) return null;
  const cid = ld.seats[ld.turn];
  return st.players.some((p) => p.cid === cid && p.bot) ? cid : null;
}
export function ldBotAct(cid) {
  const st = G.st, ld = st.ld;
  if (!ld || ld.seats[ld.turn] !== cid) return;
  if (ld.stage === 'roll') { hostLDRoll(cid, true); return; }
  if (ld.stage !== 'move') return;
  let m = null;
  try { m = chooseMove(ld.pos, ld.turn, ld.dice, st.botLevel || 'normal', Math.random, activeOf(ld)); } catch (e) { m = null; }
  if (!m) m = legalMoves(ld.pos, ld.turn, ld.dice)[0];
  if (m) hostLDMove(cid, m.h, true);
}

/* ---------- hoạt ảnh phía mọi máy ---------- */
export const ldAnimating = () => !!G.ldView;
function stopAnim() { clearInterval(G.ldAnimTimer); G.ldAnimTimer = null; G.ldView = null; }
function startAnim(a) {
  stopAnim();
  const frames = pathOf(a.from, a.to);
  G.ldView = { s: a.seat, h: a.h, pos: a.from, caps: a.caps || [], landed: false };
  let i = 0;
  G.ldAnimTimer = setInterval(() => {
    const v = G.ldView;
    if (!G.role || !G.st.ld || !v) { stopAnim(); return; }
    if (i < frames.length) {
      v.pos = frames[i++];
      Snd.sfx(a.kind === 'exit' ? 'pegout' : 'peg');
      if (i === frames.length) {
        v.landed = true;
        if (v.caps.length) { Snd.sfx('kick'); vibrate(30); setTimeout(() => fxFloat($('#ldp' + a.seat + '-' + a.h) || $('#ldBoard'), '⚔ đá −' + v.caps.length, 'neg'), 120); }
      }
      renderLD();
      return;
    }
    stopAnim(); renderLD(); renderActionBar();
    if (G.ldCue) { G.ldCue = false; Snd.sfx('turn'); vibrate(40); }
  }, STEP_MS);
}
export function ldOnState(st) {
  const ld = st.ld, prev = G.ldPrev;
  G.ldPrev = ld ? { round: st.round, rolls: ld.rolls, turn: ld.turn, stage: ld.stage } : null;
  if (!ld) { stopAnim(); G.ldAnimId = null; G.lastPhase = st.phase; return; }
  const fresh = !prev || prev.round !== st.round;
  let animating = false;
  if (fresh) {
    stopAnim(); G.ldCue = false; G.ldAnimId = ld.anim ? ld.anim.id : 0;           // vào giữa chừng: không chiếu lại nước cũ
    if (st.phase === 'playing' && ld.moves === 0 && ld.rolls === 0) Snd.sfx('setup');
  } else {
    if (ld.anim && ld.anim.id !== G.ldAnimId) {
      G.ldAnimId = ld.anim.id;
      if (animOn()) { startAnim(ld.anim); animating = true; }
      else Snd.sfx(ld.anim.caps && ld.anim.caps.length ? 'kick' : 'peg');
    }
    if (ld.rolls !== prev.rolls && ld.stage === 'rolling') Snd.sfx('dice');
  }
  const myRoll = st.phase === 'playing' && !ld.over && ld.stage === 'roll' && ld.seats[ld.turn] === G.cid;
  if (myRoll && (fresh || prev.turn !== ld.turn || prev.rolls !== ld.rolls || prev.stage !== 'roll')) {
    if (animating) G.ldCue = true; else { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }     // tới lượt mình (nếu ngựa đang chạy thì báo sau khi chạy xong)
  }
  if (G.lastPhase === 'playing' && st.phase === 'ended' && ld.winner) {
    if (ld.winner.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx('other');
  }
  G.lastPhase = st.phase;
}
export function ldResetLocal() {
  clearTimeout(G.ldTimer); stopAnim();
  G.ldBusy = 0; G.ldBuilt = null; G.ldPrev = null; G.ldAnimId = null; G.ldCue = false;
}

/* ---------- hình học bàn cờ (toạ độ liên tục 0..15, [y, x]) ---------- */
/* Xoay thuận chiều kim đồng hồ n lần quanh tâm bàn; n âm là xoay ngược. Người chơi ngồi ghế m thì xoay bàn m lần để ghế mình ở phía dưới. */
function rot(y, x, n) {
  n = ((n % 4) + 4) % 4;
  for (let i = 0; i < n; i++) { const t = y; y = x; x = 15 - t; }
  return [y, x];
}
const cellXY = (r, c, m) => rot(r + 0.5, c + 0.5, m);
const slotXY = (s, h, m) => rot(12 + (h < 2 ? -1.35 : 1.35), 12 + (h % 2 ? 1.35 : -1.35), m - s);   // chỗ đứng của ngựa h trong chuồng ghế s
const pc = (v) => (v / 15 * 100).toFixed(3) + '%';
function posXY(s, p, h, m) { const c = cellOf(s, p); return c ? cellXY(c[0], c[1], m) : slotXY(s, h, m); }

function boardSvg(m, act) {
  const o = [];
  for (let s = 0; s < 4; s++) {                                              // chuồng: khung vuông 6×6 ở góc (ghế trống thì mờ, không có chỗ đứng)
    const a = rot(9, 9, m - s), b = rot(15, 15, m - s), i = rot(10, 10, m - s), j = rot(14, 14, m - s);
    if (!act[s]) { o.push(`<rect x="${Math.min(a[1], b[1])}" y="${Math.min(a[0], b[0])}" width="6" height="6" rx=".7" fill="#8b949e" opacity=".2"/>`); continue; }
    o.push(`<rect x="${Math.min(a[1], b[1])}" y="${Math.min(a[0], b[0])}" width="6" height="6" rx=".7" fill="${SEAT[s].c}"/>`);
    o.push(`<rect x="${Math.min(i[1], j[1])}" y="${Math.min(i[0], j[0])}" width="4" height="4" rx=".6" fill="#fff" opacity=".28"/>`);
    for (let h = 0; h < 4; h++) { const [y, x] = slotXY(s, h, m); o.push(`<circle cx="${x}" cy="${y}" r=".66" fill="#0003" stroke="#fff8" stroke-width=".07"/>`); }
  }
  RING.forEach(([r, c], i) => {
    const [y, x] = cellXY(r, c, m), start = i % PER_SEAT === 0 && act[i / PER_SEAT];
    o.push(`<rect x="${(x - 0.46).toFixed(2)}" y="${(y - 0.46).toFixed(2)}" width=".92" height=".92" rx=".16" fill="${start ? SEAT[i / PER_SEAT].c : '#f4ecd6'}"${start ? ' stroke="#fff" stroke-width=".1"' : ''}/>`);
    if (start) o.push(`<text x="${x}" y="${(y + 0.2).toFixed(2)}" text-anchor="middle" font-size=".62" fill="#fff" font-weight="800">★</text>`);
  });
  for (let s = 0; s < 4; s++) {
    for (let j = 1; j <= 6; j++) {
      const [r, c] = laneCell(s, j), [y, x] = cellXY(r, c, m);
      if (!act[s]) { o.push(`<rect x="${(x - 0.46).toFixed(2)}" y="${(y - 0.46).toFixed(2)}" width=".92" height=".92" rx=".16" fill="#fff" opacity=".14"/>`); continue; }
      o.push(`<rect x="${(x - 0.46).toFixed(2)}" y="${(y - 0.46).toFixed(2)}" width=".92" height=".92" rx=".16" fill="${SEAT[s].l}"/>`);
      o.push(`<text x="${x}" y="${(y + 0.21).toFixed(2)}" text-anchor="middle" font-size=".64" fill="${SEAT[s].d}" font-weight="800">${j}</text>`);
    }
  }
  o.push('<rect x="7.04" y="7.04" width=".92" height=".92" rx=".16" fill="#00000066"/>');      // ô chính giữa: trang trí, 4 tam giác nhỏ hướng về đường đích của từng màu
  for (let s = 0; s < 4; s++) {
    if (!act[s]) continue;
    const pts = [[7.9, 7.1], [7.9, 7.9], [7.5, 7.5]].map(([y, x]) => rot(y, x, m - s)).map(([y, x]) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ');
    o.push(`<polygon points="${pts}" fill="${SEAT[s].c}"/>`);
  }
  return `<svg viewBox="0 0 15 15" preserveAspectRatio="none" aria-hidden="true">${o.join('')}</svg>`;
}

/* ---------- giao diện ---------- */
const mySeat = (ld) => Math.max(0, ld.seats.indexOf(G.cid));
const playerOf = (st, cid) => st.players.find((x) => x.cid === cid) || { name: '?', online: false };
function skeleton(ld, me) {
  let pcs = '';
  for (let s = 0; s < 4; s++) for (let h = 0; h < 4; h++) pcs += `<div class="ldp s${s}" id="ldp${s}-${h}" data-s="${s}" data-h="${h}">♞&#xFE0E;</div>`;
  return `<div class="ldstrips" id="ldStrips"></div>
    <div class="ldb" id="ldBoard">${boardSvg(me, activeOf(ld))}<div id="ldGhosts"></div>${pcs}</div>
    <div class="felt ldfelt" id="ldDice"></div>`;
}
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const dieHtml = (v, k, cls) => `<div class="lddie${cls}" data-k="${k}" data-fx="roll">${Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[v].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;

/* Vị trí để vẽ: trong lúc ngựa đang chạy thì ngựa đó ở ô đang đi qua, ngựa bị đá vẫn đứng yên tại chỗ cho tới khi ngựa kia đến nơi */
function viewPos(ld) {
  const pos = clonePos(ld.pos), v = G.ldView;
  if (v) {
    pos[v.s][v.h] = v.pos;
    if (!v.landed) v.caps.forEach((c) => { pos[c.s][c.h] = c.at; });
  }
  return pos;
}
export function renderLD() {
  const st = G.st, ld = st.ld, box = $('#rLD');
  if (!ld) { box.innerHTML = ''; G.ldBuilt = null; return; }
  const me = mySeat(ld), key = st.round + ':' + me;
  if (G.ldBuilt !== key || !$('#ldBoard')) {
    box.innerHTML = skeleton(ld, me); G.ldBuilt = key;
    box.classList.add('fresh'); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.remove('fresh')));
  }
  const view = G.ldView, playing = st.phase === 'playing' && !ld.over;
  const myMove = playing && !view && ld.stage === 'move' && ld.seats[ld.turn] === G.cid;
  const moves = myMove ? legalMoves(ld.pos, me, ld.dice) : [];
  const blk = new Set(myMove ? moves.blocked : []);                          // ngựa của mình đang bị ngựa đối thủ chặn đường với lần tung này
  const can = new Set();
  moves.forEach((m) => { if (m.kind === 'exit') ld.pos[me].forEach((p, h) => { if (p < 0) can.add(h); }); else can.add(m.h); });
  const pos = viewPos(ld), act = activeOf(ld);
  for (let s = 0; s < 4; s++) for (let h = 0; h < 4; h++) {
    const el = $('#ldp' + s + '-' + h); if (!el) continue;
    el.style.display = act[s] ? '' : 'none';                                 // ghế trống: không có ngựa
    if (!act[s]) continue;
    const [y, x] = posXY(s, pos[s][h], h, me);
    el.style.left = pc(x); el.style.top = pc(y);
    el.classList.toggle('base', pos[s][h] < 0);
    el.classList.toggle('can', s === me && can.has(h));
    el.classList.toggle('blk', s === me && blk.has(h));
    el.classList.toggle('mv', !!view && view.s === s && view.h === h);
    el.classList.toggle('last', !view && !!ld.last && ld.last.s === s && ld.last.h === h && pos[s][h] >= 0);
  }
  $('#ldGhosts').innerHTML = moves.map((m) => {
    const [y, x] = cellXY(...cellOf(me, m.to), me);
    const c = clonePos(ld.pos), kick = applyMove(c, me, m).caps.length > 0;
    return `<button class="ldg${kick ? ' kick' : ''}" data-h="${m.h}" style="left:${pc(x)};top:${pc(y)}" aria-label="Đi tới đây"></button>`;
  }).join('');
  $('#ldStrips').innerHTML = ld.seats.map((cid, s) => {
    if (!cid) return '';
    const p = playerOf(st, cid), inLane = ld.pos[s].filter((q) => q >= LANE0).length;
    return `<div class="oqs ldst${playing && ld.turn === s ? ' turn' : ''}${p.online ? '' : ' off'}"><b><i class="lddot" style="background:${SEAT[s].c}"></i>${p.bot ? '🤖 ' : ''}${esc(p.name)}${s === me ? ' (bạn)' : ''}</b><span class="sc">🏁 ${inLane}/4</span></div>`;
  }).join('');
  const d = ld.dice, waiting = ld.stage === 'roll';
  $('#ldDice').innerHTML = (d
    ? `<div class="lddice">${dieHtml(d[0], 'd' + st.round + '-' + ld.rolls + '-0', waiting ? ' old' : '')}${dieHtml(d[1], 'd' + st.round + '-' + ld.rolls + '-1', waiting ? ' old' : '')}</div>`
    : '<div class="lddice"><div class="lddie q">?</div><div class="lddie q">?</div></div>')
    + `<div class="who">${esc(ld.note || '')}</div>`;
  $('#ldDice').classList.toggle('sp', !!d && ld.special && !waiting);
  fxDiff($('#ldDice'), 'ld', st.round);
}
export function renderLDBar(bar) {
  const st = G.st, ld = st.ld, hint = (t) => `<p class="hint center" style="margin:6px">${t}</p>`;
  if (!ld) { bar.innerHTML = ''; return; }
  if (ld.over) { bar.innerHTML = hint('🏁 Có người đã đưa đủ 4 ngựa về đích!'); return; }
  const cid = ld.seats[ld.turn], mine = cid === G.cid, p = playerOf(st, cid);
  if (G.ldView) { bar.innerHTML = hint('Ngựa đang chạy…'); return; }
  if (ld.stage === 'rolling') { bar.innerHTML = hint('Đang tung xúc xắc…'); return; }
  if (mine && ld.stage === 'roll') { bar.innerHTML = `<button class="btn big" data-act="ldroll">🎲 TUNG XÚC XẮC${ld.special ? ' TIẾP' : ''}</button>`; return; }
  if (mine && ld.stage === 'move') {
    const lm = legalMoves(ld.pos, ld.turn, ld.dice), ex = lm.some((m) => m.kind === 'exit');
    bar.innerHTML = hint((ex ? 'Chạm ngựa có viền sáng để đi, hoặc chạm ngựa trong chuồng để ra quân' : 'Chạm ngựa có viền sáng (hoặc chấm vàng) để đi')
      + (lm.blocked.length ? '<br>⛔ Ngựa bị chặn phải chờ con chắn đường đi tiếp, hoặc tung đúng số để đá (nếu là ngựa đối thủ)' : ''));
    return;
  }
  bar.innerHTML = hint('Chờ ' + esc(p.name) + (ld.stage === 'move' ? ' chọn ngựa…' : ' tung xúc xắc…'))
    + (G.role === 'host' && !p.online ? `<button class="btn big" data-act="ldskip">ĐI HỘ ${esc(p.name)} (mất kết nối)</button>` : '');
}
export function renderLobbyLD(st, host) {
  const off = st.players.some((p) => !p.online && !p.bot), n = st.players.length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Cá ngựa (chạm để xem)</summary><ol>
        <li>Chơi <b>2 đến 4 người</b>, mỗi người một màu, mỗi màu 4 ngựa (màu nào không có người thì để trống). Ai đưa đủ <b>4 ngựa về đích</b> trước thì thắng.</li>
        <li>Mỗi lượt tung <b>2 xúc xắc</b>, cộng lại rồi đi <b>một ngựa</b> theo chiều ngược kim đồng hồ.</li>
        <li><b>Số đặc biệt</b> là hai xúc xắc giống nhau (1-1, 2-2…) hoặc 1-6. Tung ra số đặc biệt thì được <b>tung tiếp</b>, kể cả khi không đi được.</li>
        <li><b>Ra quân</b> chỉ khi tung số đặc biệt: ngựa được đặt ra ô xuất phát (có ★) và đứng yên ở đó, lần tung tiếp theo mới đi. Chưa tung được số đặc biệt thì chưa ra quân được.</li>
        <li>Vòng đua có <b>56 ô</b>. Đi tới đúng ô có ngựa màu khác thì <b>đá nó về chuồng</b> (không có ô an toàn).</li>
        <li><b>Không được nhảy ngựa</b>, dù cùng màu hay khác màu. Ngựa nào nằm giữa đường là <b>chặn</b>: ngựa phía sau chỉ đi được tới sát nó, hoặc tung <b>đúng số ô</b> để đá nếu nó là ngựa màu khác. Còn không thì ngựa bị chặn phải <b>chờ</b> con chắn đường đi tiếp. Ngựa cùng màu cũng <b>không được chung ô</b>.</li>
        <li>Đường vào đích có 6 ô (số 1 đến 6). Ngựa từ vòng đua chỉ vào tới <b>ô sâu nhất còn trống</b>: tổng xúc xắc nhỏ hơn số ô còn lại thì đi đúng số đó, bằng đúng thì vào thẳng ô sâu nhất. Tổng lớn hơn thì ngựa <b>đứng yên</b> (phải đi ngựa khác), trừ khi là số đặc biệt thì được lên đúng <b>1 ô</b>.</li>
        <li>Ngựa <b>đã ở trong đường đích</b> (ô 1 đến 6) chỉ được nhích <b>từng ô một</b>, và chỉ khi tung số đặc biệt.</li>
        <li>Tung <b>số đôi</b> mà không ngựa nào đi đủ được tổng thì được đi <b>một nửa</b> (6-6: đi 6 ô). Không áp dụng cho 1-6.</li>
        <li>Thắng khi xếp kín 4 ô sâu nhất của đường đích (6, 5, 4, 3). Ván kết thúc ngay khi có người thắng.</li>
      </ol></details>
    ${colorCard(st)}
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${off || n < 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${off ? 'Có người đang mất kết nối. Chờ họ vào lại hoặc bấm ✕ để mời ra.' : (n < 2 ? 'Cần ít nhất 2 người. Mời thêm người hoặc bấm + để thêm máy.' : (n < 4 ? 'Đang có ' + n + ' người, bắt đầu luôn được (hoặc chờ thêm người cho đủ 4).' : 'Đủ 4 người rồi, bắt đầu thôi!'))}</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
export function renderOverLD(el, host) {
  const st = G.st, ld = st.ld, w = ld && ld.winner;
  if (!w) { el.hidden = true; return; }
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${p.bot ? '🤖 ' : ''}${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">🏆</div><h2>${esc(w.name)} THẮNG!</h2>
    <p class="hint"><i class="lddot" style="background:${SEAT[w.seat].c}"></i>Màu ${SEAT[w.seat].n} đưa đủ 4 ngựa về đích</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function ldDo(msg) {
  if (G.role === 'host') { if (msg.t === 'ldroll') hostLDRoll(G.cid); else if (msg.t === 'ldcolor') hostLDColor(G.cid, msg.c); else hostLDMove(G.cid, msg.h); }
  else if (G.hostConn && G.hostConn.open) { try { G.hostConn.send(msg); } catch (e) { toast('Đang mất kết nối, thử lại sau giây lát'); } }
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
export function ldHostMessage(cid, m) {
  if (m.t === 'ldroll') { hostLDRoll(cid); return true; }
  if (m.t === 'ldcolor') { hostLDColor(cid, Number(m.c)); return true; }
  if (m.t === 'ldmove') { hostLDMove(cid, Number(m.h)); return true; }
  return false;
}

registerGame({
  id: 'cangua', title: 'CÁ NGỰA', name: 'Cá ngựa', icon: '🐴', cardTitle: 'Cá ngựa', blurb: '2–4 người · tung 2 xúc xắc, đá ngựa đối thủ, ai đưa đủ 4 ngựa về đích trước thì thắng',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật và tung xúc xắc. Gửi mã phòng cho người chơi cùng (2 đến 4 người, muốn có máy thì thêm ở phòng chờ).',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rLD',
  bots: true, botTurn: ldBotTurn, botAct: ldBotAct, botDelay: () => Math.max(0, (G.ldBusy || 0) - Date.now()),
  quietActs: ['ldroll', 'ldskip'],
  hostStart: hostStartLD, onResume: ldOnResume, resetLocal: ldResetLocal, onState: ldOnState,
  renderLobby: renderLobbyLD, renderGame: () => renderLD(), renderOver: renderOverLD, renderBar: (bar) => renderLDBar(bar),
  hostMessage: ldHostMessage,
  onTap(e) {
    const st = G.st, ld = st.ld;
    if (st.game !== 'cangua' || !ld) return false;
    const el = e.target.closest('#ldBoard .ldg[data-h], #ldBoard .ldp.can, #ldBoard .ldp.blk');
    if (!el) return false;
    if (el.classList.contains('blk')) { toast('Ngựa này bị chắn đường, không nhảy qua được: chờ con chắn đi tiếp, hoặc tung đúng số để đá nếu là ngựa đối thủ'); return true; }
    ldDo({ t: 'ldmove', h: +el.dataset.h });
    return true;
  },
  actions: {
    ldroll() { ldDo({ t: 'ldroll' }); },
    ldcolor(b) { ldDo({ t: 'ldcolor', c: +b.dataset.v }); },
    ldskip() { if (G.role === 'host') hostLDSkip(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
