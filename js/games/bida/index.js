/* Trò Bi-a lỗ: 8 bi và 9 bi (2 người, hoặc 1 người với máy).
   Chủ phòng giữ luật và chạy mô phỏng thật cho từng cú đánh; mọi máy nhận "vị trí bi trước cú đánh + hướng + lực"
   rồi tự chạy lại đúng bộ vật lý đó để xem bi lăn (vật lý tất định nên ai cũng thấy y hệt nhau), cuối cùng khớp với kết quả chủ phòng gửi.
   Vật lý ở physics.js, luật ở rules.js, máy ở bot.js. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { animOn } from '../../core/fx.js';
import { broadcast, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { ballSprite, colorOf, oriNew, spinOri } from './ball.js';
import { chooseShot } from './bot.js';
import { aimLine, DT, FOOT_X, HEAD_X, L, makeSim, nearestPlace, POCKETS, R, shoot, step, W } from './physics.js';
import { describe, FOUL_TEXT, hintFor, illegalAim, legalFirst, newGame, onEight, playShot, whyIllegal } from './rules.js';

const TAIL = 450;                       // chờ thêm sau khi bi dừng (ms)
const PRE = 0.3, POST = 0.16;           // giây: cơ kéo lại rồi đánh tới bi; cơ mờ dần sau cú đánh
const MODE_NAME = { 8: '8 bi', 9: '9 bi' };

/* ---------- chủ phòng ---------- */
export function hostStartBI() {
  const st = G.st;
  if (st.players.some((p) => !p.online && !p.bot)) { toast('Có người đang mất kết nối. Chờ họ vào lại hoặc mời họ ra.'); return; }
  while (st.players.length < 2) { const n = st.players.length; hostAddBot(); if (st.players.length === n) break; }
  if (st.players.length !== 2) { toast('Bi-a cần đúng 2 người chơi'); return; }
  const host = st.players.find((p) => p.cid === G.cid) || st.players[0], oth = st.players.find((p) => p !== host);
  clearTimeout(G.biTimer); G.biBusy = 0;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  const mode = st.biMode === '9' ? '9' : '8', pref = st.biPref || 'h';
  const hostBreaks = pref === 'r' ? Math.random() < 0.5 : (pref === 'h') === (st.round % 2 === 1);   // ván lẻ đúng ý chủ phòng, ván chẵn đổi người phá bi
  st.bi = newGame(mode, [host.cid, oth.cid], hostBreaks ? 0 : 1);
  broadcast();
}

export function hostBIShot(cid, m) {
  const st = G.st, bi = st.bi;
  if (!bi || st.phase !== 'playing' || bi.over) return false;
  if (bi.seats[bi.turn] !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return false; }
  if (Date.now() < (G.biBusy || 0)) { toastTo(cid, 'Chờ bi lăn xong đã'); return false; }
  const who = st.players.find((x) => x.cid === cid);
  if (!(who && who.bot)) { const why = illegalAim(bi, m, bi.turn); if (why) { toastTo(cid, why); return false; } }      // người chơi không được ngắm thẳng vào bi sai (máy thì không bao giờ cố ý)
  const r = playShot(bi, { dx: m.dx, dy: m.dy, pw: m.pw, sa: m.sa, sb: m.sb, cx: m.cx, cy: m.cy });
  if (r.err) { toastTo(cid, r.err === 'place' ? 'Không đặt bi cái ở chỗ đó được' : 'Cú đánh không hợp lệ'); return false; }
  const next = r.next, ms = Math.round(next.shot.dur * 1000);
  G.biBusy = Date.now() + ms + TAIL;
  st.bi = next;
  if (next.over) { const p = st.players.find((x) => x.cid === next.seats[next.winner]); next.winInfo = { cid: next.seats[next.winner], name: p ? p.name : '?' }; }
  broadcast();
  if (next.over) { clearTimeout(G.biTimer); G.biTimer = setTimeout(biFinish, ms + TAIL + 400); }
  return true;
}
export function biFinish() {
  const st = G.st, bi = st.bi;
  if (!bi || !bi.over || st.phase !== 'playing') return;
  const p = st.players.find((x) => x.cid === bi.seats[bi.winner]);
  if (p) p.wins++;
  st.phase = 'ended';
  broadcast();
}
export function biOnResume() {
  G.biBusy = 0;
  const st = G.st, bi = st.bi;
  if (bi && st.phase === 'playing' && bi.over) biFinish();
}
export function biHostMessage(cid, m) {
  if (m.t === 'bishot') { hostBIShot(cid, m); return true; }
  return false;
}

/* ---------- máy ---------- */
export function biBotTurn(st) {
  const bi = st.bi;
  if (st.phase !== 'playing' || !bi || bi.over) return null;
  const cid = bi.seats[bi.turn];
  return st.players.some((p) => p.cid === cid && p.bot) ? cid : null;
}
export function biBotAct(cid) {
  const st = G.st, bi = st.bi;
  if (!bi || bi.over || bi.seats[bi.turn] !== cid) return;
  let inp = null;
  try { inp = chooseShot(bi, st.botLevel || 'normal'); } catch (e) { inp = null; }
  if (inp && hostBIShot(cid, inp)) return;
  const c = bi.pos[0], fb = { dx: 1, dy: 0.01, pw: 0.35 };           // dự phòng: một cú nhẹ để ván không bị kẹt
  if (bi.hand && c) { fb.cx = c[0]; fb.cy = c[1]; }
  hostBIShot(cid, fb);
}

/* ---------- phía mọi máy: nhận trạng thái, chạy lại cú đánh, âm thanh ---------- */
const playerOf = (st, cid) => st.players.find((x) => x.cid === cid) || { name: '?', online: false };
const mySeat = (bi) => (bi.seats[0] === G.cid ? 0 : bi.seats[1] === G.cid ? 1 : -1);
const nameOfSeat = (st, bi) => (s) => playerOf(st, bi.seats[s]).name;
const isMine = () => { const st = G.st, bi = st.bi; return !!bi && st.phase === 'playing' && !bi.over && !G.biAnim && bi.seats[bi.turn] === G.cid; };
const canAim = () => isMine() && !G.biWait;
const curCue = (bi) => (bi.hand && G.biCue && isMine() ? G.biCue : bi.pos[0]);

export function biOnState(st) {
  const bi = st.bi, prev = G.biSeen;
  G.biSeen = bi ? { round: st.round, n: bi.shot ? bi.shot.n : 0, turn: bi.turn } : null;
  if (!bi) { G.biAnim = null; G.lastPhase = st.phase; return; }
  const fresh = !prev || prev.round !== st.round;
  if (fresh) {
    G.biAnim = null; G.biAim = null; G.biCue = null; G.biWait = false; G.biSpin = null; G.biOri = null; G.biOriV = null; G.biWarn = '';
    if (st.phase === 'playing' && !bi.shot) Snd.sfx('rack');
  } else {
    if (bi.shot && bi.shot.n > prev.n) {
      G.biWait = false; G.biAim = null; G.biCue = null; G.biSpin = null;
      if (animOn() && !document.hidden) startAnim(bi.shot);
      else { G.biAnim = null; afterShot(); }
    } else if (bi.turn !== prev.turn) { G.biAim = null; G.biCue = null; G.biSpin = null; }
  }
  if (G.lastPhase === 'playing' && st.phase === 'ended') {
    const w = bi.winInfo;
    if (w && w.cid === G.cid) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); }
    else Snd.sfx('other');
  }
  G.lastPhase = st.phase;
}
function startAnim(shot) {
  const sim = makeSim(shot.from);
  shoot(sim, shot.dx, shot.dy, shot.pw, shot.sa || 0, shot.sb || 0);
  const now = performance.now();
  G.biAnim = { n: shot.n, shot, sim, acc: 0, last: now, t0: now, hit: false, hitT: 0, tOri: 0, evI: 0, snd: { h: -1, r: -1 } };
  loop();
}
function afterShot() {
  const st = G.st, bi = st.bi;
  if (bi && st.phase === 'playing' && !bi.over && bi.res && bi.res.foul.length) {
    toast('⚠ ' + playerOf(st, bi.seats[bi.res.by]).name + ' phạm lỗi: ' + bi.res.foul.map((f) => FOUL_TEXT[f]).join(', '));
  }
  if (bi && st.phase === 'playing' && !bi.over && bi.seats[bi.turn] === G.cid) { setTimeout(() => Snd.sfx('turn'), 150); vibrate(40); }
}
function endAnim() {
  G.biAnim = null;
  afterShot();
  refresh();
}
function loop() { if (!G.biRaf) G.biRaf = requestAnimationFrame(tick); }
function tick(ts) {
  G.biRaf = 0;
  const an = G.biAnim;
  if (!an) { if (G.biDirty) { G.biDirty = false; biDraw(); } return; }
  G.biDirty = false;
  const sim = an.sim;
  if (!an.hit) {                                                            // cơ kéo lại rồi đánh vào bi cái; bi chưa chạy
    if (ts - an.t0 < PRE * 1000 && ts - an.t0 > -1000) { biDraw(); loop(); return; }
    an.hit = true; an.hitT = ts; an.last = ts;
    Snd.sfx('cue', 0.35 + 0.65 * an.shot.pw);
  }
  let moving = true;
  if (ts - an.last > 1500) { while (step(sim) && sim.t < 30); moving = false; }     // tab bị ẩn lâu: tua nhanh tới cuối
  else {
    an.acc += Math.min(0.1, (ts - an.last) / 1000);
    while (an.acc >= DT && moving) { an.acc -= DT; moving = step(sim) && sim.t < 30; }
  }
  an.last = ts;
  for (; an.evI < sim.ev.length; an.evI++) {                                // âm thanh theo sự kiện (giới hạn tần suất), to nhỏ theo lực va chạm
    const e = sim.ev[an.evI];
    if (e.k === 'h' && e.v > 14 && sim.t - an.snd.h > 0.05) { Snd.sfx('tock', Math.min(1, e.v / 260)); an.snd.h = sim.t; }
    else if (e.k === 'r' && e.v > 22 && sim.t - an.snd.r > 0.08) { Snd.sfx('rail', Math.min(1, e.v / 220)); an.snd.r = sim.t; }
    else if (e.k === 'p') Snd.sfx('pocket');
  }
  /* bi lăn thì số và sọc lăn theo đúng vòng xoáy của vật lý (chỉ để nhìn) */
  const dts = sim.t - an.tOri;
  if (dts > 0) {
    an.tOri = sim.t;
    for (let k = 0; k < 16; k++) { const b = sim.balls[k]; if (b.on && (b.qx !== 0 || b.qy !== 0 || b.sz !== 0) && spinOri(oriAt(k), -b.qx / R, b.qy / R, -b.sz / R, dts)) G.biOriV[k]++; }
  }
  if (!moving) { endAnim(); return; }
  biDraw();
  loop();
}
export function biResetLocal() {
  clearTimeout(G.biTimer); cancelAnimationFrame(G.biRaf);
  G.biBusy = 0; G.biBuilt = null; G.biSeen = null; G.biAnim = null; G.biAim = null; G.biCue = null; G.biPow = null; G.biSpin = null; G.biOri = null; G.biOriV = null; G.biWait = false; G.biDrag = null; G.biBg = null; G.biRaf = 0; G.biStrip = null;
}
const refresh = () => { renderBI(); renderActionBar(); };

/* ---------- vẽ bàn ---------- */
const M = 9, TW = W + 2 * M, TH = L + 2 * M;                  // viền bàn 9cm; kích thước canvas theo cm
let S = 2;                                                    // số điểm ảnh trên 1cm
const sx = (y) => (M + y) * S, sy = (x) => (M + L - x) * S;    // đầu bàn (x nhỏ) nằm ở dưới màn hình
const dpr = () => Math.min(3, window.devicePixelRatio || 1);

function biFit() {
  const box = $('#rBI'), wrap = $('#biWrap'), cv = $('#biCv');
  if (!box || !wrap || !cv || !box.clientWidth) return;
  const bar = $('#rKinhBar'), barH = bar && !bar.hidden ? bar.offsetHeight : 104;
  const top = wrap.getBoundingClientRect().top;
  const availH = Math.max(280, window.innerHeight - top - barH - 10), availW = Math.max(200, box.clientWidth);
  const s = Math.min(availW / TW, availH / TH), w = Math.floor(TW * s), h = Math.floor(TH * s);
  if (cv.dataset.w === w + 'x' + h + '@' + dpr()) return;
  S = w / TW;
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  cv.width = Math.round(w * dpr()); cv.height = Math.round(h * dpr());
  cv.dataset.w = w + 'x' + h + '@' + dpr();
  G.biBg = null;
}
/* hình chữ nhật bo góc (máy cũ chưa có roundRect thì vẽ bằng arcTo) */
function rr(c, x, y, w, h, r) {
  if (c.roundRect) { c.roundRect(x, y, w, h, r); return; }
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function paintBg() {
  const w = Math.round(TW * S), h = Math.round(TH * S), d = dpr();
  const bg = document.createElement('canvas'); bg.width = Math.round(w * d); bg.height = Math.round(h * d);
  const c = bg.getContext('2d'); c.scale(d, d);
  /* gỗ viền */
  let g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#7a4a22'); g.addColorStop(0.5, '#5e3516'); g.addColorStop(1, '#4a2a12');
  c.fillStyle = g; c.beginPath(); rr(c, 0, 0, w, h, 16 * S / 2.2); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 1.2; c.beginPath(); rr(c, 0.6, 0.6, w - 1.2, h - 1.2, 16 * S / 2.2); c.stroke();
  /* băng đệm (xanh đậm) quanh vải */
  c.fillStyle = '#0d5a37'; c.beginPath(); rr(c, sx(0) - 3.4 * S, sy(L) - 3.4 * S, W * S + 6.8 * S, L * S + 6.8 * S, 5 * S); c.fill();
  /* vải */
  g = c.createRadialGradient(sx(W / 2), sy(L / 2), 10 * S, sx(W / 2), sy(L / 2), 150 * S);
  g.addColorStop(0, '#2aa468'); g.addColorStop(1, '#16794a');
  c.fillStyle = g; c.fillRect(sx(0), sy(L), W * S, L * S);
  let sd = 7; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;     // vân vải: chấm li ti cố định
  for (let i = 0; i < 1100; i++) { c.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; c.fillRect(sx(0) + rnd() * W * S, sy(L) + rnd() * L * S, 1.1, 1.1); }
  c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 1.4; c.beginPath(); rr(c, sx(0) - 3.4 * S, sy(L) - 3.4 * S, W * S + 6.8 * S, L * S + 6.8 * S, 5 * S); c.stroke();   // mép băng đệm
  c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1.2; c.strokeRect(sx(0), sy(L), W * S, L * S);
  /* đường đầu bàn, chấm đầu bàn / cuối bàn */
  c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx(0), sy(HEAD_X)); c.lineTo(sx(W), sy(HEAD_X)); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.28)';
  for (const x of [HEAD_X, FOOT_X]) { c.beginPath(); c.arc(sx(W / 2), sy(x), 0.9 * S, 0, 6.2832); c.fill(); }
  /* chấm trang trí trên gỗ */
  c.fillStyle = 'rgba(240,226,190,.75)';
  for (const k of [1, 2, 3, 5, 6, 7]) for (const y of [-M / 2 - 1.8, W + M / 2 + 1.8]) { c.beginPath(); c.arc(sx(y), sy((L * k) / 8), 0.75 * S, 0, 6.2832); c.fill(); }
  for (const k of [1, 2, 3]) for (const x of [-M / 2 - 1.8, L + M / 2 + 1.8]) { c.beginPath(); c.arc(sx((W * k) / 4), sy(x), 0.75 * S, 0, 6.2832); c.fill(); }
  /* lỗ */
  for (const P of POCKETS) {
    const px = sx(P[1]), py = sy(P[0]), r = (P[2] - 0.3) * S;
    const rg = c.createRadialGradient(px, py, r * 0.2, px, py, r);
    rg.addColorStop(0, '#000'); rg.addColorStop(0.8, '#0a0a0a'); rg.addColorStop(1, '#1c120a');
    c.fillStyle = rg; c.beginPath(); c.arc(px, py, r, 0, 6.2832); c.fill();
    c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 1.5; c.stroke();
  }
  return bg;
}
/* hướng xoay của từng bi (chỉ để vẽ); bi nào chưa lăn thì số quay mặt về phía người chơi */
function oriAt(k) {
  if (!G.biOri) { G.biOri = []; G.biOriV = []; }
  if (!G.biOri[k]) { G.biOri[k] = oriNew(); G.biOriV[k] = 0; }
  return G.biOri[k];
}
function drawBall(c, id, px, py, r, alpha = 1, sc = 1) {
  const d = dpr();
  c.save(); c.globalAlpha = alpha;
  c.fillStyle = 'rgba(0,0,0,.30)'; c.beginPath(); c.ellipse(px + r * 0.16 * sc, py + r * 0.26 * sc, r * sc, r * 0.92 * sc, 0, 0, 6.2832); c.fill();
  const sp = ballSprite(id, oriAt(id), r * d, G.biOriV[id]), w = (sp.n / d) * sc;
  c.drawImage(sp.cv, px - w / 2, py - w / 2, w, w);
  c.restore();
}
/* gậy cơ: đầu gậy cách tâm bi cái `pull` điểm ảnh, hướng ngắm (vx, vy) trên màn hình, lệch ngang `lat` (khi đánh hiệu ứng trái/phải) */
function drawCue(c, cx, cy, vx, vy, pull, lat, alpha) {
  if (alpha <= 0) return;
  const nx = -vy, ny = vx, ox = cx - vx * pull + nx * lat, oy = cy - vy * pull + ny * lat, len = 152 * S;
  const pt = (t, off) => [ox - vx * t * S + nx * off * S, oy - vy * t * S + ny * off * S];
  const wAt = (t) => 0.42 + (1.5 - 0.42) * (t / 152);                    // gậy thon dần về phía tay cầm (cm)
  const seg = (t0, t1, fill) => {
    const a = pt(t0, wAt(t0)), b = pt(t1, wAt(t1)), cc = pt(t1, -wAt(t1)), d = pt(t0, -wAt(t0));
    c.fillStyle = fill; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(cc[0], cc[1]); c.lineTo(d[0], d[1]); c.closePath(); c.fill();
  };
  c.save(); c.globalAlpha = alpha; c.lineJoin = 'round';
  c.save(); c.translate(2.5, 3.5); c.globalAlpha = alpha * 0.22; seg(0, 152, '#000'); c.restore();     // bóng đổ
  const p0 = pt(0, 0), p1 = pt(152, 0), g = c.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
  g.addColorStop(0, '#f3e4bd'); g.addColorStop(0.5, '#d9ae6a'); g.addColorStop(0.6, '#8a5427'); g.addColorStop(1, '#2a170b');
  seg(2.6, 152, g);
  seg(0.7, 2.6, '#f4f1e6');                                                // đầu nối trắng
  seg(0, 0.7, '#3f93d6');                                                  // đầu gậy xanh (phấn)
  seg(96, 98.5, '#c9a24a'); seg(99.5, 100.4, '#c9a24a');                   // vòng trang trí
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = Math.max(1, 0.28 * S);   // vệt sáng dọc thân gậy
  c.beginPath(); const h0 = pt(3, wAt(3) * 0.45), h1 = pt(150, wAt(150) * 0.45); c.moveTo(h0[0], h0[1]); c.lineTo(h1[0], h1[1]); c.stroke();
  c.restore();
}
/* quãng kéo lại của gậy (điểm ảnh) theo thời gian trước cú đánh: kéo ra, nghỉ một nhịp rồi đẩy tới */
function pullAt(k, pw) {
  const rest = R * S * 1.7 + pw * 26 * S, back = rest + 7 * S, hit = R * S * 1.03;
  if (k <= 0) return rest;
  if (k < 0.45) { const u = k / 0.45; return rest + (back - rest) * (1 - (1 - u) * (1 - u)); }
  if (k < 0.65) return back;
  const u = Math.min(1, (k - 0.65) / 0.35);
  return back - (back - hit) * u * u;
}
const toScr = (dx, dy) => [dy, -dx];                           // vector (x,y trên bàn) → vector trên màn hình
function viewPos(bi) {
  const an = G.biAnim;
  if (an) return an.sim.balls.map((b) => (b.on ? [b.x, b.y] : null));
  const pos = bi.pos.slice();
  if (bi.hand && G.biCue && isMine()) pos[0] = G.biCue;
  return pos;
}
function aimOf(bi) {
  if (G.biAim) return G.biAim;
  const cue = curCue(bi), tg = legalFirst(bi, bi.turn);
  let best = null, bd = 1e9;
  for (const t of tg) { const p = bi.pos[t]; if (!p) continue; const d = Math.hypot(p[0] - cue[0], p[1] - cue[1]); if (d < bd) { bd = d; best = p; } }
  const dx = best ? best[0] - cue[0] : 1, dy = best ? best[1] - cue[1] : 0, n = Math.hypot(dx, dy) || 1;
  G.biAim = { dx: dx / n, dy: dy / n };
  return G.biAim;
}

/* cảnh báo "sẽ chạm sai bi" đang hiện trên thanh dưới; đổi thì vẽ lại thanh (khoá nút ĐÁNH, báo lý do) */
function setWarn(w) { if ((G.biWarn || '') !== w) { G.biWarn = w; renderActionBar(); } }
export function biDraw() {
  const st = G.st, bi = st.bi, cv = $('#biCv');
  if (!bi || !cv || !cv.width) return;
  if (!G.biBg) G.biBg = paintBg();
  const d = dpr(), c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.drawImage(G.biBg, 0, 0);
  c.setTransform(d, 0, 0, d, 0, 0);
  const mine = isMine(), pos = viewPos(bi), r = R * S;
  let warn = '';
  /* khu đặt bi cái */
  if (mine && bi.hand === 'kitchen') { c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(sx(0), sy(HEAD_X), W * S, HEAD_X * S); }
  /* bi rơi lỗ: thu nhỏ dần */
  const an = G.biAnim;
  if (an) for (const p of an.sim.potted) { const k = (an.sim.t - p.t) / 0.22; if (k < 1) { const P = POCKETS[p.pocket]; drawBall(c, p.id, sx(P[1]), sy(P[0]), r, 1 - k, 1 - 0.6 * k); } }
  /* cú đánh đang diễn ra: cơ kéo lại, đẩy tới, mờ dần */
  if (an && an.shot.from[0]) {
    const cu0 = an.shot.from[0], [vx, vy] = toScr(an.shot.dx, an.shot.dy), now = performance.now();
    const k = an.hit ? 1 : (now - an.t0) / (PRE * 1000), lat = (an.shot.sa || 0) * 0.5 * R * S;
    drawCue(c, sx(cu0[1]), sy(cu0[0]), vx, vy, an.hit ? R * S * 1.03 : pullAt(k, an.shot.pw), lat, an.hit ? 1 - (now - an.hitT) / (POST * 1000) : 1);
  }
  /* đường ngắm và gậy */
  if (mine && pos[0]) {
    const a = aimOf(bi), cu = pos[0], cx = sx(cu[1]), cy = sy(cu[0]), pw = (G.biPow == null ? 0.5 : G.biPow), sp = G.biSpin || { a: 0, b: 0 };
    const ln = aimLine(pos, a.dx, a.dy);
    const bad = ln && ln.hit >= 0 ? whyIllegal(bi, bi.turn, ln.hit) : '';       // sắp chạm sai bi trước: đường ngắm chuyển đỏ, không được đánh
    warn = bad;
    if (ln) {
      const ex = sx(cu[1] + a.dy * ln.t), ey = sy(cu[0] + a.dx * ln.t), lc = bad ? 'rgba(255,92,80,.95)' : 'rgba(255,255,255,.9)';
      c.save(); c.setLineDash([7, 5]); c.lineWidth = 1.6; c.strokeStyle = lc; c.beginPath(); c.moveTo(cx, cy); c.lineTo(ex, ey); c.stroke(); c.restore();
      c.lineWidth = 1.6; c.strokeStyle = bad ? 'rgba(255,92,80,.95)' : 'rgba(255,255,255,.95)'; c.beginPath(); c.arc(ex, ey, r, 0, 6.2832); c.stroke();
      if (bad) {
        const op = pos[ln.hit], bx = sx(op[1]), by = sy(op[0]), q = r * 0.75;
        c.save(); c.lineCap = 'round';
        for (const [col, w] of [['rgba(0,0,0,.6)', 5.5], ['#ff5a4f', 3]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(bx - q, by - q); c.lineTo(bx + q, by + q); c.moveTo(bx + q, by - q); c.lineTo(bx - q, by + q); c.stroke(); }
        c.restore();
      } else if (ln.hit >= 0) {
        const op = pos[ln.hit];
        /* lỗ mà bi đích đang hướng tới (nếu đúng miệng lỗ) thì sáng lên */
        let hp = null, hd = 1e9;
        for (const P of POCKETS) { const wx = P[0] - op[0], wy = P[1] - op[1], pr = wx * ln.ox + wy * ln.oy; if (pr <= 0) continue; const perp = Math.abs(wx * ln.oy - wy * ln.ox); if (perp < P[2] - 0.25 * R && pr < hd) { hd = pr; hp = P; } }
        if (hp) {
          const gx = sx(hp[1]), gy = sy(hp[0]);
          c.save(); c.shadowColor = 'rgba(255,214,80,.95)'; c.shadowBlur = 10; c.lineWidth = 2.4; c.strokeStyle = 'rgba(255,214,80,.95)'; c.beginPath(); c.arc(gx, gy, (hp[2] + 1.2) * S, 0, 6.2832); c.stroke(); c.restore();
        }
        c.lineWidth = 2.2; c.strokeStyle = 'rgba(255,214,80,.95)'; c.beginPath(); c.moveTo(sx(op[1]), sy(op[0])); c.lineTo(sx(op[1] + ln.oy * 34), sy(op[0] + ln.ox * 34)); c.stroke();
        c.lineWidth = 1.6; c.strokeStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(ex, ey); c.lineTo(sx(ln.gy + ln.ty * 16), sy(ln.gx + ln.tx * 16)); c.stroke();
      } else {                                                           // chạm băng: vẽ thêm đoạn nảy lại
        let rdx = a.dx, rdy = a.dy;
        if (ln.gx <= R + 1e-6 || ln.gx >= L - R - 1e-6) rdx = -rdx;
        if (ln.gy <= R + 1e-6 || ln.gy >= W - R - 1e-6) rdy = -rdy;
        const tmp = pos.slice(); tmp[0] = [ln.gx, ln.gy];
        const l2 = aimLine(tmp, rdx, rdy);
        if (l2 && !(Math.abs(sp.a) > 0.15)) { const tt = Math.min(l2.t, 70); c.lineWidth = 1.4; c.strokeStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.moveTo(ex, ey); c.lineTo(sx(ln.gy + rdy * tt), sy(ln.gx + rdx * tt)); c.stroke(); }
      }
    }
    /* gậy */
    const [vx, vy] = toScr(a.dx, a.dy);
    drawCue(c, cx, cy, vx, vy, pullAt(0, pw), sp.a * 0.5 * R * S, 1);
  }
  setWarn(mine && pos[0] ? warn : '');
  /* các bi */
  for (let k = 15; k >= 0; k--) { const p = pos[k]; if (p) drawBall(c, k, sx(p[1]), sy(p[0]), r); }
  /* viền nhắc "kéo bi cái" khi được cầm bi */
  if (mine && bi.hand && pos[0]) {
    c.strokeStyle = 'rgba(255,214,80,.95)'; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(sx(pos[0][1]), sy(pos[0][0]), r * 1.55, 0, 6.2832); c.stroke(); c.setLineDash([]);
  }
}

/* ---------- chạm để ngắm / kéo bi cái ---------- */
function logical(e) {
  const cv = $('#biCv'), b = cv.getBoundingClientRect();
  const px = (e.clientX - b.left) * (cv.clientWidth / b.width), py = (e.clientY - b.top) * (cv.clientHeight / b.height);
  return [L + M - py / S, px / S - M];
}
const aimAngle = (a) => Math.atan2(-a.dx, a.dy);                          // hướng ngắm trên màn hình (rad)
const aimFromAngle = (th) => ({ dx: -Math.sin(th), dy: Math.cos(th) });
const wrapPi = (x) => (x > Math.PI ? x - 2 * Math.PI : x < -Math.PI ? x + 2 * Math.PI : x);
function aimAt(bi, p) {
  const cu = curCue(bi), dx = p[0] - cu[0], dy = p[1] - cu[1], n = Math.hypot(dx, dy);
  if (n > R * 1.2) G.biAim = { dx: dx / n, dy: dy / n };
}
function dragMove(p, e) {
  const bi = G.st.bi, dr = G.biDrag; if (!bi || !dr) return;
  if (dr.mode === 'cue') {
    const np = nearestPlace(bi.pos, p[0], p[1], bi.hand);
    if (np) G.biCue = np;
  } else if (!dr.rel) aimAt(bi, p);
  else {
    /* kéo quanh bi cái: xoay ngắm đúng bằng góc ngón tay đã quay (ngón càng xa bi cái càng mịn, và ngón tay không che đường ngắm) */
    const cu = curCue(bi), b = $('#biCv').getBoundingClientRect(), k = $('#biCv').clientWidth / b.width;
    const fx = (e.clientX - b.left) * k - sx(cu[1]), fy = (e.clientY - b.top) * k - sy(cu[0]);
    if (Math.hypot(fx, fy) > 18) G.biAim = aimFromAngle(dr.a0 + wrapPi(Math.atan2(fy, fx) - dr.f0));
  }
  biDraw();
}
function bindCanvas() {
  const cv = $('#biCv'); if (!cv) return;
  cv.addEventListener('pointerdown', (e) => {
    if (!canAim()) return;
    const bi = G.st.bi, p = logical(e), cu = curCue(bi);
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    if (bi.hand && Math.hypot(p[0] - cu[0], p[1] - cu[1]) <= 4.2 * R) G.biDrag = { mode: 'cue' };
    else {
      const b = cv.getBoundingClientRect(), k = cv.clientWidth / b.width;
      const fx = (e.clientX - b.left) * k - sx(cu[1]), fy = (e.clientY - b.top) * k - sy(cu[0]), far = Math.hypot(fx, fy) > 34;
      G.biDrag = { mode: 'aim', rel: far, a0: aimAngle(aimOf(bi)), f0: Math.atan2(fy, fx), x0: e.clientX, y0: e.clientY, t0: Date.now(), moved: false, p0: p };
      if (!far) aimAt(bi, p);                                                  // chạm sát bi cái: ngắm thẳng về phía ngón tay như cũ
    }
    dragMove(p, e); e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    const dr = G.biDrag; if (!dr) return;
    if (dr.mode === 'aim' && !dr.moved && Math.hypot(e.clientX - dr.x0, e.clientY - dr.y0) > 7) dr.moved = true;
    dragMove(logical(e), e); e.preventDefault();
  });
  const end = (e) => {
    const dr = G.biDrag; G.biDrag = null;
    if (dr && dr.mode === 'aim' && dr.rel && !dr.moved && Date.now() - dr.t0 < 350 && G.st.bi && canAim()) { aimAt(G.st.bi, dr.p0); biDraw(); }   // chạm nhanh một điểm: ngắm thẳng vào điểm đó
  };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', () => { G.biDrag = null; });
}
/* nút tinh chỉnh góc ◀ ▶ (giữ để xoay liên tục) và thanh lực */
function nudge(dir) {
  const bi = G.st.bi; if (!bi || !canAim()) return;
  const a = aimOf(bi), th = dir * 0.0026, [sxv, syv] = toScr(a.dx, a.dy);
  const nx = sxv * Math.cos(th) - syv * Math.sin(th), ny = sxv * Math.sin(th) + syv * Math.cos(th);
  G.biAim = { dx: -ny, dy: nx };
  biDraw();
}
let holdT = 0, holdI = 0;
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.bifine'); if (!b || b.disabled) return;
  const dir = Number(b.dataset.hold); nudge(dir);
  clearTimeout(holdT); clearInterval(holdI);
  holdT = setTimeout(() => { holdI = setInterval(() => nudge(dir), 40); }, 350);
});
['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => document.addEventListener(t, () => { clearTimeout(holdT); clearInterval(holdI); }, true));
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'biPow') { G.biPow = Number(e.target.value) / 100; const t = $('#biPct'); if (t) t.textContent = e.target.value + '%'; biDraw(); }
});

/* ---------- chọn điểm đánh vào bi cái (cao / thấp / trái / phải) ---------- */
const SPIN_LIM = 0.72;                                        // vòng giới hạn vẽ trên hình bi cái (đánh quá mép dễ trượt cơ)
let spinM = null, spinDrag = false;
function spinText(sp) {
  const a = sp.a, b = sp.b;
  if (Math.hypot(a, b) < 0.12) return 'Đánh giữa bi: bi đi thẳng. Đánh gần thì bi cái đứng lại, đánh xa thì chạy theo một chút.';
  const t = [];
  if (b > 0.2) t.push(b > 0.65 ? 'cao nhiều: bi cái chạy theo mạnh sau va chạm' : 'cao: bi cái chạy theo sau va chạm');
  if (b < -0.2) t.push(b < -0.65 ? 'thấp nhiều: bi cái kéo lùi mạnh sau va chạm' : 'thấp: bi cái kéo lùi sau va chạm');
  if (a > 0.2) t.push('lệch phải: bi nảy băng lệch góc đi');
  if (a < -0.2) t.push('lệch trái: bi nảy băng lệch góc đi');
  return 'Đánh ' + t.join('; ') + '.';
}
function paintSpinOne(cv) {
  if (!cv) return;
  const css = cv.clientWidth, d = dpr(); if (!css) return;
  const need = Math.round(css * d); if (cv.width !== need) { cv.width = need; cv.height = need; }
  const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, css, css);
  if (!spinM) { spinM = oriNew(); spinOri(spinM, 0.55, 0.7, 0.25, 1); }
  const r = css / 2 - 1.5, cx = css / 2, big = css > 80, sp = G.biSpin || { a: 0, b: 0 };
  const bs = ballSprite(0, spinM, r * d, 1, 'w'), w = bs.n / d;
  c.drawImage(bs.cv, cx - w / 2, cx - w / 2, w, w);
  c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); c.arc(cx, cx, r * SPIN_LIM, 0, 6.2832); c.stroke(); c.setLineDash([]);
  if (big) { c.beginPath(); c.moveTo(cx - r * SPIN_LIM, cx); c.lineTo(cx + r * SPIN_LIM, cx); c.moveTo(cx, cx - r * SPIN_LIM); c.lineTo(cx, cx + r * SPIN_LIM); c.stroke(); }
  const px = cx + sp.a * SPIN_LIM * r, py = cx - sp.b * SPIN_LIM * r;
  c.fillStyle = '#e23b3b'; c.strokeStyle = '#fff'; c.lineWidth = big ? 2 : 1.4; c.beginPath(); c.arc(px, py, big ? r * 0.11 : r * 0.17, 0, 6.2832); c.fill(); c.stroke();
}
function paintSpin() {
  paintSpinOne($('#biSpinCv')); paintSpinOne($('#biPopCv'));
  const t = $('#biPopTxt'); if (t) t.textContent = spinText(G.biSpin || { a: 0, b: 0 });
  const btn = $('#biSpinBtn'); if (btn) btn.classList.toggle('set', !!G.biSpin && Math.hypot(G.biSpin.a, G.biSpin.b) >= 0.12);
}
function spinPick(e) {
  const cv = $('#biPopCv'); if (!cv) return;
  const b = cv.getBoundingClientRect();
  let x = (((e.clientX - b.left) / b.width) * 2 - 1) / SPIN_LIM, y = -(((e.clientY - b.top) / b.height) * 2 - 1) / SPIN_LIM;
  const rr = Math.hypot(x, y); if (rr > 1) { x /= rr; y /= rr; }
  if (rr < 0.08) { x = 0; y = 0; }                             // gần tâm thì hút về giữa
  G.biSpin = { a: Math.round(x * 100) / 100, b: Math.round(y * 100) / 100 };
  paintSpin(); biDraw();
}
document.addEventListener('pointerdown', (e) => {
  const cv = e.target.closest && e.target.closest('#biPopCv'); if (!cv || !canAim()) return;
  spinDrag = true; try { cv.setPointerCapture(e.pointerId); } catch (er) {}
  spinPick(e); e.preventDefault();
});
document.addEventListener('pointermove', (e) => { if (spinDrag) { spinPick(e); e.preventDefault(); } });
['pointerup', 'pointercancel'].forEach((t) => document.addEventListener(t, () => { spinDrag = false; }));
window.addEventListener('resize', () => { if ($('#biCv')) { biFit(); biDraw(); } });
if (typeof ResizeObserver !== 'undefined') { const bar = $('#rKinhBar'); if (bar) new ResizeObserver(() => { if ($('#biCv') && !$('#rBI').hidden) { biFit(); biDraw(); } }).observe(bar); }

function biShoot() {
  const st = G.st, bi = st.bi;
  if (!bi || !canAim()) return;
  const a = aimOf(bi), sp = G.biSpin || { a: 0, b: 0 }, msg = { t: 'bishot', dx: a.dx, dy: a.dy, pw: G.biPow == null ? 0.5 : G.biPow, sa: sp.a, sb: sp.b };
  if (bi.hand) { const c = curCue(bi); msg.cx = c[0]; msg.cy = c[1]; }
  const why = illegalAim(bi, msg);
  if (why) { toast(why); Snd.sfx('err'); vibrate(30); return; }                       // đang ngắm vào bi sai: không cho đánh
  G.biWait = true;
  clearTimeout(G.biWaitT); G.biWaitT = setTimeout(() => { if (G.biWait) { G.biWait = false; refresh(); } }, 3500);
  biDo(msg);
  refresh();
}
function biDo(msg) {
  if (G.role === 'host') {
    if (msg.t === 'bishot' && !hostBIShot(G.cid, msg)) { G.biWait = false; }
  } else if (G.hostConn && G.hostConn.open) { try { G.hostConn.send(msg); } catch (e) { G.biWait = false; toast('Đang mất kết nối, thử lại sau giây lát'); } }
  else { G.biWait = false; toast('Đang mất kết nối, thử lại sau giây lát'); }
}

/* ---------- giao diện ---------- */
function dotsHtml(ids, on) {
  return ids.map((k) => `<i class="bid${k > 8 ? ' t' : ''}${on.has(k) ? '' : ' out'}" style="--c:${colorOf(k)}">${k}</i>`).join('');
}
function stripsHtml(st, bi) {
  const an = G.biAnim, pos = an ? an.shot.from : bi.pos, turn = an ? an.shot.by : bi.turn;
  const on = new Set(); for (let k = 1; k < 16; k++) if (pos[k]) on.add(k);
  const view = Object.assign({}, bi, { pos });
  const me = mySeat(bi) < 0 ? 0 : mySeat(bi), order = [me, 1 - me], playing = st.phase === 'playing' && !bi.over;
  const cards = order.map((s) => {
    const p = playerOf(st, bi.seats[s]), g = bi.group[s];
    let sub = '';
    if (bi.mode === '8') {
      if (!g) sub = '<span class="bisub">Chưa chia nhóm</span>';
      else {
        const ids = g === 's' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
        sub = `<span class="bidots">${dotsHtml(ids, on)}${onEight(view, s) ? dotsHtml([8], on) : ''}</span>`;
      }
    }
    return `<div class="bis${playing && turn === s ? ' turn' : ''}${p.online ? '' : ' off'}"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${bi.seats[s] === G.cid ? ' (bạn)' : ''}</b>${sub}</div>`;
  }).join('');
  let tray = '';
  if (bi.mode === '9') {
    let low = 0; for (let k = 1; k < 10; k++) if (on.has(k)) { low = k; break; }
    tray = `<div class="bitray">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<i class="bid${on.has(k) ? '' : ' out'}${k === low ? ' nx' : ''}" style="--c:${colorOf(k)}">${k}</i>`).join('')}</div>`;
  }
  return `<div class="bist">${cards}</div>${tray}`;
}
function msgText(st, bi) {
  if (G.biAnim) return '';
  const nm = nameOfSeat(st, bi);
  if (!bi.res) return `${esc(nm(bi.turn))} phá bi: đặt bi cái sau vạch rồi đánh`;
  return esc(describe(bi, nm));
}
function skeleton() {
  return `<div id="biStrips"></div><div class="bimsg" id="biMsg"></div><div class="biwrap" id="biWrap"><canvas id="biCv"></canvas></div>`;
}
export function renderBI() {
  const st = G.st, bi = st.bi, box = $('#rBI');
  if (!bi) { box.innerHTML = ''; G.biBuilt = null; return; }
  const key = st.round + ':' + bi.mode;
  if (G.biBuilt !== key || !$('#biCv')) { box.innerHTML = skeleton(); G.biBuilt = key; G.biBg = null; G.biStrip = null; bindCanvas(); }
  const sh = stripsHtml(st, bi);
  if (G.biStrip !== sh) { G.biStrip = sh; $('#biStrips').innerHTML = sh; }
  $('#biMsg').innerHTML = msgText(st, bi); $('#biMsg').className = 'bimsg' + (bi.res && bi.res.foul.length && !G.biAnim ? ' foul' : '');
  biFit(); biDraw();
}

export function resultText(st) {
  const bi = st.bi; if (!bi || !bi.over) return '';
  const nm = nameOfSeat(st, bi);
  return describe(bi, nm);
}
const BAR_HTML = `<div class="bibar"><div class="bipop" id="biPop" hidden>
    <canvas id="biPopCv" class="bipopcv" aria-label="Chọn điểm đánh vào bi cái"></canvas>
    <p class="bipoptxt" id="biPopTxt"></p>
    <div class="bipopbtn"><button class="ghostbtn" data-act="bispinreset">Về giữa</button><button class="btn" data-act="bispinclose">Xong</button></div></div>
  <p class="bihint" id="biHint"></p>
  <div class="bictl">
  <button class="bispinbtn" id="biSpinBtn" data-act="bispin" aria-label="Chọn điểm đánh vào bi cái (xoáy)"><canvas id="biSpinCv"></canvas><small>xoáy</small></button>
  <button class="bifine" data-hold="-1" aria-label="Xoay ngắm sang trái">◀</button>
  <input id="biPow" class="bipow" type="range" min="1" max="100" value="50" aria-label="Lực đánh">
  <button class="bifine" data-hold="1" aria-label="Xoay ngắm sang phải">▶</button>
  <button class="btn" data-act="bishoot" id="biGo"><span>ĐÁNH</span><small id="biPct">50%</small></button></div></div>`;
export function renderBIBar(bar) {
  const st = G.st, bi = st.bi;
  if (!bi) { bar.innerHTML = ''; return; }
  /* Dựng lại thanh nút nếu thiếu nút ĐÁNH. Không dựa vào cờ nhớ "đã dựng": sau ván trước, khung chung (room.js) ghi đè thanh
     bằng nút VÁN MỚI, nên cờ cũ vẫn báo đã dựng và ván sau chỉ còn mỗi nút VÁN MỚI, không đánh được. */
  if (!bar.querySelector('#biGo')) bar.innerHTML = BAR_HTML;
  const mine = isMine(), ready = mine && !G.biWait, nm = nameOfSeat(st, bi);
  let line;
  if (bi.over && !G.biAnim) line = '🏁 ' + esc(resultText(st));
  else if (G.biAnim) line = 'Bi đang lăn…';
  else if (G.biWait) line = 'Đang đánh…';
  else if (mine) {
    const h = hintFor(bi);
    if (G.biWarn) line = `<b class="biwarn">⚠ ${esc(G.biWarn)}</b><small>Xoay ngắm sang hướng khác mới đánh được</small>`;
    const hd = bi.hand ? (bi.hand === 'kitchen' ? 'kéo bi cái để đặt sau vạch' : 'được cầm bi: kéo bi cái đặt chỗ nào cũng được') : '';
    if (!G.biWarn) line = `<b>Tới lượt bạn</b>${hd || h ? '<small>' + esc(hd) + (hd && h ? ' · ' : '') + esc(h) + '</small>' : ''}`;
  } else {
    const p = playerOf(st, bi.seats[bi.turn]);
    line = 'Chờ ' + esc(nm(bi.turn)) + (p.bot ? ' suy nghĩ…' : ' đánh…');
  }
  const hint = $('#biHint'); if (hint && hint.dataset.h !== line) { hint.dataset.h = line; hint.innerHTML = line; }
  bar.querySelectorAll('.bifine,#biGo,#biSpinBtn').forEach((b) => { b.disabled = !ready; });
  const go = $('#biGo'); if (go) go.disabled = !ready || !!G.biWarn;
  const pop = $('#biPop'); if (pop && !ready) pop.hidden = true;
  const pw = $('#biPow'); if (pw) { pw.disabled = !ready; const v = String(Math.round((G.biPow == null ? 0.5 : G.biPow) * 100)); if (pw.value !== v && document.activeElement !== pw) pw.value = v; const t = $('#biPct'); if (t) t.textContent = v + '%'; }
  paintSpin();
}
export function renderLobbyBI(st, host) {
  const off = st.players.some((p) => !p.online && !p.bot), n = st.players.length, mode = st.biMode === '9' ? '9' : '8', pref = st.biPref || 'h';
  const rules8 = `<ol>
      <li>15 bi: 7 bi trơn (1–7), 7 bi sọc (9–15) và bi 8. Sau cú phá bi, ai bỏ xuống lỗ trước một bi thì nhận nhóm bi đó (trơn hoặc sọc).</li>
      <li>Bỏ xuống bi của nhóm mình thì được đánh tiếp, không thì mất lượt. Mỗi cú phải chạm bi của nhóm mình trước (không chạm bi 8 trước).</li>
      <li>Hết bi nhóm mình thì đánh bi 8: bỏ bi 8 xuống lỗ là thắng. Bỏ bi 8 xuống quá sớm, hoặc xuống cùng lúc phạm lỗi, là thua.</li>
      <li>Bi 8 xuống lỗ ngay cú phá bi: xếp lại bi, người phá đánh lại. Không cần gọi lỗ.</li></ol>`;
  const rules9 = `<ol>
      <li>9 bi (số 1–9) xếp hình thoi, bi 1 ở đầu, bi 9 ở giữa. Mỗi cú phải chạm bi số nhỏ nhất đang có trên bàn trước.</li>
      <li>Bỏ xuống bi nào cũng được đánh tiếp. Ai bỏ bi 9 xuống lỗ mà không phạm lỗi (kể cả đánh gián tiếp qua bi khác, kể cả cú phá bi) là thắng.</li>
      <li>Bi 9 xuống lúc phạm lỗi thì được đặt lại ở đầu tam giác. Không cần gọi lỗ.</li></ol>`;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Bi-a ${MODE_NAME[mode]} (chạm để xem)</summary>${mode === '9' ? rules9 : rules8}
      <ol start="9"><li>Phạm lỗi gồm: bi cái rơi lỗ, không chạm bi nào, chạm sai bi trước, hoặc sau khi chạm không có bi nào xuống lỗ hay chạm băng. Phạm lỗi thì đối thủ được cầm bi cái và đặt ở bất cứ đâu. Trong game này, nếu đường ngắm đang chạm thẳng vào bi sai (ví dụ bạn là bi sọc mà ngắm vào bi trơn) thì đường ngắm chuyển đỏ, có dấu ✕ trên bi đó và nút ĐÁNH bị khoá cho tới khi bạn xoay sang hướng hợp lệ.</li>
      <li>Cách đánh: kéo ngón tay quanh bi cái để xoay ngắm (ngón càng xa bi cái thì xoay càng mịn, ngón tay cũng không che đường ngắm), chạm nhanh một điểm để ngắm thẳng vào đó, nút ◀ ▶ để chỉnh nhẹ. Kéo thanh trượt để chọn lực rồi bấm ĐÁNH. Được cầm bi thì kéo bi cái sang chỗ muốn đặt.</li>
      <li>Xoáy: chạm vào hình bi cái nhỏ cạnh thanh lực để chọn điểm cơ chạm. Đánh cao thì bi cái chạy theo sau va chạm, đánh thấp thì kéo lùi, đánh lệch trái/phải thì bi nảy băng lệch góc đi. Mỗi cú đều trở về đánh giữa bi.</li></ol></details>
    ${host ? `<div class="card"><h3>Kiểu chơi</h3>
      <div class="segs"><button class="seg${mode === '8' ? ' on' : ''}" data-act="bimode" data-v="8">8 bi</button><button class="seg${mode === '9' ? ' on' : ''}" data-act="bimode" data-v="9">9 bi</button></div>
      <h3 style="margin-top:14px">Ai phá bi trước</h3>
      <div class="segs"><button class="seg${pref === 'h' ? ' on' : ''}" data-act="bipref" data-v="h">Chủ phòng</button><button class="seg${pref === 'o' ? ' on' : ''}" data-act="bipref" data-v="o">Đối thủ</button><button class="seg${pref === 'r' ? ' on' : ''}" data-act="bipref" data-v="r">Ngẫu nhiên</button></div>
      <p class="hint" style="margin-bottom:0">${pref === 'r' ? 'Mỗi ván bốc thăm lại.' : 'Ván đầu theo lựa chọn này, các ván sau hai bên đổi nhau phá bi.'}</p></div>`
    : `<div class="card"><h3>Kiểu chơi: ${MODE_NAME[mode]}</h3><p class="hint" style="margin-bottom:0">Chủ phòng chọn kiểu chơi và người phá bi.</p></div>`}
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${off ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${off ? 'Có người đang mất kết nối. Chờ họ vào lại hoặc bấm ✕ để mời ra.' : (n < 2 ? 'Chưa có ai khác: máy sẽ ngồi chơi cùng bạn.' : 'Đủ 2 người rồi, bắt đầu thôi!')}</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
export function renderOverBI(el, host) {
  const st = G.st, bi = st.bi;
  if (!bi || !bi.over) { el.hidden = true; return; }
  const w = bi.winInfo, total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${p.bot ? '🤖 ' : ''}${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">🏆</div><h2>${w ? esc(w.name) + ' THẮNG!' : 'KẾT THÚC'}</h2>
    <p class="hint">${esc(resultText(st))}</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}

registerGame({
  id: 'bida', title: 'BI-A', name: 'Bi-a', icon: '🎱', cardTitle: 'Bi-a', blurb: '8 bi hoặc 9 bi · kéo để ngắm, chọn lực rồi đánh · chơi với bạn hoặc với máy',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật. Gửi mã phòng cho người chơi cùng (2 người).',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rBI', quietActs: ['bishoot'],
  bots: true, botTurn: biBotTurn, botAct: biBotAct, botDelay: () => Math.max(0, (G.biBusy || 0) - Date.now()) + (G.st.bi && G.st.bi.res && G.st.bi.res.foul.length ? 2200 : 0),
  hostStart: hostStartBI, onResume: biOnResume, resetLocal: biResetLocal, onState: biOnState,
  renderLobby: renderLobbyBI, renderGame: () => renderBI(), renderOver: renderOverBI, renderBar: (bar) => renderBIBar(bar),
  hostMessage: biHostMessage,
  actions: {
    bishoot() { biShoot(); },
    bispin() { const pop = $('#biPop'); if (!pop || !canAim()) return; pop.hidden = !pop.hidden; paintSpin(); },
    bispinreset() { G.biSpin = null; paintSpin(); biDraw(); },
    bispinclose() { const pop = $('#biPop'); if (pop) pop.hidden = true; },
    bimode(b) { if (G.role === 'host') { G.st.biMode = b.dataset.v === '9' ? '9' : '8'; broadcast(); } },
    bipref(b) { if (G.role === 'host') { G.st.biPref = b.dataset.v; broadcast(); } },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
