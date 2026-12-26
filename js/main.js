/* Điểm vào: nối sự kiện, khởi động */
import { applyAnim } from './core/fx.js';
import './games/loto/index.js';
import './games/baucua/index.js';
import './games/oanquan/index.js';
import './games/cochat/index.js';
import './games/caro/index.js';
import './games/othello/index.js';
import './games/cotuong/index.js';
import './games/covua/index.js';
import './games/cothu/index.js';
import './games/cangua/index.js';
import './games/bida/index.js';
import './games/bantau/index.js';
import './games/tienlen/index.js';
import './games/xidach/index.js';
import './games/baicao/index.js';
import './games/binh/index.js';
import './games/domino/index.js';
import './games/matchuoc/index.js';
import './games/poker/index.js';
import { Snd } from './core/audio.js';
import { hostLocal, isBot } from './core/bots.js';
import { closeChat } from './core/chat.js';
import { guestConnect } from './core/guest.js';
import { broadcast, hostCreate, hostKick, pressReact, startRound } from './core/host.js';
import { gameIcon } from './core/icons.js';
import { initInstall, promptInstall } from './core/install.js';
import { renderActionBar, renderOver, setGame, togglePlayers } from './core/room.js';
import { ensureName, fresh, leaveRoom, newSession, refreshResume, resetNet, shareRoom } from './core/session.js';
import { applyTheme, saveSet, syncSettings } from './core/settings.js';
import { Say } from './core/speech.js';
import { G } from './core/state.js';
import { keepAwake, onBackButton, pushSub, show, toast } from './core/ui.js';
import { $, LS, esc, randomCode } from './core/util.js';
import { GAMES, gameOf } from './games/registry.js';

/* Các trò: thứ tự import ở đây cũng là thứ tự hiện trên trang chính */

const quiet = (act) => act === 'react' || Object.values(GAMES).some((g) => (g.quietActs || []).includes(act));
/* Logo mỗi trò: mặc định là logo vẽ sẵn (core/icons.js). Nếu trong thư mục logo/ có file ảnh tên <mã trò>.png
   (loto, baucua, oanquan, cochat, caro, othello, cotuong, cangua, covua, cothu, bida, tienlen, xidach, baicao, poker, bantau) thì tự dùng ảnh đó thay cho logo vẽ sẵn. */
function renderHome() {
  $('#gameList').innerHTML = Object.values(GAMES).map((g, i) =>
    `<article class="game" style="--i:${i}"><div class="ico${gameIcon(g.id) ? ' gi' : ''}" data-ico="${g.id}">${gameIcon(g.id) || g.icon}</div><div class="grow"><h3>${esc(g.cardTitle)}</h3><p>${esc(g.blurb)}</p></div><button class="btn" data-act="${g.id}">CHƠI</button></article>`).join('');
  for (const g of Object.values(GAMES)) {
    const im = new Image();
    im.alt = ''; im.decoding = 'async';
    im.onload = () => {
      const box = document.querySelector(`#gameList [data-ico="${g.id}"]`);
      if (box) { box.classList.add('gi'); box.replaceChildren(im); }
    };
    im.src = `logo/${g.id}.png`;                       // chưa có file thì không sao, giữ logo vẽ sẵn
  }
  const home = $('#s-home');                           // lần mở đầu: các thẻ game trồi lên lần lượt (xem css/games.css)
  if (home) { home.classList.add('intro'); setTimeout(() => home.classList.remove('intro'), 1500); }
}
renderHome();
const askLeave = () => confirm(G.role === 'host' ? 'Đóng phòng? Mọi người sẽ bị thoát.' : 'Rời phòng?');
onBackButton(() => {                                   // nút Back: đóng hộp thoại → hủy kết nối → hỏi rời phòng → về trang chủ
  if (!$('#rSettings').hidden) { $('#rSettings').hidden = true; pushSub(); return; }
  if (closeChat()) { pushSub(); return; }
  if (!$('#rSheet').hidden) { $('#rSheet').hidden = true; pushSub(); return; }
  if (!$('#busy').hidden) { leaveRoom(true); show('loto'); return; }
  const active = document.querySelector('.screen.active');
  if (active && active.id === 's-room' && G.role) { if (askLeave()) leaveRoom(); else pushSub(); return; }
  if (active && active.id !== 's-home') show('home');
});
document.addEventListener('click', (e) => {
  if (e.target.id === 'rSheet') { $('#rSheet').hidden = true; return; }
  if (e.target.id === 'rSettings') { $('#rSettings').hidden = true; return; }
  for (const g of Object.values(GAMES)) if (g.onTap && g.onTap(e)) return;
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const v = b.dataset.v;
  const act = b.dataset.act;
  if (!quiet(act)) Snd.sfx('click');
  if (GAMES[act]) { setGame(act); show('loto'); return; }
  switch (act) {
    case 'back': refreshResume(); show('home'); break;
    case 'create':
      if (!ensureName()) break;
      newSession(); G.pin = ($('#inPin').value || '').trim(); hostCreate(randomCode(), false, 0); break;
    case 'solo':
      if (!ensureName()) break;
      newSession(); hostLocal(); break;
    case 'join': {
      if (!ensureName()) break;
      const code = $('#inCode').value.trim().toUpperCase();
      if (code.length !== 4) { toast('Mã phòng gồm 4 ký tự'); break; }
      newSession(); G.pin = ($('#inJoinPin').value || '').trim(); guestConnect(code); break;
    }
    case 'resumeHost': {
      if (!ensureName()) break;
      const s = fresh(LS.get('bc_host', null)); if (!s) { refreshResume(); break; }
      resetNet(); G.pin = s.pin || ''; G.keys = s.keys || {}; G.tlHands = s.hands || {}; G.xdData = s.xd || { hands: {}, deck: [] }; G.pkData = s.pk || { hole: {}, deck: [] }; G.baData = s.ba || { hands: {} }; G.btData = s.bt || { ships: {} }; G.st = s.st; G.seen = { round: s.st.round, n: s.st.called.length }; hostCreate(s.code, true, 0); break;
    }
    case 'resumeGuest': {
      if (!ensureName()) break;
      const s = fresh(LS.get('bc_guest', null)); if (!s) { refreshResume(); break; }
      resetNet(); G.pin = s.pin || ''; guestConnect(s.code); break;
    }
    case 'cancelbusy': leaveRoom(true); show('loto'); break;
    case 'leave': if (askLeave()) leaveRoom(); break;
    case 'share': shareRoom(); break;
    case 'start': case 'again': if (G.role === 'host') startRound(); break;
    case 'tolobby': if (G.role === 'host') { G.st.phase = 'lobby'; G.st.auto = false; broadcast(); } break;
    case 'theme': LS.set('bc_theme', b.dataset.v); applyTheme(b.dataset.v); Snd.musicSync(); syncSettings(); break;
    case 'settings': syncSettings(); $('#rSettings').hidden = false; break;
    case 'closeset': $('#rSettings').hidden = true; break;
    case 'track': G.set.track = v; saveSet(); Snd.unlock(); Snd.musicSync(); syncSettings(); break;
    case 'kick': if (G.role === 'host' && (isBot(b.dataset.cid) || confirm('Mời người này ra khỏi phòng?'))) hostKick(b.dataset.cid); break;
    case 'react': pressReact(b.dataset.e); break;
    case 'plist': togglePlayers(); break;
    case 'install':
      promptInstall();
      break;
    case 'closeover': G.dismissed = G.st.round; renderOver(); renderActionBar(); break;
    default: {                       // nút riêng của trò đang chơi
      const fn = (gameOf(G.st).actions || {})[act];
      if (fn) fn(b);
    }
  }
});

$('#inName').value = G.name;
$('#inCode').addEventListener('input', (e) => {
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
});
['#inPin', '#inJoinPin'].forEach((q) => $(q).addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); }));

document.addEventListener('visibilitychange', () => {
  Snd.musicSync(); if (document.hidden) Say.stop();
  if (document.visibilityState !== 'visible' || !G.role) return;
  keepAwake();
  if (G.role === 'guest' && G.joined && !(G.hostConn && G.hostConn.open)) { G.retryN = 0; guestConnect(G.code); }
  if (G.role === 'host' && G.peer && G.peer.disconnected && !G.peer.destroyed) { try { G.peer.reconnect(); } catch (e) {} }
});

/* =====================================================================
   Khởi động
   ===================================================================== */
refreshResume();
initInstall();
applyTheme(LS.get('bc_theme', 'casino'));
applyAnim();
try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', applyAnim); } catch (e) {}
export const roomParam = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
if (roomParam.length === 4) {
  $('#inCode').value = roomParam;
  show('loto');
  setTimeout(() => toast(G.name ? 'Bấm "Vào phòng" để vào chơi' : 'Nhập tên ở trang chính, rồi bấm "Vào phòng"', 4000), 400);
}
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
