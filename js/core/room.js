/* Màn hình phòng: vẽ phần chung, còn phần riêng của từng trò thì hỏi trò đó (xem games/registry.js) */
import { trackPresence } from './audio.js';
import { syncChat } from './chat.js';
import { fxArm } from './fx.js';
import { G } from './state.js';
import { $, esc } from './util.js';
import { GAMES, gameOf } from '../games/registry.js';

export function onState() {
  const st = G.st;
  trackPresence(st);
  const game = gameOf(st);
  if (game.onState) game.onState(st);
  render();
}

export function render() {
  if (!G.role) return;
  const st = G.st, game = gameOf(st);
  $('#rCode').textContent = G.code;
  $('#rLock').hidden = !st.locked;
  $('#s-room [data-act=share]').hidden = !!G.local;
  $('#rCodeLb').textContent = G.local ? 'CHƠI VỚI' : 'MÃ PHÒNG';
  syncChat();
  renderPlayers();
  const inGame = st.phase !== 'lobby';
  $('#rLobby').hidden = inGame;
  Object.values(GAMES).forEach((g) => { $(g.panel).hidden = !inGame || g !== game; });
  if (!inGame) { fxArm(); renderLobby(); } else game.renderGame(st);
  renderOver(); renderActionBar(); renderBanner();
}
let soloText = '';
export function setGame(g) {
  const def = GAMES[g] || Object.values(GAMES)[0];
  G.game = def.id;
  $('#gameTitle').textContent = def.title;
  $('#createHint').textContent = def.createHint;
  $('#soloCard').hidden = !def.bots;
  /* trò mới chỉ chơi được với máy (soloOnly) thì ẩn phần tạo/vào phòng */
  $('#multiBox').hidden = !!def.soloOnly;
  soloText = soloText || $('#soloHint').textContent;
  $('#soloHint').textContent = def.soloHint || soloText;
}

export function renderBanner() {
  const b = $('#rBanner');
  if (G.role === 'guest' && G.lost) { b.hidden = false; b.textContent = 'Mất kết nối… đang thử vào lại phòng'; }
  else b.hidden = true;
}
/* Người mới vào phòng thì chip của họ nảy ra (vào phòng lần đầu thì không diễn) */
let chipRoom = null, chipSeen = new Set(), chipBorn = new Map();
/* Danh sách tên người chơi chỉ chiếm tối đa 2 dòng, không bao giờ cuộn ngang. Dư thì ẩn bớt và có ô "…" ở cuối:
   bấm vào để mở ra xem đủ mọi người (ô ▲ để thu gọn lại). Số dòng đo trực tiếp trên màn hình nên đúng với mọi cỡ máy. */
const PLAYER_ROWS = 2, TOL = 8;
let plOpen = false, plWidth = 0;
export function togglePlayers() { plOpen = !plOpen; renderPlayers(); }
function fitPlayers(box) {
  const chips = [...box.querySelectorAll('.chip')];
  if (!chips.length || !box.offsetWidth) return;         // chưa hiện trên màn hình thì chưa đo được: để nguyên, khi hiện sẽ đo lại (ResizeObserver bên dưới)
  const tops = [];                                       // toạ độ trên của từng dòng (chip cùng dòng có thể lệch 1–2px nên so với dung sai TOL)
  for (const c of chips) if (!tops.length || c.offsetTop - tops[tops.length - 1] > TOL) tops.push(c.offsetTop);
  if (tops.length <= PLAYER_ROWS) return;                // vừa 2 dòng: không cần ô "…"
  const limit = tops[PLAYER_ROWS - 1] + TOL;             // chip nào có toạ độ trên vượt mốc này là đã xuống dòng thứ 3
  const btn = document.createElement('button');
  btn.className = 'chip more'; btn.dataset.act = 'plist';
  if (plOpen) {                                          // đang mở: tên nằm trong khung cuộn, ô ▲ cố định ngay dưới nên luôn bấm được
    btn.textContent = '▲'; btn.title = 'Thu gọn'; btn.setAttribute('aria-label', 'Thu gọn danh sách'); btn.setAttribute('aria-expanded', 'true');
    const all = document.createElement('div'); all.className = 'plall';
    all.append(...chips);
    box.classList.add('open');
    box.append(all, btn); return;
  }
  chips.filter((c) => c.offsetTop > limit).forEach((c) => c.classList.add('gone'));
  btn.textContent = '…'; btn.setAttribute('aria-expanded', 'false');                       // phải có chữ trước khi đo, nếu không ô còn trống nên trông vừa hơn thực tế
  box.appendChild(btn);
  const shown = chips.filter((c) => !c.classList.contains('gone'));
  while (btn.offsetTop > limit && shown.length > 1) shown.pop().classList.add('gone');    // nhường chỗ cho ô "…" để nó không rơi xuống dòng 3
  const hid = chips.length - shown.length;
  btn.title = 'Xem thêm ' + hid + ' người'; btn.setAttribute('aria-label', 'Xem thêm ' + hid + ' người');
}
export function renderPlayers() {
  const now = performance.now(), first = chipRoom !== G.code;
  if (first) { chipRoom = G.code; chipBorn.clear(); plOpen = false; }
  G.st.players.forEach((p) => { if (!first && !chipSeen.has(p.cid)) chipBorn.set(p.cid, now); });
  /* vẽ lại trong lúc đang nảy thì tiếp tục từ chỗ đang dở (độ trễ âm) chứ không nảy lại từ đầu */
  const born = (p) => { const t = chipBorn.get(p.cid); return t !== undefined && now - t < 450 ? Math.round(now - t) : -1; };
  const html = G.st.players.map((p) =>
    `<span class="chip${p.online ? '' : ' off'}${p.cid === G.cid ? ' me' : ''}${born(p) >= 0 ? ' fx-chip" style="animation-delay:-' + born(p) + 'ms' : ''}">${p.bot ? '🤖 ' : p.host ? '🎙 ' : ''}${esc(p.name)}<i>🏆${p.wins}</i>${G.role === 'host' && p.cid !== G.cid ? `<button class="kick" data-act="kick" data-cid="${esc(p.cid)}" title="Mời ra">✕</button>` : ''}</span>`).join('');
  const box = $('#rPlayers'), prev = box.querySelector('.plall'), keep = prev ? prev.scrollTop : 0;
  box.classList.remove('open');
  box.innerHTML = html;
  plWidth = box.offsetWidth;
  fitPlayers(box);
  const all = box.querySelector('.plall'); if (all) all.scrollTop = keep;      // mỗi lần có tin mới danh sách được vẽ lại, giữ nguyên chỗ đang cuộn (khi đang mở)
  chipSeen = new Set(G.st.players.map((p) => p.cid));
}
export function renderLobby() {
  const st = G.st;
  gameOf(st).renderLobby(st, G.role === 'host');
}
export function renderOver() {
  const st = G.st, el = $('#rOver');
  const showIt = st.phase === 'ended' && G.dismissed !== st.round;
  el.hidden = !showIt;
  if (!showIt) { delete el.dataset.sig; el.classList.remove('settled'); return; }
  const prev = el.dataset.sig;
  gameOf(st).renderOver(el, G.role === 'host');
  /* Hộp kết quả được vẽ lại mỗi lần có tin mới; nếu nội dung không đổi thì không diễn lại hoạt ảnh vào (class settled) */
  const sig = el.innerHTML;
  el.classList.toggle('settled', prev === sig);
  el.dataset.sig = sig;
}
/* Thanh nút dưới đáy màn hình: nút của trò khi đang chơi, nút "Ván mới" khi xong ván */
export function renderActionBar() {
  const st = G.st, bar = $('#rKinhBar'), host = G.role === 'host';
  if (st.phase === 'playing') {
    bar.hidden = false;
    gameOf(st).renderBar(bar);
  } else if (st.phase === 'ended' && G.dismissed === st.round) {
    bar.hidden = false;
    bar.innerHTML = host ? '<button class="btn big" data-act="again">VÁN MỚI</button>'
      : '<p class="hint center">Ván đã kết thúc. Chờ chủ phòng mở ván mới…</p>';
  } else {
    bar.hidden = true;
  }
  fitBar();
}
/* Chừa chỗ dưới cùng cho thanh nút (cố định ở đáy) để không che nội dung */
export function fitBar() {
  const bar = $('#rKinhBar');
  document.documentElement.style.setProperty('--barh', bar.hidden ? '0px' : bar.offsetHeight + 'px');
}
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => fitBar()).observe($('#rKinhBar'));
/* Đo lại số dòng khi khung danh sách đổi bề rộng (xoay máy, vừa hiện ra màn hình phòng) hoặc khi phông chữ tải xong */
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => {
  const w = $('#rPlayers').offsetWidth;
  if (w !== plWidth) { plWidth = w; if (G.role) renderPlayers(); }
}).observe($('#rPlayers'));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (G.role) renderPlayers(); });