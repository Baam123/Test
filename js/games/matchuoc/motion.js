/* Chuyển động của bàn Mạt chược: chia bài, bốc, đánh, ăn / phỗng / khui, ù.
   Bàn được vẽ lại bằng innerHTML nên quân không giữ được danh tính giữa hai lần vẽ. Cách làm: nhớ chỗ đứng của từng quân (theo số quân),
   vẽ xong thì cho quân ở chỗ mới "bay" từ chỗ cũ tới. Hoạt ảnh đang chạy được ghi lại để gắn lại đúng thời điểm nếu bàn bị vẽ lại giữa chừng.
   Toạ độ tính theo khung #rMJ nên vẫn đúng khi bàn bị xoay 90° trên máy cầm dọc.
   Chỉ dùng thuộc tính translate / scale để không đè lên transform mà css đã đặt cho quân. */
import { animOn } from '../../core/fx.js';

const known = new Map();                 // số quân -> { x, y, w, loc }
let flights = [], timers = [];
let lastEvent = '', lastRound = null, shape = '';
let pending = null;

const HOME = '0px 0px';
const rotated = () => document.documentElement.classList.contains('mjrot');
const byId = (id) => (box) => box.querySelector(`.mjt[data-i="${id}"]`);
const nth = (sel, i) => (box) => box.querySelectorAll(sel)[i];
const locOf = (el) => (el.closest('.mjpool') ? 'river' : el.closest('.mjhand') ? 'hand' : el.closest('.mjreveal') ? 'reveal' : el.closest('.flowers') ? 'flower' : 'meld');

/* lớp hiệu ứng nằm cạnh #rMJ nên không bị xoá khi bàn vẽ lại */
function layer(box) {
  let l = box.nextElementSibling;
  if (!l || !l.classList.contains('mjfx')) { l = document.createElement('div'); l.className = 'mjfx'; box.after(l); }
  return l;
}
/* hàm đo: tâm và bề ngang của một phần tử, theo đơn vị của bàn */
function measurer(box) {
  const R = box.getBoundingClientRect(), rot = rotated();
  const s = (rot ? R.height : R.width) / box.offsetWidth || 1;
  return (el) => {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return rot ? { x: (cy - R.top) / s, y: (R.right - cx) / s, w: r.height / s } : { x: (cx - R.left) / s, y: (cy - R.top) / s, w: r.width / s };
  };
}
const delta = (from, to, lift = 0) => `${from.x - to.x}px ${from.y - to.y - lift}px`;
const half = (from, to, lift) => `${(from.x - to.x) / 2}px ${(from.y - to.y) / 2 - lift}px`;

function add(f) { flights.push({ delay: 0, fill: 'backwards', easing: 'cubic-bezier(.3,.7,.3,1)', start: performance.now(), ...f }); }
function apply(box, f) {
  const t = performance.now() - f.start, el = f.find(box);
  if (!el || t >= f.delay + f.duration) return;
  const a = el.animate(f.frames, { duration: f.duration, delay: f.delay, easing: f.easing, fill: f.fill });
  a.currentTime = t;
  if (f.raise) { const host = el.closest('.mjpool,.mjmine,.mjside,.mjtop,.mjhand'); if (host) host.style.zIndex = 5; }   // đang bay thì nổi lên trên
  if (f.down && t < f.down) {                          // còn úp mặt, tới lúc thì ngửa lên (đếm giờ bằng chính đồng hồ hoạt ảnh)
    el.classList.add('mjdown');
    el.animate([], { duration: f.down - t }).onfinish = () => el.classList.remove('mjdown');
  }
}
const later = (ms, fn) => timers.push(setTimeout(fn, ms));
/* lật một quân đang úp: ép dẹp rồi bung ra mặt ngửa */
const flip = (find, delay, hidden = true) => add({ find, delay, duration: 230, fill: 'none', easing: 'linear', down: hidden ? delay + 115 : 0,
  frames: [{ scale: '1' }, { scale: '.05 1.08', offset: .5 }, { scale: '1' }] });

/* ---------- các hiệu ứng trên lớp nổi ---------- */
function ring(box, p, big) {
  const r = document.createElement('div'); r.className = 'mjring'; r.style.left = p.x + 'px'; r.style.top = p.y + 'px'; layer(box).appendChild(r);
  r.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: `scale(${big ? 3.2 : 1.8})`, opacity: 0 }], { duration: big ? 620 : 420, easing: 'ease-out' }).onfinish = () => r.remove();
}
function shake(box, px) {
  /* rung bằng top: dùng translate thì bàn thành một lớp riêng, quân đang bay từ tay ra sẽ chui xuống dưới hàng bài */
  box.querySelector('.mjtable')?.animate([0, px, -px * .7, px * .4, 0].map((v) => ({ top: `${6 + v}px` })), { duration: 220 });
}
function land(box, id, big) {
  const el = byId(id)(box);
  if (!el || !box.offsetWidth) return;
  ring(box, measurer(box)(el), big); shake(box, big ? 5 : 3);
}
function celebrate(box, centre) {
  const l = layer(box), H = box.offsetHeight, W = box.offsetWidth;
  const rays = document.createElement('div'); rays.className = 'mjrays'; rays.style.left = centre.x + 'px'; rays.style.top = centre.y + 'px'; l.appendChild(rays);
  rays.animate([{ transform: 'rotate(0deg) scale(.4)', opacity: 0 }, { transform: 'rotate(25deg) scale(1)', opacity: 1, offset: .2 }, { transform: 'rotate(110deg) scale(1.1)', opacity: 0 }], { duration: 2600 }).onfinish = () => rays.remove();
  const colors = ['#ffd34d', '#ff6a7a', '#fff3c0', '#6fe0a8', '#f0a02c'];
  for (let i = 0; i < 60; i++) {
    const b = document.createElement('i'); b.className = 'mjbit'; b.style.left = Math.random() * W + 'px'; b.style.background = colors[i % colors.length]; l.appendChild(b);
    b.animate([{ translate: HOME, rotate: '0deg' }, { translate: `${Math.random() * 80 - 40}px ${H + 40}px`, rotate: `${Math.random() * 900 - 450}deg` }],
      { duration: 1300 + Math.random() * 1100, delay: Math.random() * 700, easing: 'cubic-bezier(.3,.3,.6,1)', fill: 'backwards' }).onfinish = () => b.remove();
  }
}

/* ---------- từng loại chuyển động ---------- */
function toss(box, id, from, to) {                 // đánh: bay vồng lên, to dần rồi đập xuống
  const r = from.w / to.w, find = byId(id);
  add({ find, duration: 580, raise: true, easing: 'cubic-bezier(.45,.2,.45,1)', frames: [
    { translate: delta(from, to), scale: String(r) }, { translate: half(from, to, 46), scale: String(Math.max(r * 1.05, 2.1)), offset: .45 },
    { translate: HOME, scale: '1.25 .78', offset: .8 }, { translate: HOME, scale: '.93 1.08', offset: .9 }, { translate: HOME, scale: '1' }] });
  later(455, () => land(box, id));
}
function meld(box, id, from, to, i) {              // ăn / phỗng / khui: ba quân gom lại
  const r = from.w / to.w;
  add({ find: byId(id), duration: 480, delay: i * 60, raise: true, frames: [
    { translate: delta(from, to), scale: String(r) }, { translate: half(from, to, 34), scale: String(Math.max(r, 1) * 1.55), offset: .5 },
    { translate: HOME, scale: '1.22 .8', offset: .85 }, { translate: HOME, scale: '1' }] });
  if (i === 0) later(420, () => land(box, id, true));
}
function fromWall(id, wall, to) {                  // bốc: quân úp trượt từ giữa bàn về rồi lật
  const find = byId(id);
  add({ find, duration: 520, raise: true, down: 395, easing: 'ease-in-out', frames: [
    { translate: delta(wall, to), scale: '.45' }, { translate: half(wall, to, 30), scale: '1.15', offset: .55 },
    { translate: '0px -8px', scale: '.05 1.12', offset: .76 }, { translate: HOME, scale: '1' }] });
}
const slide = (id, from, to) => add({ find: byId(id), duration: 250, raise: true, frames: [{ translate: delta(from, to) }, { translate: HOME }] });

/* chỗ xuất phát của quân người khác: d = 0 mình, 1 phải, 2 đối diện, 3 trái */
const SEAT = [['.mjhand'], ['.mjside.r .mjstack', '.mjside.r'], ['.mjtop .mjstrip', '.mjtop'], ['.mjside.l .mjstack', '.mjside.l']];
function seatPoint(box, at, d, w) {
  for (const sel of SEAT[d]) { const el = box.querySelector(sel); if (el) { const p = at(el); return { x: p.x, y: p.y, w }; } }
  return null;
}
const seatOfEl = (el) => (el.closest('.mjside.r') ? 1 : el.closest('.mjtop') ? 2 : el.closest('.mjside.l') ? 3 : 0);

function tileMoves(box, s, at, els, pos, wall) {
  let melded = 0;
  els.forEach((el) => {
    const id = Number(el.dataset.i), to = pos.get(id), from = known.get(id);
    if (to.loc === 'reveal') return;
    if (from && from.loc === to.loc) { if (Math.hypot(from.x - to.x, from.y - to.y) > 2) slide(id, from, to); return; }
    if (to.loc === 'river') {
      const r = s.mj.river.find((x) => x[0] === id);
      const src = from || (r && seatPoint(box, at, (r[1] - s.base + 4) % 4, to.w));
      if (src) toss(box, id, src, to);
    } else if (to.loc === 'meld') {
      const src = from || seatPoint(box, at, seatOfEl(el), to.w);
      if (src) meld(box, id, src, to, melded++);
    } else if ((to.loc === 'hand' && id === s.drawn) || to.loc === 'flower') fromWall(id, wall, to);
  });
}
function deal(box, at, pos, wall) {
  const hand = [...box.querySelectorAll('.mjhand .mjt')];
  const n = hand.length;
  hand.forEach((el, i) => {
    const id = Number(el.dataset.i), to = pos.get(id);
    add({ find: byId(id), duration: 360, delay: i * 55, raise: true, frames: [{ translate: delta(wall, to), scale: '.4' }, { translate: HOME, scale: '1' }] });
    flip(byId(id), n * 55 + 360 + i * 32);
  });
  ['.mjtop .mjstrip .mjt', '.mjside.l .mjstack i', '.mjside.r .mjstack i'].forEach((sel, k) => {
    box.querySelectorAll(sel).forEach((el, i) => add({ find: nth(sel, i), duration: 220, delay: i * 55 + 20 * (k + 1),
      frames: [{ translate: '0px -16px', opacity: 0 }, { translate: HOME, opacity: 1 }] }));
  });
}
function win(box, s, wall) {
  celebrate(box, wall);
  box.querySelectorAll('.mjreveal .mjt').forEach((el, i) => flip(byId(Number(el.dataset.i)), 300 + i * 45));
  const d = (s.mj.winner.seat - s.base + 4) % 4;
  const mine = ['.mjhand .mjt, .mjmine .mjt', '.mjside.r .mjt', '.mjtop .mjt[data-i]', '.mjside.l .mjt'][d];
  box.querySelectorAll(mine).forEach((el, i) => add({ find: byId(Number(el.dataset.i)), duration: 340, delay: 600 + i * 55, fill: 'none',
    frames: [{ translate: HOME }, { translate: '0px -12px' }, { translate: HOME }] }));
}

function run() {
  const { box, s } = pending; pending = null;
  const now = performance.now();
  flights = flights.filter((f) => now - f.start < f.delay + f.duration);
  if (!animOn()) flights = [];
  if (s.ready && box.offsetWidth) {                  // máy khách: chờ bài trên tay khớp với bàn rồi mới tính
    const at = measurer(box), sh = `${box.offsetWidth}x${box.offsetHeight}${rotated() ? 'r' : ''}`;
    const moved = sh !== shape; shape = sh;            // vừa xoay máy thì chỉ ghi nhớ chỗ mới, không cho quân bay
    const newRound = s.round !== lastRound, event = `${s.round}:${s.mj.seq}`, fresh = event !== lastEvent;
    const els = [...box.querySelectorAll('.mjt[data-i]')];
    const pos = new Map(els.map((el) => [Number(el.dataset.i), { ...at(el), loc: locOf(el) }]));
    if (newRound) { known.clear(); flights = []; }
    const dial = box.querySelector('.mjdial');
    if (animOn() && fresh && dial) {
      const wall = at(dial);
      if (newRound) { if (s.playing && !s.mj.river.length) deal(box, at, pos, wall); }
      else if (!moved) {
        tileMoves(box, s, at, els, pos, wall);
        if (s.mj.phase === 'over' && s.mj.winner) win(box, s, wall);
      }
    }
    pos.forEach((p, id) => known.set(id, p));
    lastRound = s.round; lastEvent = event;
  }
  flights.forEach((f) => apply(box, f));
}

/* gọi sau mỗi lần vẽ bàn. Đợi một nhịp để trang kịp xoay ngang (land.js) rồi mới đo */
export function animateTable(box, s) {
  const queued = pending;
  pending = { box, s };
  if (!queued) queueMicrotask(run);
}
export function resetMotion() {
  known.clear(); flights = []; lastEvent = ''; lastRound = null; shape = ''; pending && (pending.s.ready = false);
  timers.forEach(clearTimeout); timers = [];
  document.querySelector('.mjfx')?.replaceChildren();
}
