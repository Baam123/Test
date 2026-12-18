/* Trò Bầu cua (1–6 người): nhà cái là máy, mọi người cược chip ảo; chip được giữ qua các ván.
   Chủ phòng giữ luật và bấm LẮC. Mọi thứ đều công khai nên không có dữ liệu riêng của từng người. */
import { Snd } from '../../core/audio.js';
import { fxDiff, fxFloat, fxNums } from '../../core/fx.js';
import { botCardHtml, hostAddBot, hostRemoveBot } from '../../core/bots.js';
import { broadcast, pname, toastTo } from '../../core/host.js';
import { renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { CHIPS, SYMBOLS, UNITS, adjustBet, botBets, emptyBets, payout, rollDice, totalBet } from './rules.js';

const ROLL_MS = 1500, SHOW_MS = 1400;           // chờ xúc xắc lắc xong, rồi chờ xem kết quả trên bàn, rồi mới hiện bảng tổng kết

/* ---------- chủ phòng ---------- */
export function hostStartBC() {
  const st = G.st;
  if (!st.players.some((p) => p.online)) { toast('Chưa có ai trong phòng'); return; }
  clearTimeout(G.bcTimer);
  const old = (st.bc && st.bc.chips) || {}, chips = {}, refill = [];
  st.players.forEach((p) => {
    const c = old[p.cid];
    if (c == null) chips[p.cid] = CHIPS;
    else if (c < UNITS[0]) { chips[p.cid] = CHIPS; refill.push(p.name); }
    else chips[p.cid] = c;
  });
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.bc = { stage: 'bet', chips, bets: {}, ready: {}, dice: null, results: null,
    note: refill.length ? refill.join(', ') + ' được nạp lại ' + CHIPS + ' chip' : 'Đặt cược đi nào!' };
  broadcast();
}
const canEdit = (cid) => {
  const st = G.st, bc = st.bc;
  return st.phase === 'playing' && bc && bc.stage === 'bet' && st.players.some((p) => p.cid === cid) && bc.chips[cid] != null;
};
export function hostBet(cid, sym, delta) {
  if (!canEdit(cid)) return false;
  const bc = G.st.bc;
  const next = adjustBet(bc.bets[cid], sym, delta, bc.chips[cid]);
  if (!next) { if (delta > 0) toastTo(cid, 'Không đủ chip để cược thêm'); return false; }
  bc.bets[cid] = next; bc.ready[cid] = false;
  broadcast();
  return true;
}
export function hostClear(cid) {
  if (!canEdit(cid)) return;
  const bc = G.st.bc; bc.bets[cid] = emptyBets(); bc.ready[cid] = false; broadcast();
}
export function hostReady(cid, v) {
  if (!canEdit(cid)) return;
  const bc = G.st.bc;
  if (v && !totalBet(bc.bets[cid])) { toastTo(cid, 'Chưa đặt cược gì cả'); return; }
  bc.ready[cid] = !!v; broadcast();
}
export function hostRoll() {
  const st = G.st, bc = st.bc;
  if (G.role !== 'host' || st.phase !== 'playing' || !bc || bc.stage !== 'bet') return;
  if (!st.players.some((p) => totalBet(bc.bets[p.cid]) > 0)) { toast('Chưa ai đặt cược'); return; }
  bc.stage = 'roll'; bc.dice = rollDice(); bc.note = 'Đang lắc…';
  broadcast();
  clearTimeout(G.bcTimer);
  G.bcTimer = setTimeout(bcReveal, ROLL_MS);
}
function bcReveal() {                        // xúc xắc dừng: tính tiền
  const st = G.st, bc = st.bc;
  if (!bc || bc.stage !== 'roll' || st.phase !== 'playing') return;
  const deltas = {};
  st.players.forEach((p) => {
    const b = bc.bets[p.cid];
    if (!b || !totalBet(b)) return;
    const d = payout(b, bc.dice);
    deltas[p.cid] = d; bc.chips[p.cid] = (bc.chips[p.cid] || 0) + d;
  });
  bc.results = { deltas }; bc.stage = 'show';
  const names = bc.dice.map((s) => SYMBOLS[s].name).join(' · ');
  bc.note = names;
  broadcast();
  clearTimeout(G.bcTimer);
  G.bcTimer = setTimeout(bcFinish, SHOW_MS);
}
function bcFinish() {                        // trao 🏆 cho người lời nhiều nhất ván này
  const st = G.st, bc = st.bc;
  if (!bc || bc.stage !== 'show' || st.phase !== 'playing') return;
  const ds = bc.results.deltas, best = Math.max(0, ...Object.values(ds));
  const top = best > 0 ? Object.keys(ds).filter((c) => ds[c] === best) : [];
  top.forEach((c) => { const p = st.players.find((x) => x.cid === c); if (p) p.wins++; });
  bc.results.top = top;
  st.phase = 'ended';
  broadcast();
}
export function bcOnResume() {
  const bc = G.st.bc;
  if (!bc || G.st.phase !== 'playing') return;
  if (bc.stage === 'roll') bcReveal();
  if (G.st.bc.stage === 'show') bcFinish();
}
export function bcOnJoined(cid) {            // người vào giữa chừng: có chip để cược từ ván này
  const bc = G.st.bc;
  if (bc && bc.chips[cid] == null) { bc.chips[cid] = CHIPS; broadcast(); }
}
export function bcHostMessage(cid, m) {
  if (m.t === 'bcbet') { hostBet(cid, Number(m.s), Number(m.d)); return true; }
  if (m.t === 'bcclear') { hostClear(cid); return true; }
  if (m.t === 'bcready') { hostReady(cid, !!m.v); return true; }
  return false;
}

/* ---------- máy ---------- */
export function bcBotTurn(st) {
  const bc = st.bc;
  if (st.phase !== 'playing' || !bc || bc.stage !== 'bet') return null;
  const b = st.players.find((p) => p.bot && !bc.ready[p.cid] && bc.chips[p.cid] != null);
  return b ? b.cid : null;
}
export function bcBotAct(cid) {
  const bc = G.st.bc;
  if (!bc || bc.stage !== 'bet') return;
  bc.bets[cid] = botBets(bc.chips[cid]); bc.ready[cid] = true;
  broadcast();
}

/* ---------- gửi lệnh (chủ phòng gọi thẳng, khách gửi qua mạng) ---------- */
function send(m) {
  if (G.role === 'host') bcHostMessage(G.cid, m);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send(m);
  else toast('Đang mất kết nối, thử lại sau giây lát');
}
const unit = () => (UNITS.includes(G.bcUnit) ? G.bcUnit : UNITS[1]);

/* ---------- giao diện ---------- */
export function renderLobbyBC(st, host) {
  const online = st.players.filter((p) => p.online).length;
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Bầu cua (chạm để xem)</summary><ol>
        <li>Sáu mặt: <b>🦌 Nai · 🍐 Bầu · 🐓 Gà · 🐟 Cá · 🦀 Cua · 🦐 Tôm</b>. Máy làm cái, lắc <b>3 xúc xắc</b>.</li>
        <li>Mỗi người bắt đầu với <b>${CHIPS} chip ảo</b>. Chạm vào một mặt để cược, chọn mức chip ở thanh dưới. Muốn bớt thì bấm nút <b>−</b> trong ô.</li>
        <li>Mặt bạn cược ra <b>1 con</b> thì lời 1 lần, <b>2 con</b> lời 2 lần, <b>3 con</b> lời 3 lần tiền cược (và giữ lại tiền cược). Không ra con nào thì mất tiền cược.</li>
        <li>Đặt xong bấm <b>XONG</b>. Chủ phòng bấm <b>LẮC</b> khi mọi người sẵn sàng.</li>
        <li>Chip được giữ qua các ván; hết chip thì được nạp lại ${CHIPS}. Ai lời nhiều nhất mỗi ván nhận 🏆.</li>
      </ol></details>
    ${host ? botCardHtml(st, { noLevel: true }) : ''}
    ${host
      ? `<button class="btn big" data-act="start" ${online < 1 ? 'disabled' : ''}>BẮT ĐẦU</button>
         <p class="hint center">Chơi một mình với máy hoặc gửi mã phòng cho người chơi cùng (tối đa 6).</p>`
      : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
const diceCount = (bc) => (bc.dice || []).reduce((a, s) => { a[s] = (a[s] || 0) + 1; return a; }, {});

export function renderBC() {
  const st = G.st, bc = st.bc, box = $('#rBC');
  if (!bc) { box.innerHTML = ''; return; }
  const bet = bc.stage === 'bet', shown = bc.stage === 'show' || st.phase === 'ended';
  const mine = bc.bets[G.cid] || emptyBets(), myTot = totalBet(mine), myChips = bc.chips[G.cid];
  const cnt = diceCount(bc);
  const table = SYMBOLS.map((_, i) => st.players.reduce((a, p) => a + ((bc.bets[p.cid] || [])[i] || 0), 0));
  const strip = st.players.map((p) => {
    const c = p.cid, b = bc.bets[c] || emptyBets(), d = bc.results && bc.results.deltas[c];
    const sum = b.map((v, i) => (v ? `<i>${SYMBOLS[i].icon}${v}</i>` : '')).join('');
    const me = c === G.cid;
    return `<div data-c="${esc(c)}" class="pks bcp${me ? ' me' : ''}${p.online ? '' : ' off'}${shown && d > 0 ? ' win' : ''}">
      <div class="xdh"><b>${p.bot ? '🤖 ' : ''}${esc(p.name)}${me ? ' (bạn)' : ''}</b>${bet && bc.ready[c] ? ' <span class="good">✓</span>' : ''}</div>
      <div class="chips">💰 <span data-n="s${esc(c)}">${bc.chips[c] == null ? 0 : bc.chips[c]}</span>${shown && d != null ? ` <b class="${d > 0 ? 'good' : d < 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${d}</b>` : ''}</div>
      ${sum ? `<small class="bcb">${sum}</small>` : ''}
    </div>`;
  }).join('');
  const reveal = bc.stage === 'show' || st.phase === 'ended';
  const dice = reveal && bc.dice
    ? bc.dice.map((s, i) => `<div class="bcdie" data-k="d${st.round}-${i}">${SYMBOLS[s].icon}</div>`).join('')
    : '<div class="bcdie q">?</div>'.repeat(3);
  const lkey = G.code + ':' + st.round;                      // bát úp: đậy lúc cược, lắc khi lắc, nhấc lên đúng một lần khi mở
  const lift = bc.stage === 'show' && G.bcLift !== lkey;
  if (bc.stage === 'show') G.bcLift = lkey;
  const bowl = bc.stage === 'bet' ? '<div class="bcbowl"></div>' : bc.stage === 'roll' ? '<div class="bcbowl shake"></div>' : lift ? '<div class="bcbowl lift"></div>' : '';
  const was = G.bcMine && G.bcMine.code === G.code && G.bcMine.round === st.round ? G.bcMine.b : null;   // cược vừa tăng thì ô nảy lên
  G.bcMine = { code: G.code, round: st.round, b: mine.slice() };
  let hi = 0;
  const cells = SYMBOLS.map((s, i) => {
    const k = shown ? cnt[i] || 0 : 0, up = !!was && mine[i] > (was[i] || 0);
    const stack = mine[i] ? '<span class="bcs">' + '<s></s>'.repeat(Math.min(5, Math.max(1, Math.ceil(mine[i] / UNITS[1])))) + '</span>' : '';
    return `<div class="bcc${mine[i] ? ' on' : ''}${up ? ' add' : ''}${shown && k ? ' hit' : ''}${shown && !k && mine[i] ? ' lose' : ''}" data-s="${i}"${shown && k ? ` style="--hi:${hi++}"` : ''}>
      <span class="bci">${s.icon}</span><span class="bcn">${s.name}</span>
      ${table[i] ? `<span class="bct">cả bàn ${table[i]}</span>` : ''}
      ${mine[i] ? `<b class="bca${up ? ' up' : ''}">${mine[i]}</b>${stack}${bet ? `<button class="bcm" data-s="${i}" aria-label="Bớt cược ${s.name}">−</button>` : ''}` : ''}
      ${shown && k ? `<span class="bck">×${k}</span>` : ''}
    </div>`;
  }).join('');
  box.innerHTML = `<div class="xdrow${st.players.length >= 3 ? ' g3' : ''}">${strip}</div>
    <div class="felt bcfelt"><div class="bcstage"><div class="bcdice">${dice}</div>${bowl}</div><div class="who">${esc(bc.note || '')}</div></div>
    <div class="bcgrid${bet ? '' : ' lock'}">${cells}</div>
    ${bc.chips[G.cid] != null ? `<div class="xdme"><div class="chips">Đang cược <b>${myTot}</b> · còn lại <b>${Math.max(0, myChips - (bet ? myTot : 0))}</b> chip</div></div>` : ''}`;
  fxDiff(box, 'bc', G.code + ':' + st.round);
  fxNums(box, 'bc:');
  const fkey = G.code + ':' + st.round + ':' + (bc.results ? 1 : 0);
  if (bc.results && G.bcFloat !== fkey) {          // lời/lỗ bay lên ở chỗ từng người
    G.bcFloat = fkey;
    Object.keys(bc.results.deltas).forEach((c, i) => setTimeout(() => {
      const el = Array.from(box.querySelectorAll('[data-c]')).find((e) => e.dataset.c === c), d = bc.results.deltas[c];
      fxFloat(el, (d > 0 ? '+' : '') + d + ' 💰', d > 0 ? 'win' : 'neg');
    }, 200 + i * 160));
  }
}
export function renderBCBar(bar) {
  const st = G.st, bc = st.bc, host = G.role === 'host';
  if (!bc) { bar.innerHTML = ''; return; }
  if (bc.stage !== 'bet') { bar.innerHTML = `<p class="hint center" style="margin:6px">${bc.stage === 'roll' ? 'Đang lắc…' : 'Xem kết quả…'}</p>`; return; }
  const me = bc.chips[G.cid] != null, rd = !!bc.ready[G.cid];
  const sel = unit(), total = st.players.length, done = st.players.filter((p) => bc.ready[p.cid]).length;
  bar.innerHTML = (me ? `<div class="bcu">${UNITS.map((u) => `<button class="seg${u === sel ? ' on' : ''}" data-act="bcunit" data-v="${u}">${u}</button>`).join('')}</div>` : '') +
    `<div class="bcact${host ? ' h' : ''}">` +
    (me ? `<button class="ghostbtn" data-act="bcclear">Xoá</button><button class="${rd ? 'ghostbtn' : 'btn'}" data-act="bcready">${rd ? 'SỬA' : 'XONG ✓'}</button>`
        : '<p class="hint center" style="margin:6px;grid-column:1/-1">Bạn vào giữa ván, chờ ván sau để cược…</p>') +
    (host ? `<button class="btn red" data-act="bcroll">LẮC ${done}/${total}</button>` : '') + '</div>';
}
export function renderOverBC(el, host) {
  const st = G.st, bc = st.bc, r = bc && bc.results;
  if (!r) { el.hidden = true; return; }
  const top = new Set(r.top || []), cnt = diceCount(bc);
  const rows = st.players.filter((p) => r.deltas[p.cid] != null).map((p) => {
    const d = r.deltas[p.cid], b = bc.bets[p.cid] || [];
    const sum = b.map((v, i) => (v ? SYMBOLS[i].icon + v : '')).filter(Boolean).join(' ');
    return `<div class="srow"><span>${top.has(p.cid) ? '🏆 ' : ''}${esc(p.name)}<small class="hint"> · ${esc(sum)}</small></span><b class="${d > 0 ? 'good' : d < 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${d}</b></div>`;
  }).join('') || '<p class="hint">Ván này không ai cược.</p>';
  const chips = [...st.players].sort((a, b) => (bc.chips[b.cid] || 0) - (bc.chips[a.cid] || 0))
    .map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>💰 ${bc.chips[p.cid] == null ? 0 : bc.chips[p.cid]} · 🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">🎲</div><h2>${bc.dice.map((s) => SYMBOLS[s].icon).join(' ')}</h2>
    <p class="hint">${esc(bc.dice.map((s) => SYMBOLS[s].name).join(' · '))}${Object.keys(cnt).some((s) => cnt[s] === 3) ? ' · BA CON GIỐNG NHAU!' : ''}</p>
    <div class="scores">${rows}</div><div class="scores">${chips}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}

export function bcOnState(st) {
  const bc = st.bc, prev = G.bcPrev;
  const cur = bc ? { round: st.round, stage: bc.stage, bets: totalBet(bc.bets[G.cid]) } : null;
  G.bcPrev = cur;
  if (!cur) { G.lastPhase = st.phase; return; }
  const same = prev && prev.round === cur.round;
  if (!same) Snd.sfx('chips', 0.4);
  else if (prev.stage === 'bet' && cur.stage === 'roll') { Snd.sfx('shake'); vibrate(40); }
  else if (prev.stage === 'roll' && cur.stage === 'show') {
    const d = bc.results && bc.results.deltas[G.cid];
    if (d > 0) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else if (d < 0) Snd.sfx('other');
  }
  G.lastPhase = st.phase;
}
export function bcResetLocal() { clearTimeout(G.bcTimer); G.bcPrev = null; G.bcFloat = null; G.bcLift = null; G.bcMine = null; }

registerGame({
  id: 'baucua', title: 'BẦU CUA', name: 'Bầu cua', icon: '🦀', cardTitle: 'Bầu cua', blurb: '1–6 người · máy làm cái, chip ảo giữ qua các ván',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn lắc xúc xắc và giữ luật. Gửi mã phòng cho người chơi cùng (tối đa 6), hoặc chơi với máy.',
  maxPlayers: 6, joinMidGame: true, kickMidGame: true, panel: '#rBC',
  bots: true, botTurn: bcBotTurn, botAct: bcBotAct,
  quietActs: ['bcunit', 'bcclear', 'bcready', 'bcroll'],
  hostStart: hostStartBC, onResume: bcOnResume, onPlayerJoined: bcOnJoined, resetLocal: bcResetLocal, onState: bcOnState,
  renderLobby: renderLobbyBC, renderGame: () => renderBC(), renderOver: renderOverBC, renderBar: (bar) => renderBCBar(bar),
  hostMessage: bcHostMessage,
  onTap(e) {
    const m = e.target.closest('#rBC .bcm[data-s]');
    if (m) { if (G.st.bc && G.st.bc.stage === 'bet') { send({ t: 'bcbet', s: +m.dataset.s, d: -unit() }); Snd.sfx('chipoff'); } return true; }
    const c = e.target.closest('#rBC .bcc[data-s]');
    if (c) {
      if (G.st.bc && G.st.bc.stage === 'bet' && G.st.bc.chips[G.cid] != null) {
        const my = totalBet(G.st.bc.bets[G.cid]);
        if (my + unit() > G.st.bc.chips[G.cid]) { toast('Không đủ chip để cược thêm'); vibrate(60); Snd.sfx('err'); }
        else { send({ t: 'bcbet', s: +c.dataset.s, d: unit() }); Snd.sfx('chip'); }
      }
      return true;
    }
    return false;
  },
  actions: {
    bcunit(b) { G.bcUnit = +b.dataset.v; renderActionBar(); },
    bcclear() { send({ t: 'bcclear' }); },
    bcready() { const bc = G.st.bc; send({ t: 'bcready', v: !(bc && bc.ready[G.cid]) }); },
    bcroll() { if (G.role === 'host') hostRoll(); },
    botadd() { hostAddBot(); },
    botdel() { hostRemoveBot(); },
  },
});
