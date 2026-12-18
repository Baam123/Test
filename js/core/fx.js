/* Hoạt ảnh dùng chung.
   Các trò vẽ lại bằng innerHTML nên phần tử không giữ được danh tính. Cách làm ở đây:
   - phần tử cần hoạt ảnh gắn data-k="khoá"; fxDiff so khoá với lần vẽ trước, khoá mới thì thêm lớp fx-*
   - ván mới (round đổi) thì chia bài lần lượt (fx-deal); lần vẽ đầu tiên của phòng thì không diễn
   - vẽ lại giữa chừng không làm hoạt ảnh đang chạy bị đứt (áp lại với độ trễ âm)
   - số có data-n="khoá" sẽ chạy đếm từ giá trị cũ lên giá trị mới
   Tắt được trong Cài đặt (G.set.anim) và tự tắt khi hệ thống bật "giảm chuyển động". */
import { G } from './state.js';

const reduced = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
export const animOn = () => G.set.anim !== false && !reduced();
export function applyAnim() { document.documentElement.setAttribute('data-anim', animOn() ? 'on' : 'off'); }

const DUR = { pop: 420, deal: 520, flip: 560, fly: 520, drop: 360, roll: 1000 };
const seen = {};     // scope -> { round, keys:Set, run:Map(key -> {t,cls,d}) }

/* Đang ở phòng chờ: ván sắp bắt đầu nên lần vẽ đầu của ván được chia bài (khác với vào giữa ván thì không diễn) */
let armed = false;
export function fxArm() { armed = true; }
export function fxReset(scope) { if (scope) delete seen[scope]; else Object.keys(seen).forEach((k) => delete seen[k]); }

export function fxDiff(root, scope, round = '') {
  if (!root) return;
  const els = Array.from(root.querySelectorAll('[data-k]'));
  let prev = seen[scope];
  if (!prev && armed) prev = { round: null, keys: new Set(), run: new Map() };
  armed = false;
  const cur = { round, keys: new Set(els.map((e) => e.dataset.k)), run: new Map() };
  seen[scope] = cur;
  if (!prev || !animOn()) return;
  const now = performance.now();
  const fresh = prev.round !== round;
  let n = 0;
  els.forEach((e) => {
    const k = e.dataset.k, was = prev.run.get(k);
    if (was && now - was.t < was.dur) {                     // đang diễn dở: tiếp tục
      e.classList.add(was.cls); e.style.setProperty('--d', (was.d - (now - was.t)) + 'ms');
      cur.run.set(k, was); return;
    }
    if (!fresh && prev.keys.has(k)) return;                 // đã có từ trước
    const kind = fresh ? 'deal' : (e.dataset.fx || 'pop');
    const d = fresh ? n++ * 70 : (n++ * 90);
    const cls = 'fx-' + kind;
    e.classList.add(cls); e.style.setProperty('--d', d + 'ms');
    cur.run.set(k, { t: now, cls, d, dur: (DUR[kind] || 500) + d });
  });
}

/* ---- số chạy ---- */
const nums = {};     // khoá -> { shown, target, raf }
export function fxNums(root, scope = '') {
  if (!root) return;
  root.querySelectorAll('[data-n]').forEach((el) => {
    const key = scope + el.dataset.n, to = Number(el.textContent.replace(/[^\d-]/g, ''));
    if (!isFinite(to)) return;
    const s = nums[key];
    if (!s) { nums[key] = { shown: to, target: to, raf: 0 }; return; }
    if (!animOn()) { s.shown = s.target = to; return; }
    if (s.target === to) { if (s.raf) write(el, key, s.shown); return; }   // đang chạy: giữ số đang hiện
    const from = s.shown; s.target = to;
    if (to > from) { el.classList.add('fx-bump'); }
    cancelAnimationFrame(s.raf);
    const t0 = performance.now(), ms = Math.min(900, 350 + Math.abs(to - from) * 0.6);
    const step = (t) => {
      const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      s.shown = Math.round(from + (to - from) * e);
      const live = root.querySelector('[data-n="' + el.dataset.n + '"]');
      if (live) { live.textContent = String(s.shown); if (p < 1 && to > from) live.classList.add('fx-bump'); }
      s.raf = p < 1 ? requestAnimationFrame(step) : 0;
    };
    s.raf = requestAnimationFrame(step); write(el, key, from);
  });
}
function write(el, key, v) { el.textContent = String(v); }

/* ---- chữ bay lên (+10, +chip …) ---- */
export function fxFloat(anchor, text, cls = '') {
  if (!animOn() || !anchor || !anchor.getBoundingClientRect) return;
  const r = anchor.getBoundingClientRect();
  if (!r.width && !r.height) return;
  const d = document.createElement('div');
  d.className = 'fxfloat ' + cls; d.textContent = text;
  d.style.left = (r.left + r.width / 2) + 'px'; d.style.top = (r.top + r.height / 2) + 'px';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1500);
}
