/* Màn hình phòng: vẽ phần chung, còn phần riêng của từng trò thì hỏi trò đó (xem games/registry.js) */
import { trackPresence } from './audio.js';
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
  renderPlayers();
  const inGame = st.phase !== 'lobby';
  $('#rLobby').hidden = inGame;
  Object.values(GAMES).forEach((g) => { $(g.panel).hidden = !inGame || g !== game; });
  if (!inGame) { fxArm(); renderLobby(); } else game.renderGame(st);
  renderOver(); renderActionBar(); renderBanner();
}
export function setGame(g) {
  const def = GAMES[g] || Object.values(GAMES)[0];
  G.game = def.id;
  $('#gameTitle').textContent = def.title;
  $('#createHint').textContent = def.createHint;
  $('#soloCard').hidden = !def.bots;
}

export function renderBanner() {
  const b = $('#rBanner');
  if (G.role === 'guest' && G.lost) { b.hidden = false; b.textContent = 'Mất kết nối… đang thử vào lại phòng'; }
  else b.hidden = true;
}
/* Người mới vào phòng thì chip của họ nảy ra (vào phòng lần đầu thì không diễn) */
let chipRoom = null, chipSeen = new Set(), chipBorn = new Map();
export function renderPlayers() {
  const now = performance.now(), first = chipRoom !== G.code;
  if (first) { chipRoom = G.code; chipBorn.clear(); }
  G.st.players.forEach((p) => { if (!first && !chipSeen.has(p.cid)) chipBorn.set(p.cid, now); });
  /* vẽ lại trong lúc đang nảy thì tiếp tục từ chỗ đang dở (độ trễ âm) chứ không nảy lại từ đầu */
  const born = (p) => { const t = chipBorn.get(p.cid); return t !== undefined && now - t < 450 ? Math.round(now - t) : -1; };
  const html = G.st.players.map((p) =>
    `<span class="chip${p.online ? '' : ' off'}${p.cid === G.cid ? ' me' : ''}${born(p) >= 0 ? ' fx-chip" style="animation-delay:-' + born(p) + 'ms' : ''}">${p.bot ? '🤖 ' : p.host ? '🎙 ' : ''}${esc(p.name)}<i>🏆${p.wins}</i>${G.role === 'host' && p.cid !== G.cid ? `<button class="kick" data-act="kick" data-cid="${esc(p.cid)}" title="Mời ra">✕</button>` : ''}</span>`).join('');
  $('#rPlayers').innerHTML = html;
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
