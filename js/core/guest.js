/* Phía người chơi: vào phòng, nhận trạng thái */
import { Snd } from './audio.js';
import { chatGuest } from './chat.js';
import { floatReact } from './host.js';
import { peerOpts, roomKey } from './net.js';
import { onState, renderBanner } from './room.js';
import { leaveRoom, refreshResume, saveGuest } from './session.js';
import { G } from './state.js';
import { clearBusy, keepAwake, setBusy, show, toast } from './ui.js';
import { ID_PREFIX, LS } from './util.js';
import { gameOf } from '../games/registry.js';

/* Máy chủ phòng có đó nhưng đường nối thẳng giữa 2 máy bị chặn: hiện hộp thoại (đọc được lâu) kèm cách sửa */
function noLinkText() {
  let s = 'Không nối được tới máy chủ phòng.';
  if (/Android/i.test(navigator.userAgent)) s += '\n\nNếu máy bạn hoặc máy chủ phòng chạy One UI 9 (Android 17): vào Cài đặt → Ứng dụng → Chrome (hoặc trình duyệt đang dùng) → Quyền → Thiết bị ở gần → Cho phép, rồi tắt hẳn app, mở lại.';
  return s + '\n\nVẫn không được thì cho 2 máy bắt chung một Wi-Fi rồi thử lại.';
}

/* =====================================================================
   NGƯỜI CHƠI
   ===================================================================== */
export function guestConnect(code, attempt = 0) {
  G.role = 'guest'; G.code = code; G.leaving = false;
  clearTimeout(G.retryTimer);
  const prevPeer = G.peer; G.peer = null; G.hostConn = null;
  try { prevPeer && prevPeer.destroy(); } catch (e) {}
  if (!G.joined) setBusy('Đang vào phòng ' + code + '…');
  if (typeof Peer === 'undefined') { clearBusy(); toast('Không tải được thư viện kết nối'); G.role = null; return; }

  let peer;
  try { peer = new Peer(peerOpts()); } catch (e) { clearBusy(); toast('Không khởi tạo được kết nối'); G.role = null; return; }
  G.peer = peer;
  const alive = () => G.peer === peer && !G.leaving;
  let timer = null;

  const fail = (msg, noLink) => {
    if (!alive()) return;
    clearTimeout(timer);
    if (G.joined) { onGuestLost(); return; }
    clearBusy();
    const p = G.peer; G.peer = null; G.hostConn = null;
    try { p && p.destroy(); } catch (e) {}
    G.role = null; refreshResume(); show('loto');
    if (noLink) setTimeout(() => alert(msg), 50); else toast(msg);
  };

  peer.on('open', () => {
    if (!alive()) return;
    const conn = peer.connect(ID_PREFIX + code, { serialization: 'json', reliable: true });
    G.hostConn = conn;
    /* Mạng di động đôi khi mở kết nối P2P rất chậm: chờ 25 giây, lần đầu hết giờ thì tự thử lại một lần */
    timer = setTimeout(() => {
      if (!(alive() && G.hostConn === conn && !conn.open)) return;
      if (!G.joined && attempt < 1) { setBusy('Mạng hơi chậm, đang thử lại…'); guestConnect(code, attempt + 1); return; }
      fail(noLinkText(), true);
    }, 25000);
    conn.on('open', () => {
      if (!alive() || G.hostConn !== conn) return;
      clearTimeout(timer);
      try { conn.send({ t: 'hello', cid: G.cid, key: roomKey(code), name: G.name, pin: G.pin }); } catch (e) {}
    });
    conn.on('data', (m) => { if (alive() && G.hostConn === conn) guestOnData(m); });
    conn.on('close', () => { if (alive() && G.hostConn === conn) { clearTimeout(timer); onGuestLost(); } });
    conn.on('error', () => { if (alive() && G.hostConn === conn) fail(noLinkText(), true); });
  });
  peer.on('error', (err) => {
    if (!alive()) return;
    if (err.type === 'peer-unavailable') {
      if (G.joined) { fail(''); return; }
      LS.del('bc_guest'); fail('Không tìm thấy phòng ' + code + '. Kiểm tra lại mã nhé.');
    } else {
      fail('Lỗi kết nối: ' + err.type);
    }
  });
  peer.on('disconnected', () => { if (alive() && !peer.destroyed) { try { peer.reconnect(); } catch (e) {} } });
}
export function guestOnData(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'state') {
    if (!G.joined) { G.joined = true; clearBusy(); show('room'); saveGuest(); keepAwake(); }
    G.lost = false; G.retryN = 0;
    G.st = m.st; onState();
  } else if (m.t === 'chat' || m.t === 'chatlog') {
    chatGuest(m);
  } else if (m.t === 'toast') {
    toast(m.msg); Snd.sfx('err');
  } else if (m.t === 'started') {
    toast('Ván đang chơi, chờ ván sau nhé.'); leaveRoom(true); show('loto');
  } else if (m.t === 'react') {
    floatReact(m.name, m.e);
  } else if (m.t === 'denied') {
    toast('Không vào được: chỗ này đang thuộc về máy khác.'); leaveRoom(true); show('loto');
  } else if (m.t === 'badpin') {
    toast('Sai mật khẩu phòng.'); leaveRoom(true); show('loto');
  } else if (m.t === 'kicked') {
    toast('Bạn đã được mời ra khỏi phòng.'); leaveRoom(true);
  } else if (m.t === 'full') {
    toast('Phòng đã đầy.'); leaveRoom(true);
  } else if (m.t === 'closed') {
    toast('Chủ phòng đã đóng phòng.'); leaveRoom(true);
  } else {
    const game = gameOf(G.st);
    if (game.guestMessage) game.guestMessage(m);
  }
}
export function onGuestLost() {
  if (G.leaving) return;
  G.lost = true; renderBanner();
  clearTimeout(G.retryTimer);
  if (G.retryN >= 40) { toast('Không kết nối lại được.'); leaveRoom(true); return; }
  G.retryN++;
  G.retryTimer = setTimeout(() => { if (G.role === 'guest' && !G.leaving) guestConnect(G.code); }, 3000);
}
