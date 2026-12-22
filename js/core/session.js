/* Lưu/khôi phục phiên, rời phòng, mời bạn */
import { G, freshState } from './state.js';
import { clearBusy, releaseAwake, show, toast } from './ui.js';
import { $, LS, SESSION_TTL, cleanName, esc } from './util.js';
import { GAMES, gameOf } from '../games/registry.js';

/* =====================================================================
   Lưu / khôi phục phiên (phòng khi trình duyệt tải lại trang)
   ===================================================================== */
export const saveMy = () => LS.set('bc_my', G.my);
export const saveHost = () => G.local || LS.set('bc_host', { code: G.code, st: G.st, pin: G.pin, keys: G.keys, hands: G.tlHands, xd: G.xdData, pk: G.pkData, ba: G.baData, bt: G.btData, t: Date.now() });
export const saveGuest = () => LS.set('bc_guest', { code: G.code, pin: G.pin, t: Date.now() });
export function fresh(rec) { return rec && rec.code && Date.now() - rec.t < SESSION_TTL ? rec : null; }

export function refreshResume() {
  const h = fresh(LS.get('bc_host', null));
  const g = fresh(LS.get('bc_guest', null));
  let html = '';
  if (h) html += `<button class="btn" data-act="resumeHost" data-code="${esc(h.code)}">▶ MỞ LẠI PHÒNG ${esc(h.code)} (chủ phòng)</button>`;
  if (g) html += `<button class="btn red" data-act="resumeGuest" data-code="${esc(g.code)}">▶ VÀO LẠI PHÒNG ${esc(g.code)}</button>`;
  $('#resumeBox').innerHTML = html;
}

/* =====================================================================
   Mạng: dọn dẹp
   ===================================================================== */
export function resetNet() {
  clearTimeout(G.autoTimer); clearTimeout(G.retryTimer); clearTimeout(G.botTimer); G.botKey = null; G.local = false;
  const p = G.peer; G.peer = null; G.hostConn = null;
  G.conns.forEach((c) => { try { c.close(); } catch (e) {} });
  G.conns = new Map();
  try { p && p.destroy(); } catch (e) {}
  G.joined = false; G.lost = false; G.retryN = 0; G.leaving = false;
}
function resetGames() { Object.values(GAMES).forEach((g) => { if (g.resetLocal) g.resetLocal(); }); }
export function leaveRoom(silent) {
  G.leaving = true;
  if (G.role === 'host') {
    G.conns.forEach((c) => { try { c.open && c.send({ t: 'closed' }); } catch (e) {} });
    if (!G.local) LS.del('bc_host');
  } else {
    LS.del('bc_guest');
  }
  resetNet();
  G.role = null; G.code = ''; G.st = freshState(); G.pin = ''; G.banned = new Set(); G.presence = null; G.keys = {};
  resetGames(); G.dismissed = 0;
  clearBusy(); releaseAwake();
  $('#rBanner').hidden = true; $('#rOver').hidden = true; $('#rKinhBar').hidden = true; $('#rSheet').hidden = true;
  refreshResume(); show('home');
  if (!silent) toast('Đã rời phòng');
}

export function ensureName() {
  const v = cleanName($('#inName').value);
  if (!v) { toast('Nhập tên của bạn trước nhé'); $('#inName').focus(); show('home'); return false; }
  G.name = v; LS.set('bc_name', v); return true;
}
export function newSession() {
  resetNet();
  resetGames(); G.dismissed = 0; G.st = freshState(); G.pin = ''; G.banned = new Set(); G.presence = null; G.keys = {};
}
export async function shareRoom() {
  const url = location.origin + location.pathname + '?room=' + G.code;
  const text = 'Vào chơi ' + gameOf(G.st).name + ' cùng mình nhé! Mã phòng: ' + G.code + (G.role === 'host' && G.pin ? ' · Mật khẩu: ' + G.pin : '');
  try {
    if (navigator.share) { await navigator.share({ title: 'Cùng Chơi', text, url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text + '\n' + url); toast('Đã chép lời mời'); }
  catch (e) { toast('Mã phòng: ' + G.code); }
}
