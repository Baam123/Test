/* Cài đặt: giao diện, âm thanh, nhạc, rung, đọc số */
import { Snd, TRACK_INFO, pick } from './audio.js';
import { Say } from './speech.js';
import { G } from './state.js';
import { applyAnim } from './fx.js';
import { vibrate } from './ui.js';
import { $, LS } from './util.js';

/* ---- cài đặt ---- */
export function saveSet() { LS.set('bc_set', G.set); }
export function syncSettings() {
  $('#setSay').checked = G.set.say !== false;
  $('#setSayNote').textContent = G.set.say === false ? 'Đang tắt'
    : !Say.ok() ? 'Trình duyệt này không hỗ trợ đọc'
    : (Say.pick() ? 'Giọng: ' + Say.voice.name : 'Máy chưa có giọng tiếng Việt, cần cài trong Cài đặt máy › Chuyển văn bản thành giọng nói');
  $('#setSfx').checked = !!G.set.sfx;
  $('#setMus').checked = !!G.set.music;
  $('#setVib').checked = G.set.vib !== false;
  $('#setAnim').checked = G.set.anim !== false;
  $('#setSfxVol').value = Math.round(G.set.sfxVol * 100);
  $('#setMusVol').value = Math.round(G.set.musVol * 100);
  $('#setSfxVol').disabled = !G.set.sfx;
  $('#setMusVol').disabled = !G.set.music;
  document.querySelectorAll('#setTracks .seg').forEach((b) => b.classList.toggle('on', b.dataset.v === G.set.track));
  $('#setTracks').classList.toggle('dim', !G.set.music);
  $('#setNote').textContent = Snd.cur ? '♪ Đang phát: ' + TRACK_INFO[Snd.cur] : (G.set.music ? '' : 'Nhạc nền đang tắt');
}

export const THEMES = { casino: '#0a0a0f', neon: '#070916', giay: '#f6efe0', dem: '#0d1117' };
export function applyTheme(t) {
  if (!THEMES[t]) t = 'casino';
  document.documentElement.setAttribute('data-theme', t);
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.setAttribute('content', THEMES[t]);
  document.querySelectorAll('.sw').forEach((b) => b.classList.toggle('on', b.dataset.v === t));
}
// Trình duyệt chỉ cho phát âm thanh sau khi người dùng chạm: mở khoá ở lần chạm đầu tiên
['touchend', 'click', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
  if (!Snd.unlocked || (Snd.ctx && Snd.ctx.state !== 'running')) Snd.unlock();
}, { capture: true, passive: true }));
$('#setSfx').addEventListener('change', (e) => { G.set.sfx = e.target.checked; saveSet(); Snd.unlock(); syncSettings(); if (G.set.sfx) Snd.sfx('mark'); });
$('#setMus').addEventListener('change', (e) => { G.set.music = e.target.checked; saveSet(); Snd.unlock(); Snd.musicSync(); syncSettings(); });
$('#setSay').addEventListener('change', (e) => { G.set.say = e.target.checked; saveSet(); syncSettings(); if (G.set.say) Say.speak(23); else Say.stop(); });
$('#setAnim').addEventListener('change', (e) => { G.set.anim = e.target.checked; saveSet(); applyAnim(); });
$('#setVib').addEventListener('change', (e) => { G.set.vib = e.target.checked; saveSet(); if (G.set.vib) vibrate(30); });
$('#setSfxVol').addEventListener('input', (e) => { G.set.sfxVol = e.target.value / 100; Snd.unlock(); Snd.applyVol(); });
$('#setSfxVol').addEventListener('change', () => { saveSet(); Snd.sfx('mark'); });
$('#setMusVol').addEventListener('input', (e) => { G.set.musVol = e.target.value / 100; Snd.applyVol(); });
$('#setMusVol').addEventListener('change', () => { saveSet(); });
