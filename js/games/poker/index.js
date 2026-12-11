/* Trò Poker Texas Hold'em (2–6 người): chủ phòng giữ bộ bài và luật, mỗi người chỉ thấy 2 lá của mình */
import { Snd } from '../../core/audio.js';
import { fxDiff, fxFloat, fxNums } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast, pname, sendTo, toastTo } from '../../core/host.js';
import { render, renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { decide } from './bot.js';
import { BB, CHIPS, SB, act, info, newHand } from './engine.js';
import { RANKS, SUITS, handName, newDeck } from './rules.js';

/* ---------- chủ phòng ---------- */
export function sendHandTo(cid) {
  const h = G.pkData.hole[cid];
  if (!h) return;
  if (cid === G.cid) { render(); return; }
  sendTo(cid, { t: 'pkhand', round: G.st.round, hand: h });
}
export function sendHands() { Object.keys(G.pkData.hole).forEach(sendHandTo); }

export function hostStartPK() {
  const st = G.st;
  const ps = st.players.filter((p) => p.online);
  if (ps.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const order = ps.map((p) => p.cid), n = order.length;
  const di = (order.indexOf(st.pkDealer) + 1) % n;                 // nút chuyển sang người kế tiếp mỗi ván
  const { pk, priv } = newHand(order, di, shuffle(newDeck()));
  G.pkData = priv; G.pkRaiseKey = null;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0; st.pkDealer = order[di]; st.pk = pk;
  pk.note = 'Ván mới · nút: ' + pname(order[di]);
  sendHands();
  settle();
}
function settle() {                       // sau mỗi hành động: nếu ván xong thì trao 🏆
  const st = G.st, pk = st.pk;
  if (pk.results && st.phase === 'playing') {
    st.phase = 'ended';
    pk.results.winners.forEach((w) => { const p = st.players.find((x) => x.cid === w.cid); if (p) p.wins++; });
    const w = pk.results.winners;
    pk.note = w.length === 1 ? pname(w[0].cid) + ' thắng ' + w[0].amount + ' chip' : w.map((x) => pname(x.cid)).join(' & ') + ' chia pot';
  }
  broadcast();
}
export function hostPKAct(cid, action, to) {
  const st = G.st, pk = st.pk;
  if (st.phase !== 'playing' || !pk) return false;
  const err = act(pk, G.pkData, cid, action, to);
  if (err) { toastTo(cid, err); return false; }
  if (pk.last && pk.last.cid === cid) pk.note = pname(cid) + ' ' + pk.last.text;
  settle();
  return true;
}
export function hostPKSkip() {            // chơi hộ người đang mất kết nối: xem bài, không xem được thì bỏ bài
  const st = G.st, pk = st.pk;
  if (!pk || st.phase !== 'playing' || !pk.turn) return;
  const cid = pk.turn, p = st.players.find((x) => x.cid === cid);
  if (!p || p.online) return;
  hostPKAct(cid, info(pk, cid).toCall > 0 ? 'fold' : 'check');
}

/* ---------- máy ---------- */
export function pkBotTurn(st) {
  const pk = st.pk;
  return st.phase === 'playing' && pk && pk.turn && st.players.some((p) => p.cid === pk.turn && p.bot) ? pk.turn : null;
}
export function pkBotAct(cid) {
  const st = G.st, pk = st.pk;
  if (!pk || pk.turn !== cid) return;
  const i = info(pk, cid), opp = pk.order.filter((c) => c !== cid && !pk.folded[c]).length;
  let d;
  try { d = decide({ hole: G.pkData.hole[cid], board: pk.board, pot: pk.pot, toCall: i.toCall, cur: pk.cur, minTo: i.minTo, maxTo: i.maxTo, canRaise: i.canRaise, nOpp: opp }, st.botLevel || 'normal'); } catch (e) { d = null; }
  if (!d || !hostPKAct(cid, d.act, d.to)) {                    // phòng hờ không kẹt
    if (!hostPKAct(cid, i.toCall > 0 ? 'fold' : 'check') && G.st.pk === pk && pk.turn === cid) hostPKAct(cid, 'fold');
  }
}

/* ---------- giao diện ---------- */
const myHole = () => (G.role === 'host' ? (G.pkData.hole[G.cid] || []) : (G.pkHand || []));
const cardHtml = (id, cls, k, fx) => {
  const sd = id & 3, red = sd >= 2;
  return `<div class="pc${red ? ' red' : ''}${cls ? ' ' + cls : ''}"${k ? ` data-k="${k}${id}" data-fx="${fx || 'pop'}"` : ''}><span class="r">${RANKS[id >> 2]}</span><span class="s">${SUITS[sd]}</span><span class="bg">${SUITS[sd]}</span></div>`;
};
const tagsOf = (pk, c) => (c === pk.dealer ? '<b class="tag">NÚT</b>' : '') + (c === pk.sb ? '<b class="tag con">MN</b>' : '') + (c === pk.bb ? '<b class="tag con">ML</b>' : '');

export function renderLobbyPK(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Poker Texas Hold'em (chạm để xem)</summary><ol>
        <li>Mỗi người nhận <b>2 lá riêng</b>; có tối đa <b>5 lá chung</b> ngửa giữa bàn (3 lá flop, rồi turn, rồi river). Bài tốt nhất của bạn là 5 lá bất kỳ trong 7 lá.</li>
        <li>Mỗi ván mọi người có <b>${CHIPS} chip</b> (nạp lại mỗi ván). Hai người ngồi sau nút phải đặt <b>mù</b> ${SB} và ${BB} chip.</li>
        <li>Tới lượt bạn chọn: <b>bỏ bài</b>, <b>xem</b> (khi chưa ai đặt thêm), <b>theo</b>, hoặc <b>tố</b> (không giới hạn, tối đa là ALL-IN).</li>
        <li>Hết vòng cược thì chia thêm bài chung. Còn nhiều người sau vòng cuối thì <b>lật bài</b>: bài mạnh nhất lấy cả pot, bằng nhau thì chia đều.</li>
        <li>Xếp hạng từ mạnh đến yếu: thùng phá sảnh · tứ quý · cù lũ · thùng · sảnh · sám cô · hai đôi · một đôi · mậu thầu.</li>
        <li>Ai thắng pot mỗi ván nhận 🏆 (chia pot thì mỗi người một 🏆). Nút chia bài chuyển sang người kế tiếp mỗi ván.</li>
      </ol></details>
    ${host ? botCardHtml(st) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
         <p class="hint center">${online < 2 ? 'Cần ít nhất 2 người trong phòng (tối đa 6).' : 'Đủ người rồi, chia bài thôi!'}</p>`
      : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
export function renderPK() {
  const st = G.st, pk = st.pk, box = $('#rPK');
  if (!pk) { box.innerHTML = ''; return; }
  const playing = st.phase === 'playing', win = new Set(pk.results ? pk.results.winners.map((w) => w.cid) : []);
  const others = pk.order.filter((c) => c !== G.cid).map((c) => {
    const p = st.players.find((x) => x.cid === c) || { name: '?', online: false };
    const folded = pk.folded[c], turn = playing && pk.turn === c, face = pk.reveal && pk.reveal[c];
    const stt = folded ? 'bỏ bài' : pk.allin[c] ? 'ALL-IN' : turn ? 'đang nghĩ…' : '';
    const nm = pk.results && pk.results.names[c] ? pk.results.names[c] : '';
    return `<div data-c="${esc(c)}" class="pks${turn ? ' turn' : ''}${folded ? ' fold' : ''}${win.has(c) ? ' win' : ''}${p.online ? '' : ' off'}">
      <div class="xdh"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}</b>${tagsOf(pk, c)}</div>
      ${folded ? '<div class="tcards" style="height:54px"></div>' : face ? `<div class="tcards">${face.map((i) => cardHtml(i, 'sm', 'f', 'flip')).join('')}</div>` : `<div class="tcards"><div class="pc sm back" data-k="b${esc(c)}-0" data-fx="fly"></div><div class="pc sm back" data-k="b${esc(c)}-1" data-fx="fly"></div></div>`}
      <div class="chips">💰 <span data-n="s${esc(c)}">${pk.stacks[c]}</span>${pk.bets[c] ? ` <span class="bet" data-k="bet${esc(c)}-${pk.bets[c]}">· cược ${pk.bets[c]}</span>` : ''}</div>
      <small class="${pk.allin[c] ? 'good' : ''}">${esc(nm || stt)}</small></div>`;
  }).join('');
  let slots = '';
  for (let i = 0; i < 5; i++) slots += pk.board[i] != null ? cardHtml(pk.board[i], 'sm', 'bd', 'flip') : '<div class="pc sm ghost"></div>';
  const hole = myHole(), me = pk.order.includes(G.cid), folded = pk.folded[G.cid];
  const best = hole.length === 2 && pk.board.length >= 3 ? handName([...hole, ...pk.board]) : '';
  box.innerHTML = `<div class="xdrow${pk.order.length > 3 ? ' g3' : ''}">${others}</div>
    <div class="felt"><div class="board">${slots}</div><div class="pot">POT <b data-n="pot">${pk.pot}</b></div><div class="who">${esc(pk.note || '')}</div></div>
    ${me ? `<div data-c="${esc(G.cid)}" class="xdme${playing && pk.turn === G.cid ? ' turn' : ''}${win.has(G.cid) ? ' win' : ''}${folded ? ' fold' : ''}"><div class="xdh"><b>${esc(pname(G.cid))} (bạn)</b>${tagsOf(pk, G.cid)}</div>
      <div class="xdhand">${hole.map((i) => cardHtml(i, '', 'h', 'fly')).join('')}</div>
      <div class="chips">💰 <span data-n="s${esc(G.cid)}">${pk.stacks[G.cid]}</span>${pk.bets[G.cid] ? ` <span class="bet" data-k="bet${esc(G.cid)}-${pk.bets[G.cid]}">· cược ${pk.bets[G.cid]}</span>` : ''}${pk.allin[G.cid] ? ' · <b class="good">ALL-IN</b>' : ''}${folded ? ' · bỏ bài' : ''}</div>
      <div class="xdpts">${best ? 'Bài của bạn: ' + esc(best) : ''}</div></div>` : ''}`;
  fxDiff(box, 'pk', G.code + ':' + st.round);
  fxNums(box, 'pk:');
  /* người thắng pot: +chip bay lên (mỗi ván chỉ một lần) */
  const fkey = G.code + ':' + st.round + ':' + (pk.results ? 1 : 0);
  if (pk.results && G.pkFloat !== fkey) {
    G.pkFloat = fkey;
    pk.results.winners.forEach((w, i) => setTimeout(() => {
      const el = Array.from(box.querySelectorAll('[data-c]')).find((e) => e.dataset.c === w.cid);
      fxFloat(el, '+' + w.amount + ' 💰', 'win');
    }, 350 + i * 250));
  }
}
const clampTo = (v, i) => Math.max(i.minTo, Math.min(i.maxTo, Math.round(v)));
export function renderPKBar(bar) {
  const st = G.st, pk = st.pk;
  if (!pk || pk.results) return;
  if (pk.turn === G.cid) {
    const i = info(pk, G.cid), key = st.round + ':' + pk.seq;
    if (G.pkRaiseKey !== key) { G.pkRaiseKey = key; G.pkRaise = i.minTo; }
    G.pkRaise = clampTo(G.pkRaise || i.minTo, i);
    const callTxt = i.toCall >= i.stack ? 'ALL-IN ' + i.stack : 'THEO ' + i.toCall;
    bar.innerHTML = `<div class="two"><button class="ghostbtn" data-act="pkfold">BỎ BÀI</button>${i.toCall > 0 ? `<button class="btn" data-act="pkcall">${callTxt}</button>` : '<button class="btn" data-act="pkcheck">XEM</button>'}</div>` +
      (i.canRaise ? `<div class="pkr"><button class="ghostbtn" data-act="pkdec">−</button><button class="btn red" data-act="pkraise">${pk.cur ? 'TỐ LÊN' : 'ĐẶT'} ${G.pkRaise}${G.pkRaise >= i.maxTo ? ' (ALL-IN)' : ''}</button><button class="ghostbtn" data-act="pkinc">+</button></div>
        <div class="pkp"><button data-act="pkpre" data-v="min">Tối thiểu</button><button data-act="pkpre" data-v="half">½ Pot</button><button data-act="pkpre" data-v="pot">Pot</button><button data-act="pkpre" data-v="all">All-in</button></div>` : '');
  } else {
    const cid = pk.turn, p = st.players.find((x) => x.cid === cid), off = p && !p.online;
    bar.innerHTML = `<p class="hint center" style="margin:6px">${cid ? 'Chờ ' + esc(pname(cid)) + ' đi…' : ''}</p>` +
      (G.role === 'host' && off ? `<button class="btn big" data-act="pkskip">CHƠI HỘ ${esc(pname(cid))} (mất kết nối)</button>` : '');
  }
}
export function renderOverPK(el, host) {
  const st = G.st, pk = st.pk, r = pk && pk.results;
  if (!r) { el.hidden = true; return; }
  const w = r.winners;
  const rows = pk.order.map((c) => {
    const d = r.deltas[c], nm = r.names[c] || (pk.folded[c] ? 'bỏ bài' : '');
    return `<div class="srow"><span>${win(c, w)}${esc(pname(c))}${nm ? ' · ' + esc(nm) : ''}</span><b class="${d > 0 ? 'good' : d < 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${d}</b></div>`;
  }).join('');
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  const head = w.length === 1 ? esc(pname(w[0].cid)) + ' THẮNG!' : 'CHIA POT!';
  el.innerHTML = `<div class="modal">
    <div class="big">♠️</div><h2>${head}</h2>
    <p class="hint">${r.showdown ? 'Lật bài: ' + w.map((x) => esc(pname(x.cid)) + ' ' + esc(r.names[x.cid] || '') + ' (+' + x.amount + ')').join(', ') : 'Mọi người khác đã bỏ bài.'}</p>
    <div class="scores">${rows}</div><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}
const win = (c, w) => (w.some((x) => x.cid === c) ? '🏆 ' : '');

function sendAct(a, to) {
  if (G.role === 'host') { hostPKAct(G.cid, a, to); return; }
  if (G.hostConn && G.hostConn.open) G.hostConn.send({ t: 'pkact', a, to });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function curInfo() { const pk = G.st.pk; return pk && pk.turn === G.cid ? info(pk, G.cid) : null; }
function setRaise(v) { const i = curInfo(); if (!i) return; G.pkRaise = clampTo(v, i); renderActionBar(); }

export function pkSnap(st) {
  const pk = st.pk;
  return pk ? { round: st.round, seq: pk.seq, board: pk.board.length, turn: pk.turn, phase: st.phase } : null;
}
export function pkOnState(st) {
  const pk = st.pk, cur = pkSnap(st), prev = G.pkPrev;
  G.pkPrev = cur;
  if (!pk) { G.lastPhase = st.phase; return; }
  const fresh = !prev || prev.round !== cur.round, snd = [];
  if (fresh) snd.push('cardDeal');
  else {
    if (prev.seq !== cur.seq && pk.last) snd.push(pk.last.allin ? 'allin' : { fold: 'cardPass', check: 'knock', call: 'chips', raise: 'chipsbig' }[pk.last.act] || 'chips');
    if (cur.board > prev.board) snd.push(cur.board - prev.board >= 2 ? 'cardDeal' : 'cardflick');
  }
  snd.forEach((nm) => Snd.sfx(nm));
  if (st.phase === 'playing' && pk.turn === G.cid && (fresh || prev.turn !== G.cid || prev.seq !== cur.seq)) { setTimeout(() => Snd.sfx('turn'), 450); vibrate(40); }
  if (G.lastPhase === 'playing' && st.phase === 'ended' && pk.results) {
    if (pk.results.winners.some((w) => w.cid === G.cid)) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx('other');
  }
  G.lastPhase = st.phase;
}
export function pkGuestMessage(m) {
  if (m.t !== 'pkhand') return false;
  G.pkHand = Array.isArray(m.hand) ? m.hand.filter(Number.isInteger) : [];
  render();
  return true;
}
export function pkHostMessage(cid, m) {
  if (m.t === 'pkact') { hostPKAct(cid, String(m.a), m.to); return true; }
  return false;
}
export function pkResetLocal() { G.pkData = { hole: {}, deck: [] }; G.pkHand = []; G.pkPrev = null; G.pkRaiseKey = null; }

registerGame({
  id: 'poker', title: 'POKER', name: 'Poker', icon: '♠', cardTitle: 'Poker', blurb: '2–6 người · chip ảo, mỗi ván nạp lại',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–6 người).',
  maxPlayers: 6, joinMidGame: false, kickMidGame: false, panel: '#rPK',
  bots: true, botTurn: pkBotTurn, botAct: pkBotAct,
  quietActs: ['pkfold', 'pkcheck', 'pkcall', 'pkraise', 'pkpre', 'pkinc', 'pkdec'],
  hostStart: hostStartPK, onPlayerJoined: sendHandTo, resetLocal: pkResetLocal, onState: pkOnState,
  renderLobby: renderLobbyPK, renderGame: () => renderPK(), renderOver: renderOverPK, renderBar: (bar) => renderPKBar(bar),
  hostMessage: pkHostMessage, guestMessage: pkGuestMessage,
  actions: {
    pkfold() { sendAct('fold'); },
    pkcheck() { sendAct('check'); },
    pkcall() { sendAct('call'); },
    pkraise() { const i = curInfo(); if (i) sendAct('raise', clampTo(G.pkRaise || i.minTo, i)); },
    pkinc() { setRaise((G.pkRaise || 0) + BB); },
    pkdec() { setRaise((G.pkRaise || 0) - BB); },
    pkpre(b) {
      const i = curInfo(), pk = G.st.pk; if (!i) return;
      const after = pk.pot + i.toCall, v = b.dataset.v;
      setRaise(v === 'min' ? i.minTo : v === 'all' ? i.maxTo : Math.round((pk.cur + (v === 'half' ? after / 2 : after)) / 10) * 10);
    },
    pkskip() { if (G.role === 'host') hostPKSkip(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
