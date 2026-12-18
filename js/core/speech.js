/* Đọc số bằng giọng tiếng Việt của máy */
import { pick } from './audio.js';
import { syncSettings } from './settings.js';
import { G } from './state.js';
import { $ } from './util.js';

// ---- đọc số Lô tô bằng giọng tiếng Việt của máy (chỉ đọc khi máy CÓ giọng Việt, không đọc nhầm sang tiếng Anh) ----
export const VI_D = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
export function viNum(n) {
  n = Math.floor(+n) || 0;
  if (n < 10) return VI_D[n];
  if (n === 10) return 'mười';
  if (n < 20) return 'mười ' + (n % 10 === 5 ? 'lăm' : VI_D[n % 10]);
  const t = Math.floor(n / 10) % 10, u = n % 10;
  return VI_D[t] + ' mươi' + (u === 0 ? '' : ' ' + (u === 1 ? 'mốt' : u === 5 ? 'lăm' : VI_D[u]));
}
export const Say = {
  voice: null,
  ok() { return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'; },
  pick() {
    if (!this.ok()) return null;
    const vs = speechSynthesis.getVoices() || [];
    const isVi = (v) => /^vi([-_]|$)/i.test(v.lang || '');
    this.voice = vs.find((v) => isVi(v) && v.localService) || vs.find(isVi) || null;
    return this.voice;
  },
  speak(n) {
    if (!G.set.say || !this.ok()) return false;
    if (!this.voice && !this.pick()) return false;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(viNum(n));
      u.voice = this.voice; u.lang = this.voice.lang || 'vi-VN'; u.rate = 0.95; u.volume = 1;
      speechSynthesis.speak(u);
      return true;
    } catch (e) { return false; }
  },
  stop() { try { this.ok() && speechSynthesis.cancel(); } catch (e) {} },
};
try { if (Say.ok()) speechSynthesis.addEventListener('voiceschanged', () => { Say.pick(); try { syncSettings(); } catch (e) {} }); } catch (e) {}
