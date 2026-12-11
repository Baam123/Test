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
export function show(name) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 's-' + name));
  window.scrollTo(0, 0);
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

/* ---- pháo giấy ---- */
export function confetti() {
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('#fx'); if (!cv) return;
  const ctx = cv.getContext('2d'); if (!ctx) return;
  cv.width = innerWidth; cv.height = innerHeight;
  const cols = ['#e8c867', '#d3122f', '#fff6c9', '#0f9d78', '#ff7a8a'];
  const ps = Array.from({ length: 110 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 13 - 3, r: Math.random() * 5 + 3,
    c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4,
  }));
  let t = 0;
  (function frame() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ps.forEach((p) => {
      p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c;
      ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); ctx.restore();
    });
    if (++t < 130) requestAnimationFrame(frame); else ctx.clearRect(0, 0, cv.width, cv.height);
  })();
}
