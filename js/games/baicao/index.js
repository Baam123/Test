/* Trò Bài cào (2–6 người): không có cái. Mỗi người được 3 lá úp, tự "cào" (chạm lật từng lá) rồi bấm Mở bài.
   Chủ phòng giữ bộ bài; bài của ai chỉ công khai khi người đó mở. Khi mọi người đã mở, điểm cao nhất thắng (3 tây hơn mọi điểm). */
import { Snd } from '../../core/audio.js';
import { fxDiff } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot } from '../../core/bots.js';
import { broadcast, pname, sendTo } from '../../core/host.js';
import { render } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { HAND_SIZE, MAX_PLAYERS, RANKS, SUITS, handName, isTay3, newDeck, rankHands } from './rules.js';

/* ---------- dữ liệu riêng của chủ phòng ----------
   Bài của mọi người nằm trong G.baData (không nằm trong G.st vì G.st được gửi cho cả phòng).
   Trò tự lưu vào bộ nhớ máy để chủ phòng tải lại trang vẫn mở lại được ván đang chơi. */
const SAVE_KEY = 'bc_ba';
const data = () => G.baData || (G.baData = { hands: {} });
const hands = () => data().hands;
const persist = () => {
  if (G.role !== 'host' || G.local || !G.st.ba || !Object.keys(hands()).length) return;
  LS.set(SAVE_KEY, { code: G.code, round: G.st.round, hands: hands() });
};

/* ---------- chủ phòng ---------- */
export function sendHandTo(cid) {
  const h = hands()[cid];
  if (!h) return;
  if (cid === G.cid) { render(); return; }
  sendTo(cid, { t: 'bahand', round: G.st.round, hand: h });
}
export function sendHands() { Object.keys(hands()).forEach(sendHandTo); }

export function hostStartBA() {
  const st = G.st;
  const order = st.players.filter((p) => p.online).map((p) => p.cid);
  if (order.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const deck = shuffle(newDeck()), hs = {};
  order.forEach((c) => { hs[c] = Array.from({ length: HAND_SIZE }, () => deck.pop()); });
  G.baData = { hands: hs };
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.ba = { order, opened: {}, shown: {}, results: null, winners: [], note: 'Chạm từng lá để cào, rồi bấm Mở bài' };
  sendHands();
  broadcast();
}

/* Một người mở bài: bài của họ thành công khai. Mọi người mở hết thì tính điểm. */
export function hostBAOpen(cid) {
  const st = G.st, ba = st.ba;
  if (st.phase !== 'playing' || !ba || !ba.order.includes(cid) || ba.opened[cid]) return;
  const h = hands()[cid];
  if (!h) return;
  ba.opened[cid] = true; ba.shown[cid] = h.slice();
  ba.note = pname(cid) + ' đã mở bài';
  if (ba.order.every((c) => ba.opened[c])) baFinish(); else broadcast();
}
function baFinish() {
  const st = G.st, ba = st.ba, hs = hands();
  const r = rankHands(ba.order, hs);
  ba.results = r.rank; ba.winners = r.winners;
  r.winners.forEach((c) => { const p = st.players.find((x) => x.cid === c); if (p) p.wins++; });
  ba.note = r.winners.length === 1
    ? pname(r.winners[0]) + ' thắng với ' + handName(hs[r.winners[0]])
    : r.winners.map(pname).join(', ') + ' hòa nhau với ' + handName(hs[r.winners[0]]) + ', cùng nhận 🏆';
  st.phase = 'ended';
  broadcast();
}
export function hostBASkip() {            // mở bài hộ những người đang mất kết nối
  const st = G.st, ba = st.ba;
  if (!ba || st.phase !== 'playing') return;
  ba.order.filter((c) => !ba.opened[c] && st.players.some((p) => p.cid === c && !p.online && !p.bot)).forEach((c) => hostBAOpen(c));
}
export function baOnResume() {
  const s = LS.get(SAVE_KEY, null);
  if (s && s.code === G.code && s.round === G.st.round && s.hands) G.baData = { hands: s.hands };
}

/* ---------- máy ---------- */
/* Máy mở bài sau cùng: chờ mọi người thật (đang online) mở xong rồi mới lần lượt mở, cho hồi hộp */
export function baBotTurn(st) {
  const ba = st.ba;
  if (st.phase !== 'playing' || !ba) return null;
  const isBotP = (c) => st.players.some((p) => p.cid === c && p.bot);
  const humanWaiting = ba.order.some((c) => !ba.opened[c] && !isBotP(c) && st.players.some((p) => p.cid === c && p.online));
  if (humanWaiting) return null;
  return ba.order.find((c) => !ba.opened[c] && isBotP(c)) || null;
}

/* ---------- giao diện ---------- */
export const myHand = () => {
  if (G.role === 'host') return hands()[G.cid] || [];
  return G.baHandRound === G.st.round ? (G.baHand || []) : [];
};
/* lá nào mình đã cào (chỉ trên máy mình, không gửi đi đâu) */
const flips = () => {
  const k = G.code + ':' + G.st.round;
  if (!G.baFlip || G.baFlip.k !== k) G.baFlip = { k, f: Array(HAND_SIZE).fill(false) };
  return G.baFlip.f;
};
const cardHtml = (id, cls, k, fx, extra) => {
  const sd = id & 3, red = sd >= 2;
  return `<div class="pc${red ? ' red' : ''}${cls ? ' ' + cls : ''}"${k ? ` data-k="${k}${id}" data-fx="${fx || 'pop'}"` : ''}${extra || ''}><span class="r">${RANKS[id >> 2]}</span><span class="s">${SUITS[sd]}</span><span class="bg">${SUITS[sd]}</span></div>`;
};
const backs = (n, who) => '<div class="tcards">' + Array.from({ length: n }, (_, i) => `<div class="pc sm back" data-k="b${who}-${i}" data-fx="fly"></div>`).join('') + '</div>';

export function renderLobbyBA(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Bài cào (chạm để xem)</summary><ol>
        <li>Mỗi người được chia <b>3 lá úp</b> và chỉ thấy bài của mình. Chạm từng lá để <b>cào</b> xem, xong bấm <b>Mở bài</b> cho mọi người cùng thấy.</li>
        <li><b>Điểm</b> = tổng 3 lá, chỉ lấy chữ số hàng đơn vị. Át = 1, 2–9 theo số, 10/J/Q/K = 0. Ví dụ 7 + 8 + K = 15 nên được 5 điểm.</li>
        <li><b>3 tây</b> (cả 3 lá đều là J, Q, K) là bộ mạnh nhất, hơn mọi điểm, kể cả 9 điểm.</li>
        <li>Không có cái, không cược tiền: khi mọi người đã mở bài, ai điểm cao nhất thắng ván và nhận 🏆. Bằng điểm nhau là hòa: những người cùng điểm cao nhất đều nhận 🏆.</li>
        <li>Chơi với máy thì máy mở bài sau cùng, sau khi mọi người thật đã mở.</li>
      </ol></details>
    ${host ? botCardHtml(st, { noLevel: true }) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>CHIA BÀI</button>
         <p class="hint center">${online < 2 ? `Cần ít nhất 2 người trong phòng (tối đa ${MAX_PLAYERS}).` : 'Đủ người rồi, chia bài thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}

export function renderBA() {
  const st = G.st, ba = st.ba, box = $('#rBA');
  if (!ba) { box.innerHTML = ''; return; }
  const ended = st.phase === 'ended', playing = st.phase === 'playing';
  const others = ba.order.filter((c) => c !== G.cid);
  const seats = others.map((c) => {
    const p = st.players.find((x) => x.cid === c) || { name: '?', online: false };
    const face = ba.shown[c], won = ended && ba.winners.includes(c);
    const text = face ? handName(face) : (p.online ? 'đang cào…' : 'mất kết nối');
    const cls = won || (face && isTay3(face)) ? 'good' : '';
    return `<div class="xds${won ? ' win' : ''}${p.online ? '' : ' off'}"><div class="xdh"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}</b>${won ? ' <b class="tag">THẮNG</b>' : ''}</div>
      ${face ? `<div class="tcards">${face.map((i) => cardHtml(i, 'sm', 'f', 'flip')).join('')}</div>` : backs(HAND_SIZE, c)}
      <small class="${cls}">${esc(text)}</small></div>`;
  }).join('');
  const me = ba.order.includes(G.cid), hand = myHand(), opened = !!ba.opened[G.cid], f = flips();
  const allUp = hand.length === HAND_SIZE && (opened || f.every(Boolean));
  const mine = hand.map((id, i) => {
    const up = opened || f[i];
    return up ? cardHtml(id, '', 'hf', 'flip', ` data-i="${i}"`) : `<div class="pc back" data-k="hb${i}" data-fx="pop" data-i="${i}"></div>`;
  }).join('');
  const myWin = ended && ba.winners.includes(G.cid);
  box.innerHTML = `<div class="xdrow${others.length > 2 ? ' g3' : ''}">${seats}</div>
    <div class="felt"><div class="who">${esc(ba.note || '')}</div>${playing ? `<div class="note">${Object.keys(ba.opened).length}/${ba.order.length} người đã mở bài</div>` : ''}</div>
    ${me ? `<div class="xdme${myWin ? ' win' : ''}"><div class="xdh"><b>${esc(pname(G.cid))} (bạn)</b>${opened ? ' <b class="tag con">ĐÃ MỞ</b>' : ''}${myWin ? ' <b class="tag">THẮNG</b>' : ''}</div>
      <div class="bahand${opened ? ' done' : ''}">${mine}</div>
      <div class="xdpts">${allUp ? 'Điểm: ' + esc(handName(hand)) : (hand.length ? 'Chạm từng lá để cào' : '')}</div></div>`
      : '<p class="hint center">Bạn đang xem ván này.</p>'}`;
  fxDiff(box, 'ba', G.code + ':' + st.round);
}
export function renderBABar(bar) {
  const st = G.st, ba = st.ba;
  if (!ba) return;
  const me = ba.order.includes(G.cid);
  if (me && !ba.opened[G.cid]) {
    bar.innerHTML = '<div class="two"><button class="ghostbtn" data-act="baflip">XEM HẾT</button><button class="btn red" data-act="baopen">MỞ BÀI</button></div>';
    return;
  }
  const waiting = ba.order.filter((c) => !ba.opened[c]);
  const offline = waiting.filter((c) => st.players.some((p) => p.cid === c && !p.online && !p.bot));
  bar.innerHTML = `<p class="hint center" style="margin:6px">${waiting.length ? 'Chờ ' + esc(waiting.map(pname).join(', ')) + ' mở bài…' : ''}</p>` +
    (G.role === 'host' && offline.length ? `<button class="btn big" data-act="baskip">MỞ BÀI HỘ ${esc(offline.map(pname).join(', '))} (mất kết nối)</button>` : '');
}
export function renderOverBA(el, host) {
  const st = G.st, ba = st.ba;
  if (!ba || !ba.results) { el.hidden = true; return; }
  const one = ba.winners.length === 1;
  const rows = ba.results.map((r) => `<div class="srow"><span>${ba.winners.includes(r.cid) ? '🏆 ' : ''}${esc(pname(r.cid))}</span><b>${esc(handName(ba.shown[r.cid]))}</b></div>`).join('');
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">🎴</div><h2>${one ? esc(pname(ba.winners[0])) + ' thắng!' : 'Hòa nhau!'}</h2>
    <p class="hint">${esc(ba.note || '')}</p>
    <div class="scores">${rows}</div><div class="scores">${total}</div>
    ${host
      ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ (thêm/bớt máy)</button>'
      : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}

function send(m) {
  if (G.role === 'host') return false;
  if (G.hostConn && G.hostConn.open) { G.hostConn.send(m); return true; }
  toast('Đang mất kết nối, thử lại sau giây lát'); return true;
}

/* âm thanh, rung, pháo giấy mỗi khi trạng thái đổi */
export function baOnState(st) {
  const ba = st.ba;
  if (st.phase === 'lobby' && G.role !== 'host') { G.baHand = []; G.baHandRound = null; }
  persist();
  const cur = ba ? { round: st.round, phase: st.phase, n: Object.keys(ba.opened).length } : null, prev = G.baPrev;
  G.baPrev = cur;
  if (!ba || !cur) return;
  const out = [];
  const fresh = !prev || prev.round !== cur.round;
  if (st.phase === 'playing' && fresh) out.push('cardDeal');
  else if (prev && !fresh && cur.n > prev.n) out.push('cardflick');
  if (st.phase === 'ended' && prev && prev.phase === 'playing' && ba.results) {
    const iWon = ba.winners.includes(G.cid);
    out.push(iWon ? 'win' : 'other');
    if (ba.order.some((c) => ba.shown[c] && isTay3(ba.shown[c]))) setTimeout(() => Snd.sfx('kinh'), 350);
    if (iWon) { vibrate([80, 60, 80]); confetti(); }
  }
  out.forEach((nm) => Snd.sfx(nm));
}
export function baGuestMessage(m) {
  if (m.t !== 'bahand') return false;
  G.baHand = Array.isArray(m.hand) ? m.hand.filter((i) => Number.isInteger(i) && i >= 0 && i < 52).slice(0, HAND_SIZE) : [];
  G.baHandRound = m.round;
  render();
  return true;
}
export function baHostMessage(cid, m) {
  if (m.t === 'baopen') { hostBAOpen(cid); return true; }
  return false;
}
export function baResetLocal() { G.baData = { hands: {} }; G.baHand = []; G.baHandRound = null; G.baPrev = null; G.baFlip = null; LS.del(SAVE_KEY); }

registerGame({
  id: 'baicao', title: 'BÀI CÀO', name: 'Bài cào', icon: '🎴', cardTitle: 'Bài cào', blurb: '2–6 người · cào 3 lá, điểm cao nhất thắng, 3 tây',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–6 người). Không có cái, ai điểm cao nhất thắng.',
  maxPlayers: MAX_PLAYERS, joinMidGame: false, kickMidGame: false, panel: '#rBA',
  bots: true, botTurn: baBotTurn, botAct: (cid) => hostBAOpen(cid),
  quietActs: ['baopen', 'baflip'],
  hostStart: hostStartBA, onPlayerJoined: sendHandTo, onResume: baOnResume, resetLocal: baResetLocal, onState: baOnState,
  renderLobby: renderLobbyBA, renderGame: () => renderBA(), renderOver: renderOverBA, renderBar: (bar) => renderBABar(bar),
  hostMessage: baHostMessage, guestMessage: baGuestMessage,
  onTap(e) {
    const el = e.target.closest && e.target.closest('#rBA .bahand .pc[data-i]');
    if (!el) return false;
    const ba = G.st.ba;
    if (!ba || G.st.phase !== 'playing' || ba.opened[G.cid]) return true;
    const i = Number(el.dataset.i), f = flips();
    if (i >= 0 && i < HAND_SIZE) { f[i] = !f[i]; Snd.sfx('cardflick'); render(); }
    return true;
  },
  actions: {
    baopen() { if (G.role === 'host') hostBAOpen(G.cid); else send({ t: 'baopen' }); },
    baflip() { flips().fill(true); Snd.sfx('cardflick'); render(); },
    baskip() { if (G.role === 'host') hostBASkip(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
  },
});
