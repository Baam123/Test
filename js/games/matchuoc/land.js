/* Mạt chược chơi màn ngang. Chỉ bật khi bàn đang hiện; phòng chờ và các trò khác vẫn dọc.
   - Máy đang dọc: tự xoay cả trang bằng CSS, chỉ cần cầm ngang máy.
   - Lần chạm đầu tiên: xin toàn màn hình rồi khóa ngang thật, để bàn phím chat cũng nằm ngang.
     Máy không cho khóa (iPhone…) thì vẫn chơi theo cách tự xoay. */
import '../../core/chat.js';                       // để khung chat có sẵn trước khi thêm hàng biểu cảm vào
import { REACTS } from '../../core/host.js';
import { $ } from '../../core/util.js';

const BASE_H = 360, MIN_W = 700;                   // bàn được vẽ cho khung này rồi phóng to/thu nhỏ cho vừa máy
const root = document.documentElement;
let on = false, tookFull = false, noLock = false, lastW = 0;

const wanted = () => $('#s-room').classList.contains('active') && !$('#rMJ').hidden;
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
const set = (k, v) => root.style.setProperty(k, v);

/* phần còn nhìn thấy (bàn phím mở thì nhỏ lại), đổi sang đơn vị của bàn */
function view() {
  const vv = window.visualViewport, s = Number(root.style.getPropertyValue('--mjs')) || 1;
  set('--mjvis', (vv ? vv.height : innerHeight) / s + 'px');
  set('--mjoff', (vv ? vv.offsetTop : 0) / s + 'px');
  /* ngang thật mà bàn phím mở thì chỗ còn lại rất thấp: giấu bớt đầu khung chat (xem .mjkb trong css) */
  root.classList.toggle('mjkb', !root.classList.contains('mjrot') && typing() && (vv ? vv.height : innerHeight) / s < 260);
}
function layout() {
  if (!on) return;
  if (typing() && innerWidth === lastW) { view(); return; }        // bàn phím chỉ làm đổi chiều cao, không phải xoay máy
  lastW = innerWidth;
  const rot = innerHeight > innerWidth;
  const w = rot ? innerHeight : innerWidth, h = rot ? innerWidth : innerHeight;
  const s = Math.min(h / BASE_H, w / MIN_W);
  root.classList.toggle('mjrot', rot);
  set('--mjs', s); set('--mjw', w / s + 'px'); set('--mjh', h / s + 'px'); set('--mjpw', innerWidth + 'px');
  view();
}

function release() {
  if (!tookFull) return;
  tookFull = false;
  try { screen.orientation.unlock(); } catch (e) {}
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}
async function goLandscape() {
  if (noLock || innerHeight <= innerWidth) return;                  // đã ngang rồi thì thôi
  if (!root.requestFullscreen || !screen.orientation?.lock) { noLock = true; return; }
  try {
    if (!document.fullscreenElement) { await root.requestFullscreen({ navigationUI: 'hide' }); tookFull = true; }
    await screen.orientation.lock('landscape');
  } catch (e) {
    if (e?.name === 'NotSupportedError' || e?.name === 'SecurityError') noLock = true;
    release();
  }
  if (!wanted()) release();                                         // kịp thoát bàn trong lúc đang xin
}

export function syncLand() {
  const w = wanted();
  if (w === on) return;
  on = w;
  root.classList.toggle('mjland', on);
  if (on) { window.scrollTo(0, 0); lastW = 0; layout(); }
  else { root.classList.remove('mjrot', 'mjkb'); release(); }
}

/* hàng biểu cảm nằm trong khung chat (hàng ở đầu phòng bị ẩn khi chơi ngang) */
$('#chatList').insertAdjacentHTML('beforebegin', `<div class="react mjreact">${REACTS.map((e) => `<button type="button" data-act="react" data-e="${e}">${e}</button>`).join('')}</div>`);

const watch = new MutationObserver(syncLand);
watch.observe($('#rMJ'), { attributes: true, attributeFilter: ['hidden'] });
watch.observe($('#s-room'), { attributes: true, attributeFilter: ['class'] });
addEventListener('resize', layout);
addEventListener('focusout', () => setTimeout(view, 0));             // cất bàn phím: hiện lại đầu khung chat
window.visualViewport?.addEventListener('resize', layout);
window.visualViewport?.addEventListener('scroll', view);
/* trình duyệt chỉ cho vào toàn màn hình khi người dùng vừa chạm */
addEventListener('click', (e) => {
  if (e.target.closest?.('[data-act="leave"],[data-act="tolobby"]')) return;
  syncLand();
  if (on) goLandscape();
});
