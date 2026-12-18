/* Giao diện chung: toast, rung, giữ màn hình sáng, pháo giấy */
import { G } from './state.js';
import { $ } from './util.js';

/* =====================================================================
   Giao diện chung
   ===================================================================== */
let toastTimer = null;
export function toast(msg, ms = 2600) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
/* Nút Back của điện thoại / trình duyệt: mọi màn ngoài trang chủ dùng chung MỘT mục lịch sử {s:'sub'}.
   Vào màn con thì thêm mục đó, về trang chủ thì lùi lại một bước; Back thật sự của người dùng được onBackButton xử lý. */
let backPending = false;
const isSub = () => !!(history.state && history.state.s === 'sub');
export const pushSub = () => { try { history.pushState({ s: 'sub' }, ''); } catch (e) {} };
export function show(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 's-' + name));
  window.scrollTo(0, 0);
  try {
    if (name === 'home') { if (isSub() && !backPending) { backPending = true; history.back(); } }
    else if (!isSub()) pushSub();
  } catch (e) {}
}
export function onBackButton(handler) {
  try { if (isSub()) history.replaceState(null, ''); } catch (e) {}        // tải lại trang khi đang ở màn con: bắt đầu lại từ trang chủ
  window.addEventListener('popstate', () => {
    if (backPending) {                                                      // lần lùi do chính app gọi
      backPending = false;
      if (!isSub() && !document.querySelector('#s-home.active')) pushSub();   // trong lúc chờ đã sang màn con khác
      return;
    }
    handler();
  });
}
export function setBusy(msg) { $('#busyMsg').textContent = msg; $('#busy').hidden = false; }
export function clearBusy() { $('#busy').hidden = true; }
export function vibrate(p) { if (G.set.vib === false) return; try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }
export async function keepAwake() {
  try {
    if ('wakeLock' in navigator && !G.wake) {
      G.wake = await navigator.wakeLock.request('screen');
      G.wake.addEventListener('release', () => { G.wake = null; });
    }
  } catch (e) {}
}
export function releaseAwake() { try { G.wake && G.wake.release(); } catch (e) {} G.wake = null; }

/* ---- pháo giấy: màu theo giao diện đang dùng, bắn từ hai bên, bay chập chờn rồi mờ dần ---- */
let confettiRaf = 0;
export function confetti() {
  if (G.set.anim === false) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('#fx'); if (!cv) return;
  const ctx = cv.getContext('2d'); if (!ctx) return;
  cancelAnimationFrame(confettiRaf);
  const W = cv.width = innerWidth, H = cv.height = innerHeight;
  const css = getComputedStyle(document.documentElement);
  const tone = (v, d) => css.getPropertyValue(v).trim() || d;
  const cols = [tone('--gold', '#e8c867'), tone('--red', '#e5384f'), '#ffffff', '#2fd3a0', '#ffb3c0'];
  const ps = [];
  [[-8, 1], [W + 8, -1]].forEach(([x, dir]) => {
    for (let i = 0; i < 46; i++) ps.push({
      x, y: H * 0.72, vx: dir * (3 + Math.random() * 9), vy: -(8 + Math.random() * 11),
      w: 6 + Math.random() * 6, h: 3 + Math.random() * 4, kind: (Math.random() * 3) | 0,
      c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.35,
      f: Math.random() * 6, vf: 0.15 + Math.random() * 0.2,
    });
  });
  const T = 150;
  let t = 0;
  (function frame() {
    ctx.clearRect(0, 0, W, H);
    const fade = t > T - 40 ? Math.max(0, (T - t) / 40) : 1;
    for (const p of ps) {
      p.vy += 0.3; p.vx *= 0.985; p.vy *= 0.992; p.x += p.vx; p.y += p.vy; p.a += p.va; p.f += p.vf;
      ctx.save(); ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(1, Math.cos(p.f)); ctx.fillStyle = p.c;
      if (p.kind === 1) { ctx.beginPath(); ctx.arc(0, 0, p.h, 0, 6.3); ctx.fill(); }
      else if (p.kind === 2) ctx.fillRect(-p.w, -1.2, p.w * 2, 2.4);
      else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (++t < T) confettiRaf = requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
  })();
}
