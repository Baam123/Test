/* Trò Bắn tàu (Battleship): Solo 2 người hoặc Đội 2 đấu 2. Lưới 10×10, 4 tàu dài 4-3-3-2, bắn trúng thì được bắn tiếp.
   Chủ phòng giữ luật và GIỮ KÍN vị trí tàu: tàu nằm trong G.btData (chỉ trên máy chủ phòng, không nằm trong G.st vì G.st gửi cho cả phòng).
   Mỗi người chỉ nhận riêng tàu của ĐỘI MÌNH (tin 'btfleet'). Ô đã bắn và tàu đã chìm là thông tin công khai, nằm trong G.st.bt.
   Đội 2v2: hai đồng đội dùng chung một hạm đội (người thứ nhất đặt tàu 4 + tàu 2, người thứ hai đặt hai tàu 3) và lần lượt bắn từng loạt. */
import { Snd } from '../../core/audio.js';
import { botCardHtml, hostAddBot, hostRemoveBot, hostSetBotLevel, isBot } from '../../core/bots.js';
import { broadcast, pname, sendTo, toastTo } from '../../core/host.js';
import { render as renderRoom, renderActionBar } from '../../core/room.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, esc } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { chooseShot } from './bot.js';
import { CELLS, FLEET, N, clampStart, dirOf, fire, lobbyTeams, overlaps, randomPlace, shipCells, shooterOf, slotsFor } from './rules.js';

const modeOf = (st) => (st.btMode === 'team' ? 'team' : 'solo');
const teamOf = (bt, cid) => bt.teams.findIndex((t) => t.includes(cid));
const playerOf = (cid) => G.st.players.find((p) => p.cid === cid);
const end = () => { clearTimeout(G.btTimer); G.btTimer = setTimeout(finish, 1200); };

/* ---------- dữ liệu riêng của chủ phòng ----------
   G.btData.ships[cid][k] = các ô của tàu số k do người đó đặt. Được lưu chung vào bản lưu phòng (saveHost trong session.js)
   để chủ phòng tải lại trang vẫn mở lại được ván đang chơi. */
const data = () => G.btData || (G.btData = { ships: {} });
function fleetOf(t) {                                  // tàu thật của đội t = tàu của các thành viên gộp lại
  const bt = G.st.bt, out = [];
  bt.teams[t].forEach((cid) => {
    const s = data().ships[cid] || {};
    Object.keys(s).forEach((k) => out.push({ k: +k, len: FLEET[k], cells: s[k], o: cid }));
  });
  return out;
}
const takenSet = (t, skipCid, skipK) => {              // các ô đội t đã có tàu, trừ tàu (skipCid, skipK); skipK bỏ trống = trừ mọi tàu của skipCid
  const s = new Set();
  fleetOf(t).forEach((sh) => { if (!(sh.o === skipCid && (skipK == null || sh.k === skipK))) sh.cells.forEach((i) => s.add(i)); });
  return s;
};
function sendFleetTo(cid, t, snd) { if (cid !== G.cid && !isBot(cid)) sendTo(cid, { t: 'btfleet', round: G.st.round, ships: fleetOf(t), snd: !!snd }); }
function sendFleet(t, snd) { G.st.bt.teams[t].forEach((cid) => sendFleetTo(cid, t, snd)); }
function afterPlace(t) {                               // tàu của đội t vừa đổi: báo cho đồng đội rồi vẽ lại
  sendFleet(t, true);
  const me = teamOf(G.st.bt, G.cid);
  if (me === t) Snd.sfx('piece');
  renderRoom();
}

/* ---------- chủ phòng: phòng chờ ---------- */
function hostTeam(cid, t) {
  const st = G.st;
  if (st.phase === 'playing' || modeOf(st) !== 'team' || (t !== 0 && t !== 1)) return;
  const cur = lobbyTeams(st.players, st.btTeam);       // chốt cách chia hiện tại rồi mới đổi, để không ai bị xáo trộn
  if (cur[cid] === undefined || cur[cid] === t) return;
  const next = Object.assign({}, cur);
  const full = st.players.filter((p) => p.online && cur[p.cid] === t);
  if (full.length >= 2) {
    const bot = full.find((p) => p.bot);
    if (!bot) { toastTo(cid, 'Đội này đã đủ 2 người'); return; }
    next[bot.cid] = cur[cid];                          // máy đổi chỗ sang đội cũ của mình
  }
  next[cid] = t;
  st.btTeam = next;
  broadcast();
}
function hostSetMode(m) {
  const st = G.st;
  if (G.role !== 'host' || st.phase === 'playing' || modeOf(st) === m) return;
  st.btMode = m;
  const cap = m === 'team' ? 4 : 2;
  for (let n = 0; n < 4 && st.players.length < cap; n++) hostAddBot();                        // Đội: máy lấp ghế trống (người vào sau sẽ được nhường chỗ)
  for (let n = 0; n < 4 && st.players.length > cap && st.players.some((p) => p.bot); n++) hostRemoveBot();   // Solo: bớt máy
  broadcast();
}

/* ---------- chủ phòng: bắt đầu ván, xếp tàu ---------- */
function autoPlace(cid) {
  const bt = G.st.bt, t = teamOf(bt, cid);
  delete data().ships[cid];
  const res = randomPlace(slotsFor(bt.mode, bt.teams[t].indexOf(cid)), takenSet(t, cid));
  if (!res) return false;
  data().ships[cid] = res;
  return true;
}
function hostStart() {
  const st = G.st, mode = modeOf(st), need = mode === 'team' ? 4 : 2;
  const on = st.players.filter((p) => p.online);
  if (on.length !== need) { toast(mode === 'team' ? 'Đội 2v2 cần đúng 4 người đang online' : 'Solo cần đúng 2 người đang online'); return; }
  let teams;
  if (mode === 'solo') teams = on.map((p) => [p.cid]);
  else {
    const tm = lobbyTeams(st.players, st.btTeam);
    teams = [0, 1].map((t) => on.filter((p) => tm[p.cid] === t).map((p) => p.cid));
    if (teams.some((t) => t.length !== 2)) { toast('Mỗi đội cần đúng 2 người'); return; }
    st.btTeam = tm;
  }
  clearTimeout(G.btTimer);
  st.btFirst = st.btFirst === 0 || st.btFirst === 1 ? 1 - st.btFirst : Math.floor(Math.random() * 2);   // ván sau đổi đội bắn trước
  G.btData = { ships: {} };
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  const bt = st.bt = {
    mode, teams, phase: 'place', ready: {}, shots: [Array(CELLS).fill(0), Array(CELLS).fill(0)], sunk: [[], []],
    turn: { team: st.btFirst, m: 0 }, last: null, seq: 0, over: false, winTeam: null, final: null,
  };
  teams.flat().filter((c) => isBot(c)).forEach((c) => { autoPlace(c); bt.ready[c] = true; });   // máy tự xếp tàu và sẵn sàng ngay
  broadcast();
  sendFleet(0); sendFleet(1);
}
function allPlaced(cid) {
  const bt = G.st.bt, t = teamOf(bt, cid), s = data().ships[cid] || {};
  return slotsFor(bt.mode, bt.teams[t].indexOf(cid)).every((k) => s[k]);
}
function hostPut(cid, k, r, c, d) {
  const st = G.st, bt = st.bt;
  if (st.phase !== 'playing' || !bt || bt.phase !== 'place' || bt.ready[cid]) return;
  const t = teamOf(bt, cid);
  if (t < 0 || !slotsFor(bt.mode, bt.teams[t].indexOf(cid)).includes(k) || !Number.isInteger(r) || !Number.isInteger(c)) return;
  const cells = shipCells(r, c, d, FLEET[k]);
  if (!cells) { toastTo(cid, 'Tàu không nằm gọn trong lưới'); return; }
  if (overlaps(cells, takenSet(t, cid, k))) { toastTo(cid, 'Chỗ này đã có tàu khác'); return; }
  (data().ships[cid] || (data().ships[cid] = {}))[k] = cells;
  afterPlace(t);
}
function hostRandom(cid) {
  const bt = G.st.bt;
  if (G.st.phase !== 'playing' || !bt || bt.phase !== 'place' || bt.ready[cid]) return;
  if (!autoPlace(cid)) { toastTo(cid, 'Không xếp được, hãy bấm Làm lại'); return; }
  afterPlace(teamOf(bt, cid));
}
function hostClear(cid) {
  const bt = G.st.bt;
  if (G.st.phase !== 'playing' || !bt || bt.phase !== 'place' || bt.ready[cid]) return;
  delete data().ships[cid];
  afterPlace(teamOf(bt, cid));
}
function checkReady() {                                // mọi người đã sẵn sàng thì vào trận
  const bt = G.st.bt;
  if (bt.teams.flat().every((c) => bt.ready[c])) bt.phase = 'fight';
  broadcast();
}
function hostReady(cid) {
  const bt = G.st.bt;
  if (G.st.phase !== 'playing' || !bt || bt.phase !== 'place' || bt.ready[cid] || teamOf(bt, cid) < 0) return;
  if (!allPlaced(cid)) { toastTo(cid, 'Hãy xếp đủ tàu trước'); return; }
  bt.ready[cid] = true;
  checkReady();
}

/* ---------- chủ phòng: bắn ---------- */
function hostShoot(cid, i) {
  const st = G.st, bt = st.bt;
  if (st.phase !== 'playing' || !bt || bt.phase !== 'fight' || bt.over || !Number.isInteger(i) || i < 0 || i >= CELLS) return;
  if (shooterOf(bt) !== cid) { toastTo(cid, 'Chưa tới lượt bạn'); return; }
  if (bt.shots[1 - bt.turn.team][i]) { toastTo(cid, 'Ô này bắn rồi'); return; }
  fire(bt, [fleetOf(0), fleetOf(1)], cid, i);
  broadcast();
  if (bt.over) end();
}
function finish() {
  const st = G.st, bt = st.bt;
  if (!bt || !bt.over || st.phase !== 'playing') return;
  bt.teams[bt.winTeam].forEach((cid) => { const p = playerOf(cid); if (p) p.wins++; });
  bt.final = [0, 1].map((t) => fleetOf(t).map((s) => s.cells));   // hết ván thì lộ hạm đội hai bên
  st.phase = 'ended';
  broadcast();
}
/* "Đi hộ" / "Xếp hộ": chủ phòng làm thay người đang mất kết nối */
function hostSkip() {
  const st = G.st, bt = st.bt;
  if (G.role !== 'host' || !bt || bt.over || st.phase !== 'playing') return;
  const gone = (c) => { const p = playerOf(c); return p && !p.online && !p.bot; };
  if (bt.phase === 'place') {
    bt.teams.flat().filter((c) => gone(c) && !bt.ready[c]).forEach((c) => { if (autoPlace(c)) bt.ready[c] = true; });
    sendFleet(0); sendFleet(1);
    checkReady();
  } else {
    const c = shooterOf(bt);
    if (gone(c)) botShoot(c, 'easy');
  }
}

/* ---------- tin từ người chơi tới chủ phòng ---------- */
function onHostMsg(cid, m) {
  switch (m.t) {
    case 'btteam': hostTeam(cid, Number(m.team)); return true;
    case 'btput': hostPut(cid, Number(m.k), Number(m.r), Number(m.c), m.d ? 1 : 0); return true;
    case 'btrand': hostRandom(cid); return true;
    case 'btclear': hostClear(cid); return true;
    case 'btready': hostReady(cid); return true;
    case 'btshot': hostShoot(cid, Number(m.i)); return true;
    default: return false;
  }
}
function act(m) {                                      // chủ phòng tự xử lý, người chơi gửi lên chủ phòng
  if (G.role === 'host') onHostMsg(G.cid, m);
  else if (G.hostConn && G.hostConn.open) G.hostConn.send(m);
  else toast('Đang mất kết nối, thử lại sau giây lát');
}

/* ---------- máy ---------- */
const botTurn = (st) => {
  const bt = st.bt;
  if (st.phase !== 'playing' || !bt || bt.phase !== 'fight' || bt.over) return null;
  const c = shooterOf(bt);
  return st.players.some((p) => p.cid === c && p.bot) ? c : null;
};
function botShoot(cid, level) {
  const bt = G.st.bt, en = 1 - bt.turn.team;
  hostShoot(cid, chooseShot(bt.shots[en], bt.sunk[en], level));
}

/* ---------- giao diện: tàu của đội mình ---------- */
const myFleet = () => {
  const bt = G.st.bt, me = bt ? teamOf(bt, G.cid) : -1;
  if (me < 0) return [];
  if (G.role === 'host') return fleetOf(me);
  return G.btFleetRound === G.st.round ? (G.btFleet || []) : [];
};
const mySlots = (bt) => { const me = teamOf(bt, G.cid); return me < 0 ? [] : slotsFor(bt.mode, bt.teams[me].indexOf(G.cid)); };
const isPlaced = (fleet, k) => fleet.some((s) => s.k === k && s.o === G.cid);
const myShooting = (st) => { const bt = st.bt; return !!bt && st.phase === 'playing' && bt.phase === 'fight' && !bt.over && shooterOf(bt) === G.cid; };
const cellsHtml = () => Array.from({ length: CELLS }, (_, i) => `<button class="btc" data-i="${i}" aria-label="Hàng ${Math.floor(i / N) + 1}, cột ${(i % N) + 1}"></button>`).join('');

function teamNames(bt, t, active) {
  return bt.teams[t].map((cid) => {
    const p = playerOf(cid) || { name: '?' };
    const nm = (p.bot ? '🤖 ' : '') + esc(p.name) + (cid === G.cid ? ' (bạn)' : '');
    return active && bt.teams[t].length > 1 && shooterOf(bt) === cid ? `<u>${nm}</u>` : nm;
  }).join(' &amp; ');
}
function strip(bt, t) {
  const turn = G.st.phase === 'playing' && bt.phase === 'fight' && !bt.over && bt.turn.team === t;
  const off = bt.teams[t].some((cid) => { const p = playerOf(cid); return p && !p.online; });
  return `<div class="oqs btstrip${turn ? ' turn' : ''}${off ? ' off' : ''}"><b>${bt.mode === 'team' ? 'Đội ' + (t + 1) + ' · ' : ''}${teamNames(bt, t, turn)}</b><span class="sc">🚢 ${FLEET.length - bt.sunk[t].length}</span></div>`;
}
function lastNote(bt) {
  const l = bt.last;
  if (!l) return bt.phase === 'fight' ? 'Bắt đầu bắn!' : '';
  const who = l.by === G.cid ? 'Bạn' : pname(l.by);
  return `${who} ${l.sunk ? 'bắn chìm tàu ' + l.sunk + ' ô!' : l.hit ? 'bắn trúng!' : 'bắn trượt.'}`;
}

function render() {
  const st = G.st, bt = st.bt, box = $('#rBT');
  if (!bt) { box.innerHTML = ''; G.btBuilt = null; return; }
  if (G.btBuilt !== st.round || !$('#btMy')) {
    box.innerHTML = `<div id="btTop"></div><div class="btw" id="btEnW"><div class="btg" id="btEn">${cellsHtml()}</div></div><div class="btmsg" id="btMsg"></div>
      <div class="btmine" id="btMine"><div class="btinfo" id="btBot"></div><div class="btw" id="btMyW"><div class="btg" id="btMy">${cellsHtml()}</div></div></div><div id="btTray"></div>`;
    G.btBuilt = st.round;
  }
  const me = teamOf(bt, G.cid), spec = me < 0, mt = spec ? 0 : me, en = 1 - mt;
  const place = bt.phase === 'place', ready = !!bt.ready[G.cid], fleet = myFleet(), mine = mySlots(bt);

  /* đang xếp tàu: tự chọn tàu kế tiếp sau khi đặt xong một chiếc */
  if (place && !ready && !spec) {
    if (G.btAdv != null && isPlaced(fleet, G.btAdv)) { G.btK = mine.find((k) => !isPlaced(fleet, k)) ?? null; G.btAdv = null; }
    if (G.btK == null && !mine.some((k) => isPlaced(fleet, k))) G.btK = mine[0];
    const sel = fleet.find((s) => s.k === G.btK && s.o === G.cid);
    if (sel) G.btDir = dirOf(sel.cells);
  }
  const picking = place && !ready && !spec;

  $('#btEnW').hidden = place;
  $('#btMine').className = 'btmine' + (place ? ' big' : '');
  $('#btMyW').className = 'btw';
  $('#btEn').classList.toggle('can', myShooting(st));

  /* ô của hai lưới */
  const myCells = $('#btMy').children, enCells = $('#btEn').children;
  const mySunk = new Set(bt.sunk[mt].flat()), enSunk = new Set(bt.sunk[en].flat());
  const shipAt = new Map();
  fleet.forEach((s) => s.cells.forEach((i) => shipAt.set(i, s)));
  const shown = bt.final ? new Set(bt.final[en].flat()) : null;
  const aim = myShooting(st) ? G.btSel : null;
  for (let i = 0; i < CELLS; i++) {
    const s = shipAt.get(i), mh = bt.shots[mt][i], eh = bt.shots[en][i];
    let c = 'btc';
    if (s) c += ' sh' + (bt.mode === 'team' && s.o !== G.cid ? ' mate' : '') + (picking && s.k === G.btK && s.o === G.cid ? ' psel' : '');
    if (mySunk.has(i)) c += ' sk';
    c += mh === 2 ? ' hit' : mh === 1 ? ' miss' : '';
    if (bt.last && bt.last.en === mt && bt.last.i === i) c += ' last';
    myCells[i].className = c;
    c = 'btc';
    if (enSunk.has(i)) c += ' sk';
    else if (shown && shown.has(i) && eh !== 2) c += ' rv';
    c += eh === 2 ? ' hit' : eh === 1 ? ' miss' : '';
    if (aim === i) c += ' sel';
    if (bt.last && bt.last.en === en && bt.last.i === i) c += ' last';
    enCells[i].className = c;
  }

  /* chữ quanh bàn */
  if (place) {
    const team = bt.mode === 'team';
    const ks = mine.map((k) => FLEET[k]);
    $('#btTop').innerHTML = `<p class="hint center" style="margin:6px 0 0">${spec ? 'Đang chờ hai bên xếp tàu…' : ready ? 'Hạm đội của bạn đã sẵn sàng.' : team ? `Bạn xếp tàu ${ks.join(' và ')} ô, đồng đội xếp hai tàu còn lại trên cùng lưới (tàu vàng là của đồng đội).` : 'Xếp hạm đội của bạn: chạm một tàu bên dưới, rồi chạm ô trên lưới để đặt.'}</p>`;
    $('#btMsg').textContent = '';
    const waits = bt.teams.flat().map((c) => `${esc(pname(c))} ${bt.ready[c] ? '✓' : '…'}`).join(' · ');
    $('#btBot').innerHTML = `<p class="hint center" style="margin:4px 0">Sẵn sàng: ${waits}</p>`;
    $('#btTray').innerHTML = picking ? `<div class="bttray">${mine.map((k) => `<button class="btship${G.btK === k ? ' on' : ''}${isPlaced(fleet, k) ? ' done' : ''}" data-act="btsel" data-k="${k}" aria-label="Tàu ${FLEET[k]} ô"><span class="sq">${'<i></i>'.repeat(FLEET[k])}</span><small>${FLEET[k]} ô</small></button>`).join('')}</div>` : '';
  } else {
    $('#btTop').innerHTML = strip(bt, en);
    $('#btMsg').textContent = bt.over ? (bt.winTeam === mt ? 'Bạn đã đánh chìm cả hạm đội địch!' : 'Hạm đội của bạn đã chìm hết…') : lastNote(bt);
    $('#btBot').innerHTML = strip(bt, mt) + `<p class="hint" style="margin:6px 2px 0">Hạm đội của bạn. Chấm đỏ là bị trúng, chấm trắng là bắn trượt.${bt.mode === 'team' ? ' Tàu vàng là của đồng đội.' : ''}</p>`;
    $('#btTray').innerHTML = '';
  }
}

function renderBar(bar) {
  const st = G.st, bt = st.bt;
  if (!bt || bt.over) { bar.innerHTML = ''; return; }
  const me = teamOf(bt, G.cid), gone = (c) => { const p = playerOf(c); return p && !p.online && !p.bot; };
  if (bt.phase === 'place') {
    const waiting = bt.teams.flat().filter((c) => !bt.ready[c]);
    if (me >= 0 && !bt.ready[G.cid]) {
      const fleet = myFleet(), all = mySlots(bt).every((k) => isPlaced(fleet, k));
      bar.innerHTML = `<div class="btctl"><button class="ghostbtn" data-act="btrot">⟳ Xoay: ${G.btDir ? 'dọc' : 'ngang'}</button><button class="ghostbtn" data-act="btrand">🎲 Ngẫu nhiên</button><button class="ghostbtn" data-act="btclear">Làm lại</button></div>
        <button class="btn big" data-act="btready" ${all ? '' : 'disabled'}>SẴN SÀNG</button>`;
    } else {
      bar.innerHTML = `<p class="hint center" style="margin:6px">Chờ ${esc(waiting.map((c) => pname(c)).join(', '))} xếp tàu…</p>`
        + (G.role === 'host' && waiting.some(gone) ? '<button class="btn big" data-act="btskip">XẾP HỘ (mất kết nối)</button>' : '');
    }
    return;
  }
  const cid = shooterOf(bt);
  if (cid === G.cid) bar.innerHTML = `<p class="hint center" style="margin:6px">${G.btSel == null ? 'Tới lượt bạn! Chạm một ô bên địch để ngắm' : 'Chạm lại ô đó để bắn'}</p>`;
  else {
    const mate = me >= 0 && bt.mode === 'team' && bt.teams[me].includes(cid);
    bar.innerHTML = `<p class="hint center" style="margin:6px">${mate ? 'Đồng đội ' : 'Chờ '}${esc(pname(cid))} bắn…</p>`
      + (G.role === 'host' && gone(cid) ? '<button class="btn big" data-act="btskip">ĐI HỘ (mất kết nối)</button>' : '');
  }
}

function renderLobby(st, host) {
  const mode = modeOf(st), team = mode === 'team', online = st.players.filter((p) => p.online);
  const need = team ? 4 : 2, tm = lobbyTeams(st.players, st.btTeam);
  const box = (t) => {
    const ms = online.filter((p) => tm[p.cid] === t);
    return `<div class="btteam"><h4>ĐỘI ${t + 1}</h4>${ms.map((p) => `<div class="btm">${p.bot ? '🤖 ' : p.host ? '🎙 ' : ''}${esc(p.name)}${p.cid === G.cid ? ' (bạn)' : ''}</div>`).join('') || '<div class="btm mute">trống</div>'}
      ${tm[G.cid] !== t ? `<button class="ghostbtn" data-act="btteam" data-v="${t}">VÀO ĐỘI ${t + 1}</button>` : ''}</div>`;
  };
  $('#rLobby').innerHTML = `
    <details class="card how"><summary>Luật Bắn tàu (chạm để xem)</summary><ol>
      <li>Mỗi bên có <b>4 tàu</b> dài 4, 3, 3 và 2 ô, tự xếp ngang hoặc dọc trên lưới ${N}×${N} và giấu kín với đối thủ. Tàu được nằm sát nhau, không được chồng lên nhau.</li>
      <li>Lần lượt chọn một ô trên lưới địch để bắn. <b>Bắn trúng thì được bắn tiếp</b>, trượt thì đổi lượt. Một tàu bị trúng hết các ô là chìm.</li>
      <li><b>Đội 2v2:</b> mỗi đội dùng chung một hạm đội (người đứng đầu đội xếp tàu 4 và tàu 2, người kia xếp hai tàu 3). Đến lượt đội, từng người bắn một loạt: trúng thì bắn tiếp, trượt thì tới đồng đội, rồi sang đội kia.</li>
      <li>Đánh chìm cả 4 tàu địch trước thì thắng.</li>
    </ol></details>
    <div class="card"><h3>Chế độ</h3>
      ${host ? `<div class="segs"><button class="seg${team ? '' : ' on'}" data-act="btmode" data-v="solo">Solo 1v1</button><button class="seg${team ? ' on' : ''}" data-act="btmode" data-v="team">Đội 2v2</button></div>`
        : `<p class="hint" style="margin:0">Chủ phòng chọn: <b>${team ? 'Đội 2 đấu 2' : 'Solo 1 đấu 1'}</b></p>`}
      ${team ? `<div class="btteams">${box(0)}${box(1)}</div>` : ''}
    </div>
    ${host ? `${botCardHtml(st)}
      <button class="btn big" data-act="start" ${online.length !== need ? 'disabled' : ''}>BẮT ĐẦU VÁN</button>
      <p class="hint center">${online.length !== need ? (team ? 'Đội 2v2 cần đúng 4 người (người hoặc máy). Bấm + để thêm máy.' : 'Solo cần đúng 2 người (hoặc 1 người + 1 máy).') : 'Đủ người rồi, bắt đầu thôi!'}</p>`
    : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
}
function renderOver(el, host) {
  const st = G.st, bt = st.bt;
  if (!bt || bt.winTeam == null) { el.hidden = true; return; }
  const w = bt.winTeam, mineWon = teamOf(bt, G.cid) === w, team = bt.mode === 'team';
  const names = bt.teams[w].map((c) => esc(pname(c))).join(' &amp; ');
  const total = [...st.players].sort((a, b) => b.wins - a.wins).map((p) => `<div class="srow"><span>${esc(p.name)}</span><b>🏆 ${p.wins}</b></div>`).join('');
  el.innerHTML = `<div class="modal">
    <div class="big">${mineWon ? '🏆' : '💥'}</div><h2>${team ? 'ĐỘI ' + (w + 1) + ' THẮNG!' : names + ' THẮNG!'}</h2>
    <p class="hint">${team ? names + ' · ' : ''}Đã đánh chìm cả hạm đội địch</p><div class="scores">${total}</div>
    ${host ? '<button class="btn big" data-act="again">VÁN MỚI</button><button class="ghostbtn" data-act="tolobby">Về phòng chờ</button>' : '<p class="hint">Chờ chủ phòng mở ván mới…</p>'}
    <button class="ghostbtn" data-act="closeover">Xem lại bàn</button>
  </div>`;
}

/* ---------- âm thanh, rung, pháo giấy ---------- */
function onState(st) {
  const bt = st.bt, prev = G.btPrev;
  const cur = bt ? { round: st.round, seq: bt.seq, phase: bt.phase, over: bt.over } : null;
  G.btPrev = cur;
  if (!cur) return;
  const fresh = !prev || prev.round !== cur.round;
  if (fresh) { Snd.sfx('setup'); G.btSel = null; G.btK = null; G.btAdv = null; G.btDir = 0; }
  else if (cur.seq !== prev.seq && bt.last) {
    Snd.sfx(bt.last.hit ? 'boom' : 'splash');
    if (bt.last.sunk) toast(teamOf(bt, G.cid) === bt.last.en ? `Tàu ${bt.last.sunk} ô của bạn đã chìm!` : `Chìm tàu ${bt.last.sunk} ô của địch!`);
  }
  if (!fresh && prev.phase === 'place' && cur.phase === 'fight') Snd.sfx('start');
  if (myShooting(st) && (fresh || cur.seq !== prev.seq || prev.phase !== cur.phase)) { setTimeout(() => Snd.sfx('turn'), 350); vibrate(40); }
  if (prev && !prev.over && cur.over) {
    if (teamOf(bt, G.cid) === bt.winTeam) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx('other');
  }
  if (!myShooting(st)) G.btSel = null;
}

/* ---------- chạm lên lưới ---------- */
const refresh = () => { render(); renderActionBar(); };
function tapEnemy(i) {
  const st = G.st, bt = st.bt;
  if (!myShooting(st) || bt.shots[1 - teamOf(bt, G.cid)][i]) return;
  if (G.btSel !== i) { G.btSel = i; Snd.sfx('lift'); }
  else { G.btSel = null; act({ t: 'btshot', i }); }
  refresh();
}
function tapMine(i) {
  const bt = G.st.bt;
  if (!bt || bt.phase !== 'place' || bt.ready[G.cid] || teamOf(bt, G.cid) < 0) return;
  const fleet = myFleet(), at = fleet.find((s) => s.cells.includes(i));
  if (at && at.o !== G.cid) { toast('Đó là tàu của đồng đội bạn'); return; }
  if (at && at.k !== G.btK) { G.btK = at.k; Snd.sfx('lift'); refresh(); return; }                  // chạm tàu của mình: chọn tàu đó để dời / xoay
  if (G.btK == null) { toast('Chọn một tàu bên dưới trước nhé'); return; }
  const k = G.btK, [r, c] = clampStart(Math.floor(i / N), i % N, G.btDir, FLEET[k]);
  if (!isPlaced(fleet, k)) G.btAdv = k;
  act({ t: 'btput', k, r, c, d: G.btDir });
}

registerGame({
  id: 'bantau', title: 'BẮN TÀU', name: 'Bắn tàu', icon: '🚢', cardTitle: 'Bắn tàu', blurb: 'Solo hoặc 2 đấu 2 · đánh chìm hạm đội địch',
  createHint: 'Bạn làm chủ phòng: điện thoại của bạn giữ luật và giấu hạm đội cho mọi người. Chọn Solo (2 người) hoặc Đội 2v2 (4 người) trong phòng chờ.',
  maxPlayers: 4, joinMidGame: false, kickMidGame: false, panel: '#rBT', soloBots: 1,
  bots: true, botTurn, botAct: (cid) => botShoot(cid, G.st.botLevel || 'normal'),
  hostStart, onState, renderLobby, renderGame: render, renderOver, renderBar,
  onResume() { const bt = G.st.bt; if (bt && bt.over && G.st.phase === 'playing') finish(); },
  resetLocal() { clearTimeout(G.btTimer); G.btSel = null; G.btK = null; G.btAdv = null; G.btDir = 0; G.btPrev = null; G.btBuilt = null; G.btFleet = null; G.btFleetRound = null; G.btData = null; },
  hostMessage: onHostMsg,
  guestMessage(m) {
    if (m.t !== 'btfleet') return false;
    G.btFleet = m.ships; G.btFleetRound = m.round;
    if (m.snd) Snd.sfx('piece');
    refresh();
    return true;
  },
  onPlayerJoined(cid) {                                // người vào (hoặc vào lại): gửi lại tàu của đội họ
    const bt = G.st.bt, t = bt ? teamOf(bt, cid) : -1;
    if (t >= 0) sendFleetTo(cid, t);
  },
  onTap(e) {
    if (G.st.game !== 'bantau') return false;
    const el = e.target.closest('#btEn .btc, #btMy .btc');
    if (!el) return false;
    if (el.closest('#btEn')) tapEnemy(+el.dataset.i); else tapMine(+el.dataset.i);
    return true;
  },
  actions: {
    btmode(b) { hostSetMode(b.dataset.v === 'team' ? 'team' : 'solo'); },
    btteam(b) { act({ t: 'btteam', team: Number(b.dataset.v) }); },
    btsel(b) { G.btK = Number(b.dataset.k); refresh(); },
    btrot() {
      const fleet = myFleet(), sel = fleet.find((s) => s.k === G.btK && s.o === G.cid);
      if (sel) {                                       // tàu đã đặt: xoay quanh đầu tàu
        const nd = 1 - dirOf(sel.cells), [r, c] = clampStart(Math.floor(sel.cells[0] / N), sel.cells[0] % N, nd, sel.len);
        act({ t: 'btput', k: sel.k, r, c, d: nd });
      } else { G.btDir = 1 - G.btDir; refresh(); }
    },
    btrand() { G.btK = null; act({ t: 'btrand' }); },
    btclear() { G.btAdv = null; G.btK = null; act({ t: 'btclear' }); },
    btready() { act({ t: 'btready' }); },
    btskip() { hostSkip(); },
    botadd() {
      const cap = modeOf(G.st) === 'team' ? 4 : 2;
      if (G.st.players.length >= cap) { toast(cap === 2 ? 'Solo chỉ cần 2 người' : 'Đủ 4 người rồi'); return; }
      hostAddBot();
    },
    botdel() { hostRemoveBot(); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
  },
});
