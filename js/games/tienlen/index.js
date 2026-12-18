/* Trò Tiến lên miền Nam: phía chủ phòng, giao diện, âm thanh */
import { Snd } from '../../core/audio.js';
import { fxDiff } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, sendTo, toastTo } from '../../core/host.js';
import { onState, render, renderActionBar, renderLobby, renderOver } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseMove } from './bot.js';
import { RANKS, SUITS, analyze, beats, comboName, instantWin } from './rules.js';

export function sendHandTo(cid) {
  const hand = G.tlHands[cid];
  if (!hand) return;
  if (cid === G.cid) { render(); return; }
  sendTo(cid, { t: 'hand', round: G.st.round, hand });
}
export function sendHands() { Object.keys(G.tlHands).forEach(sendHandTo); }
export function hostStartTL() {
  const st = G.st;
  const ps = st.players.filter((p) => p.online);
  if (ps.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => i));
  G.tlHands = {};
  ps.forEach((p, i) => { G.tlHands[p.cid] = deck.slice(i * 13, i * 13 + 13).sort((a, b) => a - b); });
  const order = ps.map((p) => p.cid);
  let starter = order.includes(st.tlLast) ? st.tlLast : null;
  if (!starter) {
    let best = 99;
    order.forEach((c) => { if (G.tlHands[c][0] < best) { best = G.tlHands[c][0]; starter = c; } });
  }
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.tl = { order, turn: starter, table: null, passed: [], counts: {}, winner: null, reveal: null, note: '' };
  order.forEach((c) => { st.tl.counts[c] = 13; });
  for (const c of order) {
    const k = instantWin(G.tlHands[c]);
    if (k) { sendHands(); tlFinish(c, pname(c) + ' · ' + k); return; }
  }
  st.tl.note = pname(starter) + ' đánh trước';
  sendHands(); broadcast();
}
export function tlFinish(cid, kind) {
  const st = G.st, tl = st.tl;
  const p = st.players.find((x) => x.cid === cid);
  if (p) p.wins++;
  st.phase = 'ended'; st.tlLast = cid;
  tl.winner = { cid, name: pname(cid), kind: kind || '' };
  tl.reveal = {};
  Object.keys(G.tlHands).forEach((c) => { tl.reveal[c] = G.tlHands[c]; });
  broadcast();
}
export function tlNext(from) {
  const o = G.st.tl.order, i = o.indexOf(from);
  for (let k = 1; k <= o.length; k++) {
    const c = o[(i + k) % o.length];
    if (!G.st.tl.passed.includes(c)) return c;
  }
  return from;
}
export function tlAdvance(from) {
  const tl = G.st.tl, nx = tlNext(from);
  if (tl.table && nx === tl.table.by) {
    tl.table = null; tl.passed = []; tl.turn = nx;
    tl.note += ' · cả bàn bỏ, ' + pname(nx) + ' đánh bài mới';
  } else {
    tl.turn = nx;
  }
}
export function hostTLPlay(cid, ids) {
  const st = G.st, tl = st.tl;
  if (st.phase !== 'playing' || !tl || tl.turn !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  const hand = G.tlHands[cid] || [];
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 13 || new Set(ids).size !== ids.length ||
      !ids.every((i) => Number.isInteger(i) && hand.includes(i))) { toastTo(cid, 'Bài không hợp lệ'); return; }
  const combo = analyze(ids);
  if (!combo) { toastTo(cid, 'Bộ bài không hợp lệ'); return; }
  const prev = tl.table ? analyze(tl.table.cards) : null;
  if (prev && !beats(prev, combo)) { toastTo(cid, 'Không chặt được bài trên bàn'); return; }
  G.tlHands[cid] = hand.filter((i) => !ids.includes(i));
  tl.counts[cid] = G.tlHands[cid].length;
  tl.table = { cards: [...ids].sort((a, b) => a - b), by: cid };
  const chat = prev && (prev.type !== combo.type || prev.len !== combo.len);
  tl.note = pname(cid) + ' đánh ' + comboName(combo) + (chat ? ' · CHẶT!' : '');
  sendHandTo(cid);
  if (!G.tlHands[cid].length) { tlFinish(cid, ''); return; }
  tlAdvance(cid);
  broadcast();
}
export function hostTLPass(cid) {
  const st = G.st, tl = st.tl;
  if (st.phase !== 'playing' || !tl || tl.turn !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (!tl.table) { toastTo(cid, 'Bạn phải đánh bài mới, không bỏ lượt được'); return; }
  tl.passed.push(cid);
  tl.note = pname(cid) + ' bỏ lượt';
  tlAdvance(cid);
  broadcast();
}
export function hostTLSkip() {
  const st = G.st, tl = st.tl;
  if (!tl || st.phase !== 'playing') return;
  const cid = tl.turn, p = st.players.find((x) => x.cid === cid);
  if (!p || p.online) return;
  if (tl.table) hostTLPass(cid);
  else { const h = G.tlHands[cid] || []; if (h.length) hostTLPlay(cid, [h[0]]); }
}

/* ---- Tiến lên: giao diện ---- */
export function myHand() { return G.role === 'host' ? (G.tlHands[G.cid] || []) : (G.tlHand || []); }
export function cardHtml(id, cls, k, fx) {
  const sd = id & 3, red = sd >= 2;
  return `<div class="pc${red ? ' red' : ''}${cls ? ' ' + cls : ''}" data-id="${id}"${k ? ` data-k="${k}${id}"${fx ? ` data-fx="${fx}"` : ''}` : ''}><span class="r">${RANKS[id >> 2]}</span><span class="s">${SUITS[sd]}</span><span class="bg">${SUITS[sd]}</span></div>`;
}
export function renderLobbyTL(st, host) {
  const online = st.players.filter((p) => p.online).length;
  const botCard = host ? botCardHtml(st) : '';
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Tiến lên miền Nam (chạm để xem)</summary><ol>
        <li>Mỗi người 13 lá. Thứ tự: 3 &lt; 4 &lt; … &lt; K &lt; A &lt; 2. Chất: ♠ &lt; ♣ &lt; ♦ &lt; ♥.</li>
        <li>Đánh lẻ, đôi, ba, tứ quý, <b>sảnh</b> (từ 3 lá liên tiếp, không có 2) hoặc <b>đôi thông</b> (từ 3 đôi liên tiếp). Phải đánh đúng loại, đúng số lá và lớn hơn.</li>
        <li><b>Chặt:</b> heo lẻ bị chặt bằng 3 đôi thông, tứ quý hoặc 4 đôi thông. Đôi heo bị chặt bằng tứ quý hoặc 4 đôi thông. Tứ quý bị chặt bằng 4 đôi thông. 3 đôi thông bị chặt bằng tứ quý hoặc 4 đôi thông.</li>
        <li>Bỏ lượt là bỏ luôn cả vòng đó. Mọi người bỏ hết thì người đánh cuối được mở bài mới.</li>
        <li>Hết bài trước là thắng. <b>Tới trắng</b>: tứ quý heo, sảnh rồng (3 tới A) hoặc sáu đôi.</li>
      </ol></details>
    ${botCard}
    ${host
      ? `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${online < 2 ? 'Cần ít nhất 2 người trong phòng (tối đa 4).' : 'Đủ người rồi, chia bài thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
export function renderTL() {
  const st = G.st, tl = st.tl, box = $('#rTL');
  if (!tl) { box.innerHTML = ''; return; }
  const hand = myHand();
  G.tlSel = G.tlSel.filter((i) => hand.includes(i));
  const playing = st.phase === 'playing';
  const seats = tl.order.map((cid) => {
    const p = st.players.find((x) => x.cid === cid) || { name: '?', online: false };
    const turn = playing && tl.turn === cid, pass = tl.passed.includes(cid);
    return `<div class="seat${turn ? ' turn' : ''}${pass ? ' pass' : ''}${p.online ? '' : ' off'}"><b>${esc(p.name)}${cid === G.cid ? ' (bạn)' : ''}</b><span class="n">🂠 ${tl.counts[cid] == null ? 0 : tl.counts[cid]}</span>${pass ? '<small> · bỏ</small>' : ''}</div>`;
  }).join('');
  let felt;
  if (tl.table) {
    felt = `<div class="who">${esc(pname(tl.table.by))} · ${comboName(analyze(tl.table.cards))}</div><div class="tcards">${tl.table.cards.map((i) => cardHtml(i, 'sm', 't', 'fly')).join('')}</div>`;
  } else {
    felt = `<div class="who">${playing ? 'Bàn trống: ' + esc(pname(tl.turn)) + ' đánh bài mới' : 'Ván đã kết thúc'}</div>`;
  }
  let rev = '';
  if (st.phase === 'ended' && tl.reveal) {
    const wid = tl.winner && tl.winner.cid;
    rev = tl.order.filter((c) => c !== wid && (tl.reveal[c] || []).length)
      .map((c) => `<div class="revrow"><span>${esc(pname(c))}</span><div class="tcards">${tl.reveal[c].map((i) => cardHtml(i, 'sm', 'r', 'flip')).join('')}</div></div>`).join('');
  }
  const sel = new Set(G.tlSel);
  box.innerHTML = `<div class="tl-top">${seats}</div>
    <div class="felt">${felt}${tl.note ? `<div class="note">${esc(tl.note)}</div>` : ''}</div>${rev}
    <div id="tlHand" class="hand">${hand.map((i) => cardHtml(i, sel.has(i) ? 'sel' : '', 'h')).join('')}</div>
    ${hand.length ? '<p class="hint center" style="margin:2px 0">Chạm vào lá bài để chọn, rồi bấm ĐÁNH</p>' : ''}`;
  fitHand();
  fxDiff(box, 'tl', G.code + ':' + st.round);
}
/* Xếp chồng bài trên tay vừa bề ngang màn hình để lá cuối không bị cắt (mặc định chồng 22px, chật thì chồng thêm) */
function fitHand() {
  const el = $('#tlHand'); if (!el) return;
  const cs = el.children, n = cs.length;
  if (n < 2) { el.style.removeProperty('--ov'); return; }
  const w = cs[0].offsetWidth, avail = el.clientWidth - 24;
  if (!w || avail <= 0) return;
  const step = Math.max(12, Math.min(w - 22, (avail - w) / (n - 1)));
  el.style.setProperty('--ov', Math.floor(step - w) + 'px');
}
window.addEventListener('resize', () => { if (G.st && G.st.game === 'tienlen') fitHand(); });
export function tlCanPlay() {
  const st = G.st, tl = st.tl;
  if (st.phase !== 'playing' || !tl || tl.turn !== G.cid || !G.tlSel.length) return false;
  const c = analyze(G.tlSel);
  if (!c) return false;
  return !tl.table || beats(analyze(tl.table.cards), c);
}
export function renderTLBar() {
  const st = G.st, tl = st.tl, bar = $('#rKinhBar');
  if (tl.turn === G.cid) {
    const can = tlCanPlay();
    bar.innerHTML = `<div class="two"><button class="ghostbtn" data-act="tlpass" ${tl.table ? '' : 'disabled'}>BỎ LƯỢT</button><button class="btn red" data-act="tlplay" ${can ? '' : 'disabled'}>ĐÁNH</button></div>`;
  } else {
    const p = st.players.find((x) => x.cid === tl.turn), off = p && !p.online;
    bar.innerHTML = `<p class="hint center" style="margin:6px">Chờ ${esc(pname(tl.turn))} ${tl.table ? 'đánh hoặc bỏ lượt' : 'đánh bài mới'}…</p>` +
      (G.role === 'host' && off ? `<button class="btn big" data-act="tlskip">${tl.table ? 'BỎ LƯỢT HỘ' : 'ĐÁNH HỘ'} ${esc(pname(tl.turn))} (mất kết nối)</button>` : '');
  }
}
export function renderOverTL(el, host) {
  const st = G.st, tl = st.tl, w = tl && tl.winner;
  if (!w) { el.hidden = true; return; }
  const scores = [...st.players].sort((a, b) => b.wins - a.wins)
    .map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  const left = tl.order.filter((c) => c !== w.cid)
    .map((c) => `<div class="srow"><span>${esc(pname(c))}</span><span>còn ${tl.counts[c] == null ? 0 : tl.counts[c]} lá</span></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">🏆</div><h2>${esc(w.name)} THẮNG!</h2>
    ${w.kind ? `<p class="hint">${esc(w.kind)}</p>` : ''}
    <div class="scores">${left}</div>
    <div class="scores">${scores}</div>
    ${host
      ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>'
      : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
export function tlToggle(id) {
  const st = G.st;
  if (st.game !== 'tienlen' || st.phase !== 'playing' || !myHand().includes(id)) return;
  const i = G.tlSel.indexOf(id);
  if (i >= 0) G.tlSel.splice(i, 1); else G.tlSel.push(id);
  Snd.sfx('cardPick');
  renderTL(); renderActionBar();
}
export function tlPlay() {
  if (!tlCanPlay()) return;
  const ids = [...G.tlSel];
  if (G.role === 'host') hostTLPlay(G.cid, ids);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'play', ids });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
export function tlPass() {
  if (G.role === 'host') hostTLPass(G.cid);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'pass' });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
export function tlSnap(st) {
  const tl = st.tl;
  if (!tl) return null;
  return { round: st.round, phase: st.phase, key: tl.table ? tl.table.by + ':' + tl.table.cards.join(',') : '', note: tl.note || '', turn: tl.turn };
}
export function tlSounds(prev, st, me) {
  const tl = st.tl, cur = tlSnap(st), out = [];
  if (!tl || !cur) return out;
  if (st.phase === 'playing') {
    if (!prev || prev.round !== cur.round || prev.phase !== 'playing') out.push('deal');
    else if (cur.key && cur.key !== prev.key) out.push(/CHẶT/.test(cur.note) ? 'chat' : 'play');
    else if (cur.note !== prev.note && /bỏ lượt/.test(cur.note)) out.push('pass');
    if (tl.turn === me && (!prev || prev.round !== cur.round || prev.phase !== 'playing' || prev.turn !== me)) out.push('turn');
  } else if (st.phase === 'ended' && prev && prev.phase === 'playing' && tl.winner) {
    out.push(tl.winner.cid === me ? 'win' : 'other');
  }
  return out;
}

/* ---- phần Tiến lên nối vào khuôn chung ---- */
export function tlOnState(st) {
  const tl = st.tl;
  if (st.phase === 'lobby') G.tlSel = [];
  const snd = tlSounds(G.tlPrev, st, G.cid); G.tlPrev = tlSnap(st);
  const CARD = { deal: 'cardDeal', play: 'cardPlay', pass: 'cardPass' };      // tên chung -> tiếng lá bài
  snd.forEach((nm) => { const d = nm === 'turn' ? (snd[0] === 'deal' ? 650 : 320) : 0, s = CARD[nm] || nm; if (d) setTimeout(() => Snd.sfx(s), d); else Snd.sfx(s); });
  if (G.lastPhase === 'playing' && st.phase === 'ended' && tl && tl.winner) { vibrate([80, 60, 80]); confetti(); }
  if (st.phase === 'playing' && tl && tl.turn === G.cid && G.lastTurn !== G.cid) vibrate(40);
  G.lastTurn = st.phase === 'playing' && tl ? tl.turn : null;
  G.lastPhase = st.phase;
}
export function tlGuestMessage(m) {
  if (m.t !== 'hand') return false;
  G.tlHand = Array.isArray(m.hand) ? m.hand.filter(Number.isInteger).sort((a, b) => a - b) : [];
  render();
  return true;
}
export function tlHostMessage(cid, m) {
  if (m.t === 'play') { hostTLPlay(cid, m.ids); return true; }
  if (m.t === 'pass') { hostTLPass(cid); return true; }
  return false;
}
export function tlResetLocal() { G.tlHands = {}; G.tlHand = []; G.tlSel = []; G.tlPrev = null; }

registerGame({
  id: 'tienlen', title: 'TIẾN LÊN', name: 'Tiến lên', icon: '🃏', cardTitle: 'Tiến lên miền Nam', blurb: '2–4 người · chặt heo, tứ quý, đôi thông',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–4 người).',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rTL',
  bots: true, botTurn: tlBotTurn, botAct: tlBotAct,
  quietActs: ['tlplay', 'tlpass'],
  hostStart: hostStartTL, onPlayerJoined: sendHandTo, resetLocal: tlResetLocal, onState: tlOnState,
  renderLobby: renderLobbyTL, renderGame: () => renderTL(), renderOver: renderOverTL, renderBar: () => renderTLBar(),
  hostMessage: tlHostMessage, guestMessage: tlGuestMessage,
  onTap(e) {
    const pc = e.target.closest('#tlHand .pc[data-id]');
    if (pc) { tlToggle(+pc.dataset.id); return true; }
    return false;
  },
  actions: {
    tlplay() { tlPlay(); },
    tlpass() { tlPass(); },
    tlskip() { if (G.role === 'host') hostTLSkip(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});

/* ---- máy chơi Tiến lên ---- */
export function tlBotTurn(st) {
  const tl = st.tl;
  return st.phase === 'playing' && tl && st.players.some((p) => p.cid === tl.turn && p.bot) ? tl.turn : null;
}
export function tlBotAct(cid) {
  const st = G.st, tl = st.tl;
  if (st.phase !== 'playing' || !tl || tl.turn !== cid) return;
  const hand = G.tlHands[cid] || [];
  let move = null;
  try { move = chooseMove({ hand, table: tl.table ? tl.table.cards : null, counts: tl.counts, order: tl.order, me: cid, level: st.botLevel || 'normal' }); } catch (e) { move = null; }
  if (move && move.length) hostTLPlay(cid, move);
  else if (tl.table) hostTLPass(cid);
  else if (hand.length) hostTLPlay(cid, [hand[0]]);
  if (G.st.phase === 'playing' && G.st.tl === tl && tl.turn === cid) {      // phòng hờ: nước vừa rồi bị từ chối thì không để ván kẹt
    if (tl.table) hostTLPass(cid); else if (hand.length) hostTLPlay(cid, [hand[0]]);
  }
}
