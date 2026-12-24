/* Uno (2–8 người). Chủ phòng giữ bài trên tay, nọc và bài đã đánh. Lá bài = màu (r y g b, w = đổi màu) + ký hiệu. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot } from '../../core/bots.js';
import { broadcast, pname, sendTo } from '../../core/host.js';
import { render } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';

const COL = { r: ['Đỏ', '#d93a45'], y: ['Vàng', '#d99a00'], g: ['Xanh lá', '#1f9d5b'], b: ['Xanh dương', '#2b72cc'] };
const SYM = { S: '⊘', R: '⇄', D: '+2', W: '★', F: '+4' };
const deck = () => [
  ...Object.keys(COL).flatMap((c) => [...'0123456789SRD123456789SRD'].map((v) => c + v)),
  ...['wW', 'wF'].flatMap((x) => [x, x, x, x]),
];
const can = (card, bm) => card[0] === 'w' || card[0] === bm.color || card[1] === bm.top[1];
const pts = (c) => (c[0] === 'w' ? 50 : 'SRD'.includes(c[1]) ? 20 : Number(c[1]));
const TARGET = 500;

const data = () => G.bmData || (G.bmData = { hands: {}, deck: [], pile: [] });
const save = () => G.local || LS.set('bc_baimau', { code: G.code, d: data() });

/* ---------- chủ phòng ---------- */
function sendHandTo(cid) {
  const hand = data().hands[cid];
  if (hand && cid !== G.cid) sendTo(cid, { t: 'bmhand', round: G.st.round, hand });
}
function sync() {
  const bm = G.st.bm;
  bm.order.forEach((c) => { bm.counts[c] = data().hands[c].length; sendHandTo(c); });
  bm.left = data().deck.length;
  save(); broadcast();
}
function draw(cid, n) {
  const d = data();
  while (n--) {
    if (!d.deck.length) d.deck = shuffle(d.pile.splice(0));
    if (d.deck.length) d.hands[cid].push(d.deck.pop());
  }
}
function hostStart() {
  const st = G.st, order = st.players.filter((p) => p.online).map((p) => p.cid).slice(0, 8);
  if (order.length < 2) { toast('Cần ít nhất 2 người đang online'); return; }
  const d = shuffle(deck());
  const hands = Object.fromEntries(order.map((c) => [c, d.splice(0, 7)]));
  const top = d.splice(d.findIndex((c) => c[1] >= '0' && c[1] <= '9'), 1)[0];   // lá mở màn luôn là lá số
  G.bmData = { hands, deck: d, pile: [] };
  const last = st.bm ? order.indexOf(st.bm.winner) : -1, turn = last >= 0 ? last : st.round % order.length;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  const keep = st.bm && !st.bm.champ ? st.bm.score || {} : {};
  st.bm = { four: null, score: Object.fromEntries(order.map((c) => [c, keep[c] || 0])), order, turn, dir: 1, top, color: top[0], counts: {}, left: 0, drawn: false, ready: null, exposed: null, winner: null, note: pname(order[turn]) + ' đi trước' };
  sync();
}
function hostMove(cid, m) {
  const st = G.st, bm = st.bm, d = data(), h = d.hands[cid];
  if (st.phase !== 'playing' || !bm || !h) return;
  const n = bm.order.length, at = (k) => (((bm.turn + bm.dir * k) % n) + n) % n;
  const pass = (k) => { bm.turn = at(k); bm.drawn = false; bm.ready = null; };
  if (m.k === 'one') {                         // một nút UNO: tự hô, hoặc bắt người quên hô
    const x = bm.exposed;
    let note = '';
    if (x === cid) { bm.exposed = null; note = pname(cid) + ': UNO!'; }
    else {
      if (x) { draw(x, 2); bm.exposed = null; note = pname(cid) + ' bắt ' + pname(x) + ' quên hô UNO: bốc 2 lá'; }
      if (bm.order[bm.turn] === cid && h.length === 2 && bm.ready !== cid) { bm.ready = cid; note = note || pname(cid) + ': UNO!'; }
    }
    if (!note) return;
    bm.note = note;
  } else {
    if (bm.order[bm.turn] !== cid) return;
    if (bm.four) {                              // đang chờ người bị +4: bốc hoặc thách
      if (m.k === 'take') { draw(cid, 4); bm.note = pname(cid) + ' bốc 4 lá'; pass(1); }
      else if (m.k !== 'dare') return;
      else if (d.guilty) { draw(bm.four, 4); bm.note = 'Thách đúng! ' + pname(bm.four) + ' bốc 4 lá'; }
      else { draw(cid, 6); bm.note = 'Thách sai! ' + pname(cid) + ' bốc 6 lá'; pass(1); }
      bm.four = null; bm.exposed = null;
    } else if (m.k === 'play') {
      const c = m.card, prev = bm.color;
      if (!h.includes(c) || !can(c, bm) || (bm.drawn && c !== h[h.length - 1]) || (c[0] === 'w' && !Object.hasOwn(COL, m.color))) return;
      h.splice(h.lastIndexOf(c), 1); d.pile.push(bm.top);
      bm.top = c; bm.color = c[0] === 'w' ? m.color : c[0];
      bm.exposed = h.length === 1 && bm.ready !== cid ? cid : null;
      bm.note = pname(cid) + ' đánh ' + (SYM[c[1]] || c[1]);
      const num = c[1] === 'D' ? 2 : c[1] === 'F' ? 4 : 0, victim = bm.order[at(1)];
      if (!h.length) {
        if (num) draw(victim, num);
        st.phase = 'ended'; bm.winner = cid;
        bm.gain = bm.order.reduce((sum, id) => sum + d.hands[id].reduce((t, x) => t + pts(x), 0), 0);
        bm.score[cid] += bm.gain; bm.champ = bm.score[cid] >= TARGET;
        const p = st.players.find((x) => x.cid === cid); if (p) p.wins++;
      } else if (c[1] === 'F') {
        d.guilty = h.some((x) => x[0] === prev); bm.four = cid;
        bm.note += ' · ' + pname(victim) + ' bốc 4 hoặc thách'; pass(1);
      } else if (num) {
        draw(victim, num); bm.note += ' · ' + pname(victim) + ' bốc 2 và mất lượt'; pass(2);
      } else {
        if (c[1] === 'R') bm.dir *= -1;
        pass(c[1] === 'S' || (c[1] === 'R' && n === 2) ? 2 : 1);
      }
    } else if (m.k === 'draw' && !bm.drawn) {
      draw(cid, 1); bm.exposed = null; bm.note = pname(cid) + ' bốc 1 lá';
      if (can(h[h.length - 1], bm)) bm.drawn = true; else pass(1);
    } else if (m.k === 'pass' && bm.drawn) { bm.note = pname(cid) + ' bỏ lượt'; pass(1); }
    else return;
  }
  sync();
}
function autoMove(cid) {
  const bm = G.st.bm;
  if (bm.exposed && bm.exposed !== cid && Math.random() < 0.5) hostMove(cid, { k: 'one' });
  if (bm.four) { hostMove(cid, { k: Math.random() < 0.25 ? 'dare' : 'take' }); return; }
  const h = data().hands[cid], ok = (bm.drawn ? h.slice(-1) : h).filter((c) => can(c, bm, h));
  if (!ok.length) { hostMove(cid, { k: bm.drawn ? 'pass' : 'draw' }); return; }
  const card = ok.find((c) => c[0] !== 'w' && 'SRD'.includes(c[1])) || ok.find((c) => c[0] !== 'w') || ok[0];
  const count = (k) => h.filter((c) => c[0] === k).length;
  const color = Object.keys(COL).sort((a, b) => count(b) - count(a))[0];
  if (h.length === 2) hostMove(cid, { k: 'one' });
  hostMove(cid, { k: 'play', card, color });
}

/* ---------- giao diện ---------- */
document.head.insertAdjacentHTML('beforeend', `<style>
.bmrow{display:flex;flex-wrap:wrap;gap:5px;justify-content:center;margin:8px 0}
.bmc{position:relative;width:48px;height:70px;border-radius:9px;border:2px solid #fff;color:#fff;font:800 24px var(--display);text-shadow:0 1px 3px #000a;padding:0;display:inline-grid;place-items:center}
.bmc small{position:absolute;top:2px;left:4px;font-size:11px}
.bmc.dim{opacity:.4}
</style>`);
const bg = (c) => (COL[c] ? COL[c][1] : 'linear-gradient(135deg,#d93a45 0 25%,#d99a00 0 50%,#1f9d5b 0 75%,#2b72cc 0)');
const cardHtml = (c, cls = '') => `<button type="button" class="bmc${cls}" data-c="${c}" style="background:${bg(c[0])}">${SYM[c[1]] || c[1]}<small>${SYM[c[1]] || c[1]}</small></button>`;
const myHand = () => (G.role === 'host' ? data().hands[G.cid] : G.bmRound === G.st.round && G.bmHand) || [];

function renderGame() {
  const st = G.st, bm = st.bm, box = $('#rBM');
  if (!bm) { box.innerHTML = ''; return; }
  const cur = st.phase === 'playing' ? bm.order[bm.turn] : null, h = myHand();
  const seats = bm.order.map((c) => `<div class="xds${cur === c ? ' turn' : ''}${bm.winner === c ? ' win' : ''}"><div class="xdh"><b>${esc(pname(c))}${c === G.cid ? ' (bạn)' : ''}</b></div><small>${bm.counts[c]} lá</small></div>`).join('');
  const mine = h.map((c, i) => cardHtml(c, cur === G.cid && (!can(c, bm, h) || (bm.drawn && i !== h.length - 1)) ? ' dim' : '')).join('');
  box.innerHTML = `<div class="xdrow">${seats}</div>
    <div class="felt"><div class="who">${esc(bm.note)}</div><div class="bmrow">${cardHtml(bm.top)}</div>
    <div class="note">Màu: <b style="color:#fff">● ${COL[bm.color][0]}</b> <span class="bmc" style="width:18px;height:18px;border-radius:5px;background:${bg(bm.color)}"></span> · Chiều ${bm.dir > 0 ? '↻' : '↺'} · Nọc ${bm.left}</div></div>
    ${bm.order.includes(G.cid) ? `<div class="bmrow">${mine}</div>` : '<p class="hint center">Bạn đang xem ván này.</p>'}`;
}
function renderBar(bar) {
  const bm = G.st.bm;
  if (!bm) return;
  const cur = bm.order[bm.turn], me = G.cid, h = myHand(), inGame = bm.order.includes(me);
  const btn = (act, label, extra = '') => `<button class="btn" data-act="${act}" ${extra}>${label}</button>`;
  let html = '';
  if (cur === me && G.bmSel) html = Object.entries(COL).map(([k, v]) => btn('bmcolor', v[0], `data-v="${k}" style="background:${v[1]};color:#fff"`)).join(' ');
  else if (cur === me && bm.four) html = btn('bmtake', 'BỐC 4 LÁ') + ' ' + btn('bmdare', 'THÁCH +4');
  else if (cur === me) html = bm.drawn ? btn('bmpass', 'BỎ LƯỢT') : btn('bmdraw', 'BỐC 1 LÁ');
  else {
    const off = G.role === 'host' && G.st.players.some((p) => p.cid === cur && !p.online && !p.bot);
    html = `<span class="hint">Tới lượt ${esc(pname(cur))}…</span> ` + (off ? btn('bmskip', 'ĐÁNH HỘ') : '');
  }
  if ((cur === me && h.length === 2 && bm.ready !== me) || (inGame && bm.exposed)) html += ' ' + btn('bmone', 'UNO!');
  bar.innerHTML = `<div style="text-align:center">${html}</div>`;
}
function act(m) {
  G.bmSel = null;
  if (G.role === 'host') hostMove(G.cid, m);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ ...m, t: 'bmmove' });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `<details class="card how"><summary>Luật Uno (chạm để xem)</summary><ol>
      <li>Mỗi người 7 lá. Đánh lá <b>cùng màu</b> hoặc <b>cùng số / ký hiệu</b> với lá trên bàn. Ai hết bài trước thắng ván.</li>
      <li>⊘ cấm lượt, ⇄ đảo chiều, +2 bốc 2, ★ đổi màu, +4 đổi màu và người kế bốc 4.</li>
      <li>Không đánh được (hoặc không muốn) thì bốc 1 lá; lá đó hợp lệ thì được đánh ngay.</li>
      <li>+4 chỉ hợp lệ khi bạn không còn lá đúng màu đang chơi. Người bị +4 được <b>thách</b>: đúng là đánh gian thì người đánh bốc 4, sai thì người thách bốc 6.</li>
      <li>Còn 2 lá, bấm <b>UNO!</b> trước khi đánh. Ai quên, người khác bấm <b>UNO!</b> trước lượt kế để bắt bốc 2.</li>
      <li>Thắng ván được cộng điểm bài còn lại của mọi người (số = mệnh giá, ⊘ ⇄ +2 = 20, ★ +4 = 50). Đủ <b>500 điểm</b> thắng chung cuộc.</li></ol></details>
    ${host ? botCardHtml(st, { noLevel: true }) + `<button class="btn big" data-act="start" ${online < 2 ? 'disabled' : ''}>CHIA BÀI</button>` : '<p class="hint center">Chờ chủ phòng chia bài…</p>'}`;
}
function renderOver(el, host) {
  const bm = G.st.bm;
  if (!bm || !bm.winner) { el.hidden = true; return; }
  el.innerHTML = `<div class="modal"><div class="big">${bm.champ ? '🏆' : '🃏'}</div><h2>${esc(pname(bm.winner))} thắng ${bm.champ ? 'chung cuộc' : 'ván'}!</h2><p class="hint">+${bm.gain} điểm</p><div class="scores">${bm.order.map((c) => `<div class="srow"><span>${esc(pname(c))} · còn ${bm.counts[c]} lá</span><b>${bm.score[c]} điểm</b></div>`).join('')}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button></div>`;
}
function onState(st) {
  const bm = st.bm, prev = G.bmPrev;
  const cur = G.bmPrev = bm ? { round: st.round, phase: st.phase, top: bm.top, turn: bm.turn } : null;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round;
  if (fresh || prev.turn !== cur.turn) G.bmSel = null;
  if (st.phase === 'playing' && fresh) Snd.sfx('cardDeal');
  else if (prev && prev.top !== cur.top) Snd.sfx('cardflick');
  if (st.phase === 'playing' && (fresh || prev.turn !== cur.turn) && bm.order[bm.turn] === G.cid) vibrate(40);
  if (st.phase === 'ended' && prev && prev.phase === 'playing') {
    Snd.sfx(bm.winner === G.cid ? 'win' : 'other');
    if (bm.winner === G.cid) confetti();
  }
}

registerGame({
  id: 'baimau', title: 'UNO', name: 'Uno', icon: '🃏', cardTitle: 'Uno', blurb: '2–8 người · đánh cùng màu hoặc cùng số, hết bài trước thắng',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–8 người).',
  maxPlayers: 8, joinMidGame: false, kickMidGame: false, panel: '#rBM',
  bots: true,
  botTurn: (st) => (st.bm && st.players.some((p) => p.cid === st.bm.order[st.bm.turn] && p.bot) ? st.bm.order[st.bm.turn] : null),
  botAct: autoMove, botDelay: (st) => (st.bm.exposed ? 2000 : 0),
  hostStart, renderLobby, renderGame, renderOver, renderBar, onState,
  onPlayerJoined: sendHandTo,
  onResume() { const s = LS.get('bc_baimau', null); if (s && s.code === G.code) G.bmData = s.d; },
  resetLocal() { G.bmData = G.bmHand = G.bmRound = G.bmSel = G.bmPrev = null; },
  hostMessage(cid, m) { if (m.t !== 'bmmove') return false; hostMove(cid, m); return true; },
  guestMessage(m) {
    if (m.t !== 'bmhand') return false;
    G.bmHand = Array.isArray(m.hand) ? m.hand.filter((c) => /^[rygbw][0-9SRDWF]$/.test(c)) : [];
    G.bmRound = m.round; render(); return true;
  },
  onTap(e) {
    const el = e.target.closest && e.target.closest('#rBM > .bmrow button.bmc[data-c]');
    if (!el) return false;
    const bm = G.st.bm, h = myHand(), c = el.dataset.c;
    if (!bm || G.st.phase !== 'playing' || bm.order[bm.turn] !== G.cid || !h.includes(c)) return true;
    if (bm.four) toast('Chọn bốc 4 lá hoặc thách trước');
    else if (!can(c, bm) || (bm.drawn && c !== h[h.length - 1])) toast('Lá này chưa đánh được');
    else if (c[0] === 'w') { G.bmSel = c; render(); }
    else act({ k: 'play', card: c });
    return true;
  },
  actions: {
    bmcolor(b) { if (G.bmSel) act({ k: 'play', card: G.bmSel, color: b.dataset.v }); },
    bmdraw() { act({ k: 'draw' }); }, bmpass() { act({ k: 'pass' }); },
    bmone() { act({ k: 'one' }); }, bmtake() { act({ k: 'take' }); }, bmdare() { act({ k: 'dare' }); },
    bmskip() { if (G.role === 'host') autoMove(G.st.bm.order[G.st.bm.turn]); },
    botadd: hostAddBot, botdel: hostRemoveBot,
  },
});
