/* Domino (2–4 người). Chủ phòng giữ bài trên tay và nọc của mọi người. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot } from '../../core/bots.js';
import { broadcast, pname, sendTo } from '../../core/host.js';
import { render } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { TILES, fits, pips, place, weight } from './rules.js';

const data = () => G.dmData || (G.dmData = { hands: {}, stock: [] });
const save = () => G.local || LS.set('bc_domino', { code: G.code, d: data() });

/* ---------- chủ phòng ---------- */
function sendHandTo(cid) {
  const hand = data().hands[cid];
  if (!hand) return;
  if (cid === G.cid) render(); else sendTo(cid, { t: 'dmhand', round: G.st.round, hand });
}
function hostStart() {
  const st = G.st, order = st.players.filter((p) => p.online).map((p) => p.cid).slice(0, 4);
  if (order.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const deck = shuffle(TILES.map((_, i) => i));
  const hands = Object.fromEntries(order.map((c) => [c, deck.splice(0, 7)]));
  G.dmData = { hands, stock: deck };
  /* người thắng ván trước đi đầu; không có thì ai giữ đôi lớn nhất */
  const last = st.dm && st.dm.winners.length === 1 ? order.indexOf(st.dm.winners[0]) : -1;
  const best = order.map((c) => Math.max(...hands[c].map(weight)));
  const turn = last >= 0 ? last : best.indexOf(Math.max(...best));
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.dm = { order, turn, chain: [], counts: Object.fromEntries(order.map((c) => [c, 7])), stock: deck.length, passes: 0, shown: {}, winners: [], note: pname(order[turn]) + ' đi trước' };
  save(); order.forEach(sendHandTo); broadcast();
}
function finish(winners, note) {
  const st = G.st, dm = st.dm;
  st.phase = 'ended'; dm.winners = winners; dm.shown = data().hands; dm.note = note;
  winners.forEach((c) => { const p = st.players.find((x) => x.cid === c); if (p) p.wins++; });
}
function hostMove(cid, m) {
  const st = G.st, dm = st.dm, h = data().hands[cid];
  if (st.phase !== 'playing' || !dm || !h || dm.order[dm.turn] !== cid) return;
  let drew = false;
  if (m.kind === 'play') {
    const chain = h.includes(m.tile) && place(dm.chain, m.tile, m.side);
    if (!chain) return;
    h.splice(h.indexOf(m.tile), 1); dm.chain = chain; dm.passes = 0;
    dm.note = pname(cid) + ' đánh ' + TILES[m.tile].join('-');
  } else {
    if (h.some((id) => fits(dm.chain, id).length)) return;
    if (data().stock.length) { h.push(data().stock.pop()); drew = true; dm.note = pname(cid) + ' bốc 1 quân'; }
    else { dm.passes++; dm.note = pname(cid) + ' bỏ lượt'; }
  }
  dm.counts[cid] = h.length; dm.stock = data().stock.length;
  if (!h.length) finish([cid], pname(cid) + ' hết bài trước!');
  else if (dm.passes >= dm.order.length) {
    const low = Math.min(...dm.order.map((c) => pips(data().hands[c])));
    finish(dm.order.filter((c) => pips(data().hands[c]) === low), 'Bí cờ! Ít nút nhất thắng');
  } else if (!drew) dm.turn = (dm.turn + 1) % dm.order.length;
  save(); sendHandTo(cid); broadcast();
}
function autoMove(cid) {
  const chain = G.st.dm.chain;
  const id = data().hands[cid].filter((t) => fits(chain, t).length).sort((a, b) => weight(b) - weight(a))[0];
  hostMove(cid, id == null ? { kind: 'draw' } : { kind: 'play', tile: id, side: fits(chain, id)[0] });
}

/* ---------- giao diện ---------- */
const myHand = () => (G.role === 'host' ? data().hands[G.cid] : G.dmRound === G.st.round && G.dmHand) || [];
const DOTS = ['', '4', '08', '048', '0268', '02468', '023568'];
const half = (n) => `<i>${[0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => (DOTS[n].includes(k) ? '<b></b>' : '<u></u>')).join('')}</i>`;
const tile = ([a, b], cls = '', id) => `<span class="dmt${cls}"${id == null ? '' : ` data-t="${id}"`}>${half(a)}${half(b)}</span>`;
const row = (html) => `<div class="dmrow">${html}</div>`;

function renderGame() {
  const st = G.st, dm = st.dm, box = $('#rDomino');
  if (!dm) { box.innerHTML = ''; return; }
  const cur = st.phase === 'playing' ? dm.order[dm.turn] : null;
  const cls = (c) => (cur === c ? ' turn' : '') + (dm.winners.includes(c) ? ' win' : '');
  const seats = dm.order.filter((c) => c !== G.cid).map((c) => `<div class="xds${cls(c)}"><div class="xdh"><b>${esc(pname(c))}</b></div>
    ${dm.shown[c] ? row(dm.shown[c].map((id) => tile(TILES[id])).join('')) : `<small>${dm.counts[c]} quân</small>`}</div>`).join('');
  const mine = myHand().map((id) => tile(TILES[id], ' pick' + (G.dmSel === id ? ' sel' : '') + (cur === G.cid && !fits(dm.chain, id).length ? ' dim' : ''), id)).join('');
  box.innerHTML = `<div class="xdrow">${seats}</div>
    <div class="felt"><div class="who">${esc(dm.note)}</div>${row(dm.chain.map(([a, b]) => tile([a, b], a === b ? '' : ' h')).join(''))}<div class="note">Nọc: ${dm.stock} quân</div></div>
    ${dm.order.includes(G.cid) ? `<div class="xdme${cls(G.cid)}"><div class="xdh"><b>Bài của bạn</b></div>${row(mine)}</div>` : '<p class="hint center">Bạn đang xem ván này.</p>'}`;
}
function renderBar(bar) {
  const dm = G.st.dm;
  if (!dm) return;
  const cur = dm.order[dm.turn], h = myHand(), hint = (t) => `<p class="hint center" style="margin:6px">${t}</p>`;
  if (cur !== G.cid) {
    const off = G.role === 'host' && G.st.players.some((p) => p.cid === cur && !p.online && !p.bot);
    bar.innerHTML = hint('Tới lượt ' + esc(pname(cur)) + '…') + (off ? '<button class="btn big" data-act="dmskip">ĐÁNH HỘ (mất kết nối)</button>' : '');
  } else if (h.includes(G.dmSel) && fits(dm.chain, G.dmSel).length === 2) {
    bar.innerHTML = `<div class="two"><button class="btn red" data-act="dmside" data-v="0">◀ ĐẦU TRÁI (${dm.chain[0][0]})</button><button class="btn red" data-act="dmside" data-v="1">ĐẦU PHẢI (${dm.chain[dm.chain.length - 1][1]}) ▶</button></div>`;
  } else if (h.some((id) => fits(dm.chain, id).length)) bar.innerHTML = hint('Tới lượt bạn: chạm quân để đánh');
  else bar.innerHTML = `<button class="btn big" data-act="dmdraw">${dm.stock ? 'BỐC QUÂN' : 'BỎ LƯỢT'}</button>`;
}
function act(m) {
  G.dmSel = null;
  if (G.role === 'host') hostMove(G.cid, m);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'dmmove', ...m });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `<details class="card how"><summary>Luật Domino (chạm để xem)</summary><ol>
      <li>Mỗi người 7 quân, lần lượt đánh quân khớp số với một trong hai đầu dây.</li>
      <li>Không có quân khớp thì <b>bốc nọc</b> tới khi đánh được; hết nọc thì bỏ lượt.</li>
      <li>Ai hết bài trước thắng. Nếu cả bàn bí, ai còn <b>ít nút nhất</b> thắng.</li></ol></details>
    ${host ? botCardHtml(st, { noLevel: true }) + `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>CHIA BÀI</button>` : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
function renderOver(el, host) {
  const dm = G.st.dm;
  if (!dm || G.st.phase !== 'ended') { el.hidden = true; return; }
  const list = dm.order.map((c) => `<div class="srow"><span>${dm.winners.includes(c) ? '🏆 ' : ''}${esc(pname(c))}</span><b>còn ${pips(dm.shown[c])} nút</b></div>`).join('');
  el.innerHTML = `<div class="modal"><div class="big">🀄</div><h2>${esc(dm.winners.map(pname).join(', '))} thắng!</h2><p class="hint">${esc(dm.note)}</p><div class="scores">${list}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button></div>`;
}
function onState(st) {
  const dm = st.dm, prev = G.dmPrev;
  const cur = G.dmPrev = dm ? { round: st.round, phase: st.phase, n: dm.chain.length, turn: dm.turn } : null;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round;
  if (fresh || prev.turn !== cur.turn) G.dmSel = null;
  if (st.phase === 'playing' && fresh) Snd.sfx('cardDeal');
  else if (prev && cur.n > prev.n) Snd.sfx('cardflick');
  if (st.phase === 'ended' && prev && prev.phase === 'playing') {
    const won = dm.winners.includes(G.cid);
    Snd.sfx(won ? 'win' : 'other');
    if (won) { vibrate([80, 60, 80]); confetti(); }
  }
}

registerGame({
  id: 'domino', title: 'DOMINO', name: 'Domino', icon: '🀄', cardTitle: 'Domino', blurb: '2–4 người · nối số, hết quân trước thắng',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–4 người).',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rDomino',
  bots: true,
  botTurn: (st) => (st.dm && st.players.some((p) => p.cid === st.dm.order[st.dm.turn] && p.bot) ? st.dm.order[st.dm.turn] : null),
  botAct: autoMove,
  hostStart, renderLobby, renderGame, renderOver, renderBar, onState,
  onPlayerJoined: sendHandTo,
  onResume() { const s = LS.get('bc_domino', null); if (s && s.code === G.code) G.dmData = s.d; },
  resetLocal() { G.dmData = null; G.dmHand = null; G.dmRound = null; G.dmSel = null; G.dmPrev = null; },
  hostMessage(cid, m) { if (m.t !== 'dmmove') return false; hostMove(cid, m); return true; },
  guestMessage(m) {
    if (m.t !== 'dmhand') return false;
    G.dmHand = Array.isArray(m.hand) ? m.hand.filter((i) => TILES[i]) : [];
    G.dmRound = m.round; render(); return true;
  },
  onTap(e) {
    const el = e.target.closest && e.target.closest('#rDomino .dmt[data-t]');
    if (!el) return false;
    const dm = G.st.dm;
    if (!dm || G.st.phase !== 'playing' || dm.order[dm.turn] !== G.cid) return true;
    const id = Number(el.dataset.t), sides = fits(dm.chain, id), c = dm.chain;
    if (!sides.length) toast('Quân này không khớp đầu nào');
    else if (!c.length || sides.length === 1 || c[0][0] === c[c.length - 1][1]) act({ kind: 'play', tile: id, side: sides[0] });
    else { G.dmSel = id; render(); }
    return true;
  },
  actions: {
    dmside(b) { if (G.dmSel != null) act({ kind: 'play', tile: G.dmSel, side: Number(b.dataset.v) }); },
    dmdraw() { act({ kind: 'draw' }); },
    dmskip() { if (G.role === 'host') autoMove(G.st.dm.order[G.st.dm.turn]); },
    botadd: hostAddBot, botdel: hostRemoveBot,
  },
});
