/* Trò Xì dách (2–5 người): chủ phòng giữ bộ bài và luật, mỗi người chỉ thấy bài của mình */
import { Snd } from '../../core/audio.js';
import { fxDiff } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, sendTo, toastTo } from '../../core/host.js';
import { render, renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { MIN_CAI, MIN_CON, RANKS, SUITS, botDecide, canHit, canStand, compare, handName, kind, newDeck, pickDealer, total } from './rules.js';

/* ---------- chủ phòng ---------- */
const hands = () => G.xdData.hands;
export function sendHandTo(cid) {
  const h = hands()[cid];
  if (!h) return;
  if (cid === G.cid) { render(); return; }
  sendTo(cid, { t: 'xdhand', round: G.st.round, hand: h });
}
export function sendHands() { Object.keys(hands()).forEach(sendHandTo); }
const isSpecial = (h) => { const k = kind(h).k; return k === 'xb' || k === 'xd'; };

export function hostStartXD() {
  const st = G.st;
  const ps = st.players.filter((p) => p.online);
  if (ps.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const dealer = pickDealer(ps, st.xdVotes, st.xdDealer);
  const di = ps.findIndex((p) => p.cid === dealer);
  const cons = [...ps.slice(di + 1), ...ps.slice(0, di)].map((p) => p.cid);
  const order = [...cons, dealer];
  const deck = shuffle(newDeck()), hs = {};
  order.forEach((c) => { hs[c] = [deck.pop(), deck.pop()]; });
  G.xdData = { hands: hs, deck };
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.xdDealer = dealer;
  const xd = { dealer, order, turn: null, counts: {}, status: {}, shown: {}, reveal: null, results: null, note: '' };
  order.forEach((c) => { xd.counts[c] = 2; xd.status[c] = 'wait'; });
  st.xd = xd;
  sendHands();
  if (isSpecial(hs[dealer])) {
    xd.shown[dealer] = hs[dealer].slice(); xd.status[dealer] = kind(hs[dealer]).k;
    xdFinish('Cái ' + pname(dealer) + ' có ' + handName(hs[dealer]) + '!'); return;
  }
  cons.forEach((c) => { if (isSpecial(hs[c])) { xd.shown[c] = hs[c].slice(); xd.status[c] = kind(hs[c]).k; } });
  xd.note = 'Cái là ' + pname(dealer);
  const sp = cons.filter((c) => xd.status[c] !== 'wait');
  if (sp.length) xd.note += ' · ' + sp.map((c) => pname(c) + ' có ' + handName(hs[c])).join(', ');
  xdAdvance();
}
/* Tìm người kế tiếp cần đi, hoặc kết thúc ván. Luôn kết thúc bằng broadcast. */
export function xdAdvance() {
  const xd = G.st.xd, cons = xd.order.filter((c) => c !== xd.dealer);
  const pend = cons.filter((c) => xd.status[c] === 'wait');
  if (pend.length) { xd.turn = pend[0]; broadcast(); return; }
  const live = cons.some((c) => xd.status[c] === 'stand' || xd.status[c] === 'nl');
  if (xd.status[xd.dealer] === 'wait' && live) { xd.turn = xd.dealer; broadcast(); return; }
  xdFinish();
}
export function xdFinish(msg) {
  const st = G.st, xd = st.xd, hs = hands();
  xd.turn = null; xd.reveal = {};
  Object.keys(hs).forEach((c) => { xd.reveal[c] = hs[c].slice(); });
  const dealerP = st.players.find((p) => p.cid === xd.dealer);
  xd.results = xd.order.filter((c) => c !== xd.dealer).map((c) => {
    const r = compare(hs[c], hs[xd.dealer]);
    const p = st.players.find((x) => x.cid === c);
    if (r.win === 'con' && p) p.wins += r.mult;
    else if (r.win === 'cai' && dealerP) dealerP.wins += r.mult;
    return { cid: c, win: r.win, mult: r.mult };
  });
  if (msg) xd.note = msg;
  st.phase = 'ended';
  broadcast();
}
function turnCheck(cid) {
  const st = G.st, xd = st.xd;
  if (st.phase !== 'playing' || !xd || xd.turn !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return null; }
  return hands()[cid] || null;
}
export function hostXDHit(cid) {
  const h = turnCheck(cid); if (!h) return;
  const xd = G.st.xd;
  if (!canHit(h)) { toastTo(cid, 'Không rút thêm được nữa'); return; }
  h.push(G.xdData.deck.pop()); xd.counts[cid] = h.length;
  const k = kind(h).k;
  xd.note = pname(cid) + ' rút thêm 1 lá';
  if (k === 'bust') { xd.status[cid] = 'bust'; xd.shown[cid] = h.slice(); xd.note = pname(cid) + ' QUẮC (' + total(h) + ')'; }
  else if (k === 'nl') { xd.status[cid] = 'nl'; xd.shown[cid] = h.slice(); xd.note = pname(cid) + ' NGŨ LINH!'; }
  sendHandTo(cid);
  xdAdvance();
}
export function hostXDStand(cid) {
  const h = turnCheck(cid); if (!h) return;
  const xd = G.st.xd, dealer = cid === xd.dealer;
  if (!canStand(h, dealer)) { toastTo(cid, 'Chưa đủ ' + (dealer ? MIN_CAI : MIN_CON) + ' điểm, phải rút thêm'); return; }
  xd.status[cid] = 'stand'; xd.note = pname(cid) + ' dằn';
  xdAdvance();
}
export function hostXDVote(cid, target) {
  const st = G.st;
  if (!st.players.some((p) => p.cid === cid) || !st.players.some((p) => p.cid === target)) return;
  st.xdVotes = st.xdVotes || {};
  st.xdVotes[cid] = target;
  broadcast();
}
export function hostXDSkip() {          // chơi hộ người đang mất kết nối
  const st = G.st, xd = st.xd;
  if (!xd || st.phase !== 'playing' || !xd.turn) return;
  const cid = xd.turn, p = st.players.find((x) => x.cid === cid);
  if (!p || p.online) return;
  xdBotAct(cid, 'normal');
}
export function xdOnResume() { /* bài nằm trong G.xdData (đã khôi phục từ bộ nhớ) */ }

/* ---------- máy ---------- */
export function xdBotTurn(st) {
  const xd = st.xd;
  return st.phase === 'playing' && xd && xd.turn && st.players.some((p) => p.cid === xd.turn && p.bot) ? xd.turn : null;
}
export function xdBotAct(cid, level) {
  const st = G.st, xd = st.xd;
  if (!xd || st.phase !== 'playing' || xd.turn !== cid) return;
  const h = hands()[cid] || [];
  const act = botDecide(h, cid === xd.dealer, level || st.botLevel || 'normal');
  if (act === 'hit') hostXDHit(cid); else hostXDStand(cid);
  if (G.st.phase === 'playing' && G.st.xd === xd && xd.turn === cid && xd.status[cid] === 'wait' && act === 'hit' && !canHit(h)) hostXDStand(cid);   // phòng hờ không kẹt
}

/* ---------- giao diện ---------- */
export const myHand = () => (G.role === 'host' ? (G.xdData.hands[G.cid] || []) : (G.xdHand || []));
const cardHtml = (id, cls, k, fx) => {
  const sd = id & 3, red = sd >= 2;
  return `<div class="pc${red ? ' red' : ''}${cls ? ' ' + cls : ''}"${k ? ` data-k="${k}${id}" data-fx="${fx || 'pop'}"` : ''}><span class="r">${RANKS[id >> 2]}</span><span class="s">${SUITS[sd]}</span><span class="bg">${SUITS[sd]}</span></div>`;
};
const backs = (n, who) => '<div class="tcards">' + Array.from({ length: n }, (_, i) => `<div class="pc sm back" data-k="b${who}-${i}" data-fx="fly"></div>`).join('') + '</div>';
const STATUS = { stand: 'đã dằn', bust: 'QUẮC', xd: 'XÌ DÁCH', xb: 'XÌ BÀNG', nl: 'NGŨ LINH' };
const STATUS_CLS = { bust: 'bad', xd: 'good', xb: 'good', nl: 'good' };

export function renderLobbyXD(st, host) {
  const online = st.players.filter((p) => p.online).length;
  const humans = st.players.filter((p) => !p.bot && p.online);
  const dealer = pickDealer(st.players.filter((p) => p.online), st.xdVotes, st.xdDealer);
  const votes = {};
  humans.forEach((p) => { const t = st.xdVotes && st.xdVotes[p.cid]; if (t && st.players.some((x) => x.cid === t)) votes[t] = (votes[t] || 0) + 1; });
  const mine = st.xdVotes && st.xdVotes[G.cid];
  const rows = st.players.map((p) => `<div class="row"><span>${p.bot ? '🤖 ' : ''}${esc(p.name)}${p.cid === dealer ? ' <b class="tag">CÁI</b>' : ''}${votes[p.cid] ? ` <small>· ${votes[p.cid]} phiếu</small>` : ''}</span>
      <button class="seg${mine === p.cid ? ' on' : ''}" data-act="xdvote" data-cid="${esc(p.cid)}">${mine === p.cid ? '✓ Đã chọn' : 'Chọn làm cái'}</button></div>`).join('');
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Xì dách (chạm để xem)</summary><ol>
        <li>Một người làm <b>cái</b>, những người còn lại là <b>con</b>. Mỗi người được chia 2 lá và chỉ thấy bài của mình. Mỗi con so điểm với cái.</li>
        <li>Điểm: 2–10 tính theo số, J/Q/K = 10, Át = 1 hoặc 11. Gần 21 nhất thì thắng. <b>Quắc</b> (quá 21) là thua.</li>
        <li>Con phải có từ <b>16 điểm</b> mới được dằn, cái phải từ <b>15 điểm</b>. Tối đa 5 lá.</li>
        <li><b>Xì bàng</b> (2 Át) thắng gấp 3 · <b>Xì dách</b> (Át + 10/J/Q/K) gấp 2 · <b>Ngũ linh</b> (5 lá không quá 21) gấp 2. Xếp hạng: xì bàng &gt; xì dách &gt; ngũ linh &gt; điểm thường.</li>
        <li>Không cược tiền: người thắng nhận 🏆 bằng hệ số trên (1, 2 hoặc 3). Hòa thì không ai nhận. Con quắc là thua trước, kể cả khi cái cũng quắc.</li>
        <li>Ai làm cái do mọi người trong phòng chọn (nhiều phiếu nhất; hòa thì giữ cái cũ). Máy không bầu, máy theo lựa chọn của người chơi.</li>
      </ol></details>
    <div class="card"><h3>AI LÀM CÁI?</h3>${rows}
      <p class="hint" style="margin-bottom:0">${Object.keys(votes).length ? 'Cái đang được chọn: ' + esc(pname(dealer)) : 'Chưa ai chọn: ' + esc(pname(dealer)) + ' làm cái.'}</p></div>
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${online < 2 ? 'Cần ít nhất 2 người trong phòng (tối đa 5).' : 'Đủ người rồi, chia bài thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
export function renderXD() {
  const st = G.st, xd = st.xd, box = $('#rXD');
  if (!xd) { box.innerHTML = ''; return; }
  const playing = st.phase === 'playing', ended = !!xd.reveal;
  const role = (c) => (c === xd.dealer ? '<b class="tag">CÁI</b>' : '<b class="tag con">CON</b>');
  const others = xd.order.filter((c) => c !== G.cid).map((c) => {
    const p = st.players.find((x) => x.cid === c) || { name: '?', online: false };
    const turn = playing && xd.turn === c, face = xd.reveal ? xd.reveal[c] : xd.shown[c];
    const stt = ended ? handName(xd.reveal[c]) : STATUS[xd.status[c]] || '';
    return `<div class="xds${turn ? ' turn' : ''}${p.online ? '' : ' off'}"><div class="xdh"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}</b> ${role(c)}</div>
      ${face ? `<div class="tcards">${face.map((i) => cardHtml(i, 'sm', 'f', 'flip')).join('')}</div>` : backs(xd.counts[c] || 0, c)}
      <small class="${STATUS_CLS[xd.status[c]] || ''}">${esc(stt) || (turn ? 'đang đi…' : 'chờ')}</small></div>`;
  }).join('');
  const hand = myHand(), me = xd.order.includes(G.cid);
  const myStatus = ended ? handName(hand) : (xd.status[G.cid] && xd.status[G.cid] !== 'wait' ? STATUS[xd.status[G.cid]] : '');
  const pts = hand.length ? kind(hand) : null;
  box.innerHTML = `<div class="xdrow${xd.order.length > 3 ? ' g3' : ''}">${others}</div>
    <div class="felt"><div class="who">${esc(xd.note || '')}</div>${playing && xd.turn ? `<div class="note">${xd.turn === G.cid ? 'Tới lượt bạn' : 'Tới lượt ' + esc(pname(xd.turn))}</div>` : ''}</div>
    ${me ? `<div class="xdme${playing && xd.turn === G.cid ? ' turn' : ''}"><div class="xdh"><b>${esc(pname(G.cid))} (bạn)</b> ${role(G.cid)}</div>
      <div class="xdhand">${hand.map((i) => cardHtml(i, '', 'h', 'fly')).join('')}</div>
      <div class="xdpts">${pts ? (pts.k === 'xb' || pts.k === 'xd' ? 'Điểm: ' + handName(hand) : 'Điểm: ' + total(hand)) : ''}${myStatus ? ' · ' + esc(myStatus) : ''}</div></div>` : ''}`;
  fxDiff(box, 'xd', G.code + ':' + st.round);
}
export function renderXDBar(bar) {
  const st = G.st, xd = st.xd;
  if (!xd) return;
  if (xd.turn === G.cid) {
    const h = myHand(), dealer = G.cid === xd.dealer, can = canStand(h, dealer), hit = canHit(h);
    bar.innerHTML = `<div class="two"><button class="ghostbtn" data-act="xdstand" ${can ? '' : 'disabled'}>DẰN</button><button class="btn red" data-act="xdhit" ${hit ? '' : 'disabled'}>RÚT BÀI</button></div>` +
      (can ? '' : `<p class="hint center" style="margin:4px">Cần từ ${dealer ? MIN_CAI : MIN_CON} điểm mới được dằn</p>`);
  } else {
    const cid = xd.turn, p = st.players.find((x) => x.cid === cid), off = p && !p.online;
    bar.innerHTML = `<p class="hint center" style="margin:6px">${cid ? 'Chờ ' + esc(pname(cid)) + ' đi…' : ''}</p>` +
      (G.role === 'host' && off ? `<button class="btn big" data-act="xdskip">CHƠI HỘ ${esc(pname(cid))} (mất kết nối)</button>` : '');
  }
}
export function renderOverXD(el, host) {
  const st = G.st, xd = st.xd;
  if (!xd || !xd.results) { el.hidden = true; return; }
  const dh = xd.reveal[xd.dealer];
  const rows = xd.results.map((r) => {
    const out = r.win === 'con' ? `🏆 +${r.mult} cho ${esc(pname(r.cid))}` : r.win === 'cai' ? `🏆 +${r.mult} cho ${esc(pname(xd.dealer))}` : 'Hòa';
    return `<div class="srow"><span>${esc(pname(r.cid))} · ${esc(handName(xd.reveal[r.cid]))}</span><span>${out}</span></div>`;
  }).join('');
  const total2 = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">🃏</div><h2>Cái ${esc(pname(xd.dealer))}: ${esc(handName(dh))}</h2>
    ${xd.note ? `<p class="hint">${esc(xd.note)}</p>` : ''}
    <div class="scores">${rows}</div><div class="scores">${total2}</div>
    ${host
      ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ (đổi cái)</button>'
      : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
function send(m) {
  if (G.role === 'host') return false;
  if (G.hostConn && G.hostConn.open) { G.hostConn.send(m); return true; }
  toast('Đang mất kết nối, thử lại sau giây lát'); return true;
}
export function xdSnap(st) {
  const xd = st.xd;
  if (!xd) return null;
  return { round: st.round, phase: st.phase, turn: xd.turn, counts: JSON.stringify(xd.counts), status: JSON.stringify(xd.status) };
}
export function xdSounds(prev, st, me) {
  const xd = st.xd, cur = xdSnap(st), out = [];
  if (!xd || !cur) return out;
  const fresh = !prev || prev.round !== cur.round;
  if (st.phase === 'playing' || st.phase === 'ended') {
    if (fresh) out.push('deal');
    else if (prev.counts !== cur.counts) out.push('play');
    else if (prev.status !== cur.status) out.push('pass');
    if (!fresh && prev.status !== cur.status) {
      const a = JSON.parse(prev.status), b = JSON.parse(cur.status);
      if (Object.keys(b).some((c) => b[c] === 'bust' && a[c] !== 'bust')) out.push('err');
      if (Object.keys(b).some((c) => (b[c] === 'xd' || b[c] === 'xb' || b[c] === 'nl') && a[c] !== b[c])) out.push('kinh');
    } else if (fresh && Object.values(JSON.parse(cur.status)).some((s) => s === 'xd' || s === 'xb')) out.push('kinh');
  }
  if (st.phase === 'playing' && xd.turn === me && (fresh || prev.turn !== me)) out.push('turn');
  if (st.phase === 'ended' && prev && prev.phase === 'playing' && xd.results) {
    const mine = xd.results.filter((r) => r.cid === me), isDealer = xd.dealer === me;
    const won = isDealer ? xd.results.filter((r) => r.win === 'cai').length > xd.results.filter((r) => r.win === 'con').length : mine.some((r) => r.win === 'con');
    out.push(won ? 'win' : 'other');
  }
  return out;
}
export function xdOnState(st) {
  const xd = st.xd;
  if (st.phase === 'lobby') G.xdHand = G.role === 'host' ? G.xdHand : [];
  const snd = xdSounds(G.xdPrev, st, G.cid); G.xdPrev = xdSnap(st);
  const CARD = { deal: 'cardDeal', play: 'cardflick', pass: 'knock' };         // tên chung -> tiếng chia/rút bài, dằn bài
  snd.forEach((nm) => { const d = nm === 'turn' ? 450 : 0, s = CARD[nm] || nm; if (d) setTimeout(() => Snd.sfx(s), d); else Snd.sfx(s); });
  if (G.lastPhase === 'playing' && st.phase === 'ended' && xd && xd.results) {
    const iWon = snd.includes('win'); if (iWon) { vibrate([80, 60, 80]); confetti(); }
  }
  if (st.phase === 'playing' && xd && xd.turn === G.cid && G.lastTurn !== G.cid) vibrate(40);
  G.lastTurn = st.phase === 'playing' && xd ? xd.turn : null;
  G.lastPhase = st.phase;
}
export function xdGuestMessage(m) {
  if (m.t !== 'xdhand') return false;
  G.xdHand = Array.isArray(m.hand) ? m.hand.filter(Number.isInteger) : [];
  render();
  return true;
}
export function xdHostMessage(cid, m) {
  if (m.t === 'xdhit') { hostXDHit(cid); return true; }
  if (m.t === 'xdstand') { hostXDStand(cid); return true; }
  if (m.t === 'xdvote') { hostXDVote(cid, String(m.target || '')); return true; }
  return false;
}
export function xdResetLocal() { G.xdData = { hands: {}, deck: [] }; G.xdHand = []; G.xdPrev = null; }

registerGame({
  id: 'xidach', title: 'XÌ DÁCH', name: 'Xì dách', icon: '🂡', cardTitle: 'Xì dách', blurb: '2–5 người · chọn cái, dằn từ 16, xì dách, ngũ linh',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–5 người). Ai làm cái do cả phòng chọn.',
  maxPlayers: 5, joinMidGame: false, kickMidGame: false, panel: '#rXD',
  bots: true, botTurn: xdBotTurn, botAct: (cid) => xdBotAct(cid),
  quietActs: ['xdhit', 'xdstand'],
  hostStart: hostStartXD, onPlayerJoined: sendHandTo, onResume: xdOnResume, resetLocal: xdResetLocal, onState: xdOnState,
  renderLobby: renderLobbyXD, renderGame: () => renderXD(), renderOver: renderOverXD, renderBar: (bar) => renderXDBar(bar),
  hostMessage: xdHostMessage, guestMessage: xdGuestMessage,
  actions: {
    xdhit() { if (G.role === 'host') hostXDHit(G.cid); else send({ t: 'xdhit' }); },
    xdstand() { if (G.role === 'host') hostXDStand(G.cid); else send({ t: 'xdstand' }); },
    xdskip() { if (G.role === 'host') hostXDSkip(); },
    xdvote(b) { if (G.role === 'host') hostXDVote(G.cid, b.dataset.cid); else send({ t: 'xdvote', target: b.dataset.cid }); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
