/* Binh xập xám (2–4 người). Chủ phòng giữ bài; bài xếp của mọi người chỉ lộ khi tất cả đã binh xong. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot } from '../../core/bots.js';
import { broadcast, pname, sendTo } from '../../core/host.js';
import { render } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { CHI, bestArrange, chiName, isFoul, scoreAll, sortDesc, strengths } from './rules.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'], SUITS = ['♠', '♣', '♦', '♥'];
const data = () => G.bnData || (G.bnData = { hands: {}, arr: {} });
const save = () => G.local || LS.set('bc_binh', { code: G.code, d: data() });
const plus = (n) => (n > 0 ? '+' : '') + n;

/* ---------- chủ phòng ---------- */
function sendHandTo(cid) {
  const hand = data().arr[cid] || data().hands[cid];
  if (!hand) return;
  if (cid === G.cid) render(); else sendTo(cid, { t: 'bnhand', round: G.st.round, hand });
}
function hostStart() {
  const st = G.st, order = st.players.filter((p) => p.online).map((p) => p.cid).slice(0, 4);
  if (order.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => i));
  G.bnData = { hands: Object.fromEntries(order.map((c) => [c, deck.splice(0, 13)])), arr: {} };
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.bn = { order, done: {}, shown: {}, score: null, winners: [] };
  save(); order.forEach(sendHandTo); broadcast();
}
function hostSubmit(cid, a) {
  const st = G.st, bn = st.bn, h = data().hands[cid];
  if (st.phase !== 'playing' || !bn || !h || bn.done[cid]) return;
  if (!Array.isArray(a) || a.length !== 13 || new Set(a).size !== 13 || !a.every((i) => h.includes(i))) return;
  data().arr[cid] = a.slice(); bn.done[cid] = true; save();
  if (bn.order.every((c) => bn.done[c])) {
    bn.shown = data().arr;
    bn.score = scoreAll(bn.order, bn.shown);
    const top = Math.max(...bn.order.map((c) => bn.score[c]));
    bn.winners = top > 0 ? bn.order.filter((c) => bn.score[c] === top) : [];
    bn.winners.forEach((c) => { const p = st.players.find((x) => x.cid === c); if (p) p.wins++; });
    st.phase = 'ended';
  }
  broadcast();
}
const offline = () => G.st.bn.order.filter((c) => !G.st.bn.done[c] && G.st.players.some((p) => p.cid === c && !p.online && !p.bot));

/* ---------- bài của mình ---------- */
const myHand = () => (G.role === 'host' ? data().arr[G.cid] || data().hands[G.cid] : G.bnRound === G.st.round && G.bnHand) || [];
function mine() {
  const k = G.code + ':' + G.st.round, h = myHand();
  if (h.length !== 13) return null;
  if (!G.bnMine || G.bnMine.k !== k) G.bnMine = { k, a: G.st.bn.done[G.cid] ? h.slice() : sortDesc(h), sel: null };
  return G.bnMine;
}
function submit() {
  const m = mine();
  if (!m) return;
  if (isFoul(m.a)) { toast('Đang binh lủng! Chi 1 ≥ chi 2 ≥ chi 3'); return; }
  if (G.role === 'host') hostSubmit(G.cid, m.a);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'bnsubmit', arr: m.a });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}

/* ---------- giao diện ---------- */
const card = (id, cls, i) => `<div class="pc${(id & 3) > 1 ? ' red' : ''}${cls}"${i == null ? '' : ` data-i="${i}"`}><span class="r">${RANKS[id >> 2]}</span><span class="s">${SUITS[id & 3]}</span><span class="bg">${SUITS[id & 3]}</span></div>`;
function rows(a, small, sel) {
  const s = strengths(a);
  return CHI.map(([x, y], k) => `<small>Chi ${k + 1}: <b>${chiName(s[k])}</b></small><div class="bnrow">${a.slice(x, y).map((id, j) =>
    card(id, (small ? ' sm' : '') + (sel === x + j ? ' sel' : ''), small ? null : x + j)).join('')}</div>`).join('');
}
function renderGame() {
  const st = G.st, bn = st.bn, box = $('#rBinh');
  if (!bn) { box.innerHTML = ''; return; }
  const seats = bn.order.filter((c) => c !== G.cid).map((c) => `<div class="xds${bn.winners.includes(c) ? ' win' : ''}">
    <div class="xdh"><b>${esc(pname(c))}</b>${bn.score ? ` <b class="tag">${plus(bn.score[c])} chi</b>` : ''}</div>
    ${bn.shown[c] ? (isFoul(bn.shown[c]) ? '<small class="bad">Binh lủng</small>' : '') + rows(bn.shown[c], true) : `<small>${bn.done[c] ? '✅ đã binh xong' : 'đang xếp bài…'}</small>`}</div>`).join('');
  const m = bn.order.includes(G.cid) && mine(), done = bn.done[G.cid];
  box.innerHTML = `<div class="xdrow">${seats}</div>` + (m ? `<div class="xdme${bn.winners.includes(G.cid) ? ' win' : ''}">
    <div class="xdh"><b>Bài của bạn</b>${bn.score ? ` <b class="tag">${plus(bn.score[G.cid])} chi</b>` : ''}</div>
    ${rows(m.a, false, m.sel)}
    <div class="xdpts">${done ? 'Đã binh xong' : isFoul(m.a) ? '⚠️ Đang binh lủng' : 'Chạm 2 lá để đổi chỗ'}</div></div>` : '<p class="hint center">Bạn đang xem ván này.</p>');
}
function renderBar(bar) {
  const bn = G.st.bn;
  if (!bn) return;
  if (bn.order.includes(G.cid) && !bn.done[G.cid]) {
    bar.innerHTML = '<div class="two"><button class="ghostbtn" data-act="bnauto">XẾP TỰ ĐỘNG</button><button class="btn red" data-act="bndone">BINH XONG</button></div>';
  } else {
    bar.innerHTML = '<p class="hint center" style="margin:6px">Chờ mọi người binh xong…</p>' +
      (G.role === 'host' && offline().length ? '<button class="btn big" data-act="bnskip">XẾP HỘ NGƯỜI MẤT KẾT NỐI</button>' : '');
  }
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `<details class="card how"><summary>Luật Binh xập xám (chạm để xem)</summary><ol>
      <li>Mỗi người 13 lá, xếp thành <b>chi 1</b> (5 lá), <b>chi 2</b> (5 lá), <b>chi 3</b> (3 lá). Chi 1 ≥ chi 2 ≥ chi 3, sai là <b>binh lủng</b>.</li>
      <li>So từng chi với từng người: thắng +1 chi, thua −1. Thắng cả 3 chi (<b>sập hầm</b>) nhân đôi.</li>
      <li>Thưởng: chi 3 sám cô 3 chi; chi 2 cù lũ 2, tứ quý 8, thùng phá sảnh 10; chi 1 tứ quý 4, thùng phá sảnh 5.</li>
      <li>Ai được nhiều chi nhất thắng ván và nhận 🏆.</li></ol></details>
    ${host ? botCardHtml(st, { noLevel: true }) + `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>CHIA BÀI</button>` : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
function renderOver(el, host) {
  const st = G.st, bn = st.bn;
  if (!bn || !bn.score) { el.hidden = true; return; }
  const list = [...bn.order].sort((a, b) => bn.score[b] - bn.score[a]).map((c) => `<div class="srow"><span>${bn.winners.includes(c) ? '🏆 ' : ''}${esc(pname(c))}</span><b>${plus(bn.score[c])} chi</b></div>`).join('');
  el.innerHTML = `<div class="modal"><div class="big">🃏</div><h2>${bn.winners.length ? esc(bn.winners.map(pname).join(', ')) + ' thắng!' : 'Hòa nhau!'}</h2>
    <div class="scores">${list}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem bài</button></div>`;
}
function onState(st) {
  const bn = st.bn, prev = G.bnPrev;
  const cur = G.bnPrev = bn ? { round: st.round, phase: st.phase, n: Object.keys(bn.done).length } : null;
  if (!cur) return;
  if (st.phase === 'playing' && (!prev || prev.round !== cur.round)) Snd.sfx('cardDeal');
  else if (prev && st.phase === 'playing' && cur.n > prev.n) Snd.sfx('cardflick');
  if (st.phase === 'ended' && prev && prev.phase === 'playing') {
    const won = bn.winners.includes(G.cid);
    Snd.sfx(won ? 'win' : 'other');
    if (won) { vibrate([80, 60, 80]); confetti(); }
  }
}

registerGame({
  id: 'binh', title: 'BINH XẬP XÁM', name: 'Binh xập xám', icon: '🃏', cardTitle: 'Binh xập xám', blurb: '2–4 người · 13 lá xếp 3 chi, so bài ăn chi',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và tính chi. Gửi mã phòng cho người chơi cùng (2–4 người).',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rBinh',
  bots: true,
  botTurn: (st) => (st.bn && st.bn.order.find((c) => !st.bn.done[c] && st.players.some((p) => p.cid === c && p.bot))) || null,
  botAct: (cid) => hostSubmit(cid, bestArrange(data().hands[cid])),
  quietActs: ['bndone', 'bnauto'],
  hostStart, renderLobby, renderGame, renderOver, renderBar, onState,
  onPlayerJoined: sendHandTo,
  onResume() { const s = LS.get('bc_binh', null); if (s && s.code === G.code) G.bnData = s.d; },
  resetLocal() { G.bnData = null; G.bnHand = null; G.bnRound = null; G.bnMine = null; G.bnPrev = null; },
  hostMessage(cid, m) { if (m.t !== 'bnsubmit') return false; hostSubmit(cid, m.arr); return true; },
  guestMessage(m) {
    if (m.t !== 'bnhand') return false;
    G.bnHand = Array.isArray(m.hand) ? m.hand.filter((i) => Number.isInteger(i) && i >= 0 && i < 52) : [];
    G.bnRound = m.round;
    if (G.st.bn && G.st.bn.done[G.cid]) G.bnMine = null;      // đã được xếp hộ lúc mất kết nối: bỏ bản xếp dở trên máy, hiện đúng bài đã nộp
    render(); return true;
  },
  onTap(e) {
    const el = e.target.closest && e.target.closest('#rBinh .pc[data-i]');
    if (!el) return false;
    const m = G.st.bn && G.st.phase === 'playing' && !G.st.bn.done[G.cid] && mine();
    if (!m) return true;
    const i = Number(el.dataset.i);
    if (m.sel == null) m.sel = i;
    else { [m.a[i], m.a[m.sel]] = [m.a[m.sel], m.a[i]]; m.sel = null; }
    Snd.sfx('cardflick'); render(); return true;
  },
  actions: {
    bndone: submit,
    bnauto() { const m = mine(); if (m) { m.a = bestArrange(m.a); m.sel = null; render(); } },
    bnskip() { if (G.role === 'host') offline().forEach((c) => hostSubmit(c, bestArrange(data().hands[c]))); },
    botadd: hostAddBot, botdel: hostRemoveBot,
  },
});
