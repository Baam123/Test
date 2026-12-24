/* Uno (2–8 người). Chủ phòng giữ bài trên tay, nọc và bài đã đánh. Lá bài = màu (r y g b, w = đổi màu) + ký hiệu. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot } from '../../core/bots.js';
import { broadcast, pname, sendTo } from '../../core/host.js';
import { render } from '../../core/room.js';
import { Say } from '../../core/speech.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS, esc, shuffle } from '../../core/util.js';
import { registerGame } from '../registry.js';

const COL = { r: ['Đỏ', '#d93a45'], y: ['Vàng', '#d99a00'], g: ['Xanh lá', '#1f9d5b'], b: ['Xanh dương', '#2b72cc'],
  p: ['Hồng', '#d6408f'], t: ['Xanh ngọc', '#0f8f8f'], o: ['Cam', '#e06a1b'], v: ['Tím', '#6f45c2'] };
const colorsOf = (dark) => (dark ? ['p', 't', 'o', 'v'] : ['r', 'y', 'g', 'b']);
const SYM = { S: '⊘', R: '⇄', D: '+2', W: '★', F: '+4', A: '+1', V: '+5', E: '⊘⊘', L: '⇅', T: '+2', C: '+?' };
const DRAW = { D: 2, F: 4, A: 1, V: 5, T: 2, C: 0 };   // C = bốc tới khi ra đúng màu
const side = (dark, vals, wild) => [...colorsOf(dark).flatMap((c) => [...vals].map((v) => c + v)), ...['wW', wild].flatMap((x) => [x, x, x, x])];
/* Uno Flip: mỗi lá 2 mặt, chuỗi 4 ký tự = mặt sáng + mặt tối */
function deck(flip) {
  if (!flip) return side(false, '0123456789SRD123456789SRD', 'wF');
  const dark = shuffle(side(true, '123456789123456789VVRREELL', 'wC'));
  return side(false, '123456789123456789AARRSSLL', 'wT').map((c, i) => c + dark[i]);
}
const face = (c) => (G.st.bm.dark ? c.slice(2) : c.slice(0, 2));
const can = (f, bm) => f[0] === 'w' || f[0] === bm.color || f[1] === bm.top[1];
const PTS = { S: 20, R: 20, D: 20, F: 50, T: 50, C: 60, A: 10, V: 20, E: 30, L: 20 };
const pts = (f, flip) => PTS[f[1]] ?? (f[1] === 'W' ? (flip ? 40 : 50) : Number(f[1]));
const TARGET = 500;
const shout = () => {
  try {
    const voice = G.set.say && Say.pick();
    if (voice) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance('u nô'), { voice, lang: voice.lang }));
  } catch (e) {}
};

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
  if (bm.flip) bm.backs = Object.fromEntries(bm.order.map((c) => [c, data().hands[c].map((x) => (bm.dark ? x.slice(0, 2) : x.slice(2)))]));   // Flip: ai cũng thấy mặt sau bài người khác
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
  const flip = !!st.unoFlip, d = shuffle(deck(flip));
  const hands = Object.fromEntries(order.map((c) => [c, d.splice(0, 7)]));
  const first = d.splice(d.findIndex((c) => c[1] >= '0' && c[1] <= '9'), 1)[0];
  G.bmData = { hands, deck: d, pile: [], top: first };
  const keep = st.bm && !st.bm.champ && st.bm.flip === flip ? st.bm.score || {} : {};
  const last = st.bm ? order.indexOf(st.bm.winner) : -1, turn = last >= 0 ? last : st.round % order.length;
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.bm = { flip, dark: false, order, turn, dir: 1, top: first.slice(0, 2), color: first[0], counts: {}, left: 0, drawn: false, ready: null, four: null, calls: 0, winner: null,
    score: Object.fromEntries(order.map((c) => [c, keep[c] || 0])), note: pname(order[turn]) + ' đi trước' };
  sync();
}
function punish(cid, sym, extra = 0) {
  const h = data().hands[cid];
  if (sym !== 'C') draw(cid, DRAW[sym]);
  else for (let i = 0; i < 112; i++) {
    const n = h.length; draw(cid, 1);
    if (h.length === n || face(h[n])[0] === G.st.bm.color) break;
  }
  draw(cid, extra);
}
/* lật cả bàn: chồng bài đã đánh úp ngược lại (lá cũ nhất lên trên), nọc và bài trên tay đổi mặt */
function flipAll() {
  const bm = G.st.bm, d = data(), seq = [...d.pile, d.top];
  bm.dark = !bm.dark;
  const i = Math.max(0, seq.findIndex((c) => face(c)[0] !== 'w'));
  d.top = seq.splice(i, 1)[0]; d.pile = seq.reverse(); d.deck.reverse();
  bm.top = face(d.top); bm.color = bm.top[0] === 'w' ? colorsOf(bm.dark)[0] : bm.top[0];
}
function hostMove(cid, m) {
  const st = G.st, bm = st.bm, d = data(), h = d.hands[cid];
  if (st.phase !== 'playing' || !bm || !h || bm.order[bm.turn] !== cid) return;
  const n = bm.order.length, at = (k) => (((bm.turn + bm.dir * k) % n) + n) % n;
  const pass = (k) => { bm.turn = at(k); bm.drawn = false; bm.ready = null; };
  if (m.k === 'one') {
    if (h.length !== 2 || bm.ready === cid) return;
    bm.ready = cid; bm.calls++; bm.note = pname(cid) + ': UNO!';
  } else if (bm.four) {
    const sym = bm.top[1];
    if (m.k === 'take') { punish(cid, sym); bm.note = pname(cid) + ' bốc bài phạt'; pass(1); }
    else if (m.k !== 'dare') return;
    else if (d.guilty) { punish(bm.four, sym); bm.note = 'Thách đúng! ' + pname(bm.four) + ' bị phạt'; }
    else { punish(cid, sym, 2); bm.note = 'Thách sai! ' + pname(cid) + ' bốc thêm 2'; pass(1); }
    bm.four = null;
  } else if (m.k === 'play') {
    const c = m.card;
    if (!h.includes(c) || (bm.drawn && c !== h[h.length - 1])) return;
    const fc = face(c), sym = fc[1], prev = bm.color;
    if (!can(fc, bm) || (fc[0] === 'w' && !colorsOf(bm.dark).includes(m.color))) return;
    h.splice(h.lastIndexOf(c), 1); d.pile.push(d.top); d.top = c;
    bm.top = fc; bm.color = fc[0] === 'w' ? m.color : fc[0];
    bm.note = pname(cid) + ' đánh ' + (SYM[sym] || sym);
    d.guilty = h.some((x) => face(x)[0] === prev);
    if (h.length === 1 && bm.ready !== cid) { draw(cid, 2); bm.note += ' · quên hô UNO, bốc 2'; }
    const victim = bm.order[at(1)];
    if (!h.length) {
      if (sym in DRAW) punish(victim, sym);
      st.phase = 'ended'; bm.winner = cid;
      bm.gain = bm.order.reduce((sum, id) => sum + d.hands[id].reduce((t, x) => t + pts(face(x), bm.flip), 0), 0);
      bm.score[cid] += bm.gain; bm.champ = bm.score[cid] >= TARGET;
      const p = st.players.find((x) => x.cid === cid); if (p) p.wins++;
    } else if ('FTC'.includes(sym)) {
      bm.four = cid; bm.note += ' · ' + pname(victim) + ' chịu phạt hoặc thách'; pass(1);
    } else if (sym in DRAW) {
      punish(victim, sym); bm.note += ' · ' + pname(victim) + ' bốc ' + DRAW[sym] + ' và mất lượt'; pass(2);
    } else if (sym === 'L') { flipAll(); bm.note += bm.dark ? ' · LẬT sang mặt tối!' : ' · LẬT về mặt sáng!'; pass(1); }
    else if (sym === 'E') pass(0);
    else {
      if (sym === 'R') bm.dir *= -1;
      pass(sym === 'S' || (sym === 'R' && n === 2) ? 2 : 1);
    }
  } else if (m.k === 'draw' && !bm.drawn) {
    draw(cid, 1); bm.note = pname(cid) + ' bốc 1 lá';
    if (can(face(h[h.length - 1]), bm)) bm.drawn = true; else pass(1);
  } else if (m.k === 'pass' && bm.drawn) { bm.note = pname(cid) + ' bỏ lượt'; pass(1); }
  else return;
  sync();
}
function autoMove(cid) {
  const bm = G.st.bm;
  if (bm.four) { hostMove(cid, { k: Math.random() < 0.25 ? 'dare' : 'take' }); return; }
  const h = data().hands[cid], ok = (bm.drawn ? h.slice(-1) : h).filter((c) => can(face(c), bm));
  if (!ok.length) { hostMove(cid, { k: bm.drawn ? 'pass' : 'draw' }); return; }
  const plain = ok.filter((c) => face(c)[0] !== 'w'), card = plain.find((c) => face(c)[1] > '9') || plain[0] || ok[0];
  const count = (k) => h.filter((c) => face(c)[0] === k).length;
  const color = colorsOf(bm.dark).sort((a, b) => count(b) - count(a))[0];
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
const bg = (c) => (COL[c] ? COL[c][1] : `linear-gradient(135deg,${colorsOf(G.st.bm.dark).map((k, i) => `${COL[k][1]} ${i * 25}% ${i * 25 + 25}%`).join()})`);
const faceHtml = (f, extra = '', cls = '') => `<button type="button" class="bmc${cls}" ${extra} style="background:${bg(f[0])}">${SYM[f[1]] || f[1]}<small>${SYM[f[1]] || f[1]}</small></button>`;
const myHand = () => (G.role === 'host' ? data().hands[G.cid] : G.bmRound === G.st.round && G.bmHand) || [];

function renderGame() {
  const st = G.st, bm = st.bm, box = $('#rBM');
  if (!bm || !COL[bm.color]) { box.innerHTML = ''; return; }
  const cur = st.phase === 'playing' ? bm.order[bm.turn] : null, h = myHand();
  const back = (f) => `<span style="display:inline-block;min-width:17px;margin:1px;border-radius:4px;font:700 10px/18px var(--display);color:#fff;background:${COL[f[0]] ? COL[f[0]][1] : '#444'}">${SYM[f[1]] || f[1]}</span>`;
  const seats = bm.order.map((c) => `<div class="xds${cur === c ? ' turn' : ''}${bm.winner === c ? ' win' : ''}"><div class="xdh"><b>${esc(pname(c))}${c === G.cid ? ' (bạn)' : ''}</b></div><small>${bm.counts[c]} lá</small>${bm.flip && c !== G.cid ? `<div>${(bm.backs[c] || []).map(back).join('')}</div>` : ''}</div>`).join('');
  const mine = h.map((c, i) => faceHtml(face(c), `data-c="${c}"`, cur === G.cid && (!can(face(c), bm) || (bm.drawn && i !== h.length - 1)) ? ' dim' : '')).join('');
  box.innerHTML = `<div class="xdrow">${seats}</div>
    <div class="felt" style="${bm.dark ? 'background:#2b1745' : ''}"><div class="who">${esc(bm.note)}</div><div class="bmrow">${faceHtml(bm.top)}</div>
    <div class="note">Màu: <b style="color:#fff">${COL[bm.color][0]}</b> <span class="bmc" style="width:18px;height:18px;border-radius:5px;background:${bg(bm.color)}"></span> · Chiều ${bm.dir > 0 ? '↻' : '↺'} · Nọc ${bm.left}${bm.flip ? (bm.dark ? ' · Mặt tối' : ' · Mặt sáng') : ''}</div></div>
    ${bm.order.includes(G.cid) ? `<div class="bmrow">${mine}</div>` : '<p class="hint center">Bạn đang xem ván này.</p>'}`;
}
function renderBar(bar) {
  const bm = G.st.bm;
  if (!bm) return;
  const cur = bm.order[bm.turn], me = G.cid;
  const btn = (act, label, extra = '') => `<button class="btn" data-act="${act}" ${extra}>${label}</button>`;
  let html = '';
  if (cur === me && G.bmSel) html = colorsOf(bm.dark).map((k) => btn('bmcolor', COL[k][0], `data-v="${k}" style="background:${COL[k][1]};color:#fff"`)).join(' ');
  else if (cur === me && bm.four) html = btn('bmtake', { F: 'BỐC 4 LÁ', T: 'BỐC 2 LÁ', C: 'BỐC TỚI KHI RA MÀU' }[bm.top[1]]) + ' ' + btn('bmdare', 'THÁCH');
  else if (cur === me) html = bm.drawn ? btn('bmpass', 'BỎ LƯỢT') : btn('bmdraw', 'BỐC 1 LÁ');
  else {
    const off = G.role === 'host' && G.st.players.some((p) => p.cid === cur && !p.online && !p.bot);
    html = `<span class="hint">Tới lượt ${esc(pname(cur))}…</span> ` + (off ? btn('bmskip', 'ĐÁNH HỘ') : '');
  }
  if (cur === me && !bm.four && myHand().length === 2 && bm.ready !== me) html += ' ' + btn('bmone', 'UNO!');
  bar.innerHTML = `<div style="text-align:center">${html}</div>`;
}
function act(m) {
  G.bmSel = null;
  if (G.role === 'host') hostMove(G.cid, m);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send({ ...m, t: 'bmmove' });
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
function renderLobby(st, host) {
  const online = st.players.filter((p) => p.online).length, flip = !!st.unoFlip;
  const mode = (v, label) => `<button class="seg${flip === !!v ? ' on' : ''}" data-act="bmmode" data-v="${v}" ${host ? '' : 'disabled'}>${label}</button>`;
  $('#rLobby').innerHTML = `<div class="card"><h3>Kiểu chơi</h3><div class="segs">${mode(0, 'Uno')}${mode(1, 'Uno Flip')}</div></div>
    <details class="card how"><summary>Luật ${flip ? 'Uno Flip' : 'Uno'} (chạm để xem)</summary><ol>
      <li>Mỗi người 7 lá. Đánh lá cùng màu hoặc cùng số / ký hiệu. Không đánh thì bốc 1 lá.</li>
      <li>Còn 2 lá, bấm <b>UNO!</b> trước khi đánh. Quên thì tự động bốc 2.</li>
      ${flip ? `<li>Lá ⇅ lật cả bàn giữa mặt sáng và mặt tối. Bạn thấy được mặt sau bài người khác.</li>
      <li>Mặt sáng: +1, cấm lượt, đảo chiều, đổi màu, đổi màu +2.</li>
      <li>Mặt tối: +5, ⊘⊘ cấm tất cả (bạn đi tiếp), đảo chiều, đổi màu, +? (người kế bốc tới khi ra màu bạn chọn).</li>` : '<li>⊘ cấm lượt, ⇄ đảo chiều, +2, ★ đổi màu, +4 đổi màu.</li>'}
      <li>Lá đổi màu kèm bốc bài chỉ hợp lệ khi bạn hết màu đang chơi. Người bị phạt được <b>thách</b>: đúng thì người đánh chịu phạt, sai thì người thách bốc thêm 2.</li>
      <li>Thắng ván được cộng điểm bài còn lại của mọi người, đủ <b>500</b> thì thắng chung cuộc.</li></ol></details>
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
  const cur = G.bmPrev = bm ? { round: st.round, phase: st.phase, top: bm.top, turn: bm.turn, calls: bm.calls } : null;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round;
  if (fresh || prev.turn !== cur.turn) G.bmSel = null;
  if (!fresh && cur.calls > prev.calls) shout();
  if (st.phase === 'playing' && fresh) Snd.sfx('cardDeal');
  else if (prev && prev.top !== cur.top) Snd.sfx('cardflick');
  if (st.phase === 'playing' && (fresh || prev.turn !== cur.turn) && bm.order[bm.turn] === G.cid) vibrate(40);
  if (st.phase === 'ended' && prev && prev.phase === 'playing') {
    Snd.sfx(bm.winner === G.cid ? 'win' : 'other');
    if (bm.winner === G.cid) confetti();
  }
}

registerGame({
  id: 'baimau', title: 'UNO', name: 'Uno', icon: '🃏', cardTitle: 'Uno', blurb: '2–8 người · đánh cùng màu hoặc cùng số, hết bài trước thắng · có cả Uno Flip',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn chia bài và giữ luật. Gửi mã phòng cho người chơi cùng (2–8 người).',
  maxPlayers: 8, joinMidGame: false, kickMidGame: false, panel: '#rBM',
  bots: true,
  botTurn: (st) => (st.bm && st.players.some((p) => p.cid === st.bm.order[st.bm.turn] && p.bot) ? st.bm.order[st.bm.turn] : null),
  botAct: autoMove,
  hostStart, renderLobby, renderGame, renderOver, renderBar, onState,
  onPlayerJoined: sendHandTo,
  onResume() { const s = LS.get('bc_baimau', null); if (s && s.code === G.code) G.bmData = s.d; },
  resetLocal() { G.bmData = G.bmHand = G.bmRound = G.bmSel = G.bmPrev = null; },
  hostMessage(cid, m) { if (m.t !== 'bmmove') return false; hostMove(cid, m); return true; },
  guestMessage(m) {
    if (m.t !== 'bmhand') return false;
    G.bmHand = Array.isArray(m.hand) ? m.hand.filter((c) => /^[rygbw][0-9A-Z]([ptovw][0-9A-Z])?$/.test(c)) : [];
    G.bmRound = m.round; render(); return true;
  },
  onTap(e) {
    const el = e.target.closest && e.target.closest('#rBM > .bmrow button.bmc[data-c]');
    if (!el) return false;
    const bm = G.st.bm, h = myHand(), c = el.dataset.c;
    if (!bm || G.st.phase !== 'playing' || bm.order[bm.turn] !== G.cid || !h.includes(c)) return true;
    if (bm.four) toast('Chọn bốc bài hoặc thách trước');
    else if (!can(face(c), bm) || (bm.drawn && c !== h[h.length - 1])) toast('Lá này chưa đánh được');
    else if (face(c)[0] === 'w') { G.bmSel = c; render(); }
    else act({ k: 'play', card: c });
    return true;
  },
  actions: {
    bmmode(b) { if (G.role === 'host' && G.st.phase !== 'playing') { G.st.unoFlip = b.dataset.v === '1'; broadcast(); } },
    bmcolor(b) { if (G.bmSel) act({ k: 'play', card: G.bmSel, color: b.dataset.v }); },
    bmdraw() { act({ k: 'draw' }); }, bmpass() { act({ k: 'pass' }); },
    bmone() { act({ k: 'one' }); }, bmtake() { act({ k: 'take' }); }, bmdare() { act({ k: 'dare' }); },
    bmskip() { if (G.role === 'host') autoMove(G.st.bm.order[G.st.bm.turn]); },
    botadd: hostAddBot, botdel: hostRemoveBot,
  },
});
