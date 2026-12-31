/* Đại chiến truyền thuyết (MOBA mini) — bản thử: 1 người đấu 1 máy.
   Luật trận đấu ở sim.js, máy ở bot.js, phần vẽ ở draw.js, số liệu ở data.js.
   File này lo phòng chờ (chọn tướng), điều khiển cảm ứng, vòng lặp trận đấu và bảng kết quả. */
import { Snd } from '../../core/audio.js';
import { hostAddBot, hostSetBotLevel } from '../../core/bots.js';
import { broadcast } from '../../core/host.js';
import { G } from '../../core/state.js';
import { confetti, toast, vibrate } from '../../core/ui.js';
import { $, LS } from '../../core/util.js';
import { registerGame } from '../registry.js';
import { botThink, createBot } from './bot.js';
import { HEROES, RECALL_TIME, ULT_LEVEL } from './data.js';
import { addFx, draw, drawHeroBody, follow, makeView } from './draw.js';
import { canCast, createMatch, step } from './sim.js';

const STEP = 1 / 30;                                  // nhịp mô phỏng cố định
const CAST_SFX = { giong: ['chop', 'chop', 'chat'], thuy: ['splash', 'splash', 'splash'], thach: ['cardflick', 'join', 'kinh'] };
let S = null;                                         // trận đang chơi (chỉ nằm trên máy này)

const heroPick = () => { const k = LS.get('dc_hero', 'giong'); return HEROES[k] ? k : 'giong'; };
const clock = (t) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');

/* ---------- bắt đầu / kết thúc ---------- */
function hostStart() {
  const st = G.st;
  if (st.players.some((p) => !p.bot && p.cid !== G.cid)) { toast('Bản thử này mới chỉ đấu với máy.'); return; }
  if (!st.players.some((p) => p.bot)) hostAddBot();
  const mine = heroPick(), others = Object.keys(HEROES).filter((k) => k !== mine);
  const heroes = [mine, others[Math.floor(Math.random() * others.length)]], easy = st.botLevel === 'easy';
  stop();
  st.round++; st.phase = 'playing'; st.winner = null; G.dismissed = 0;
  st.dc = { heroes, result: null };
  const seed = Date.now() >>> 0;
  S = {
    round: st.round, match: createMatch({ heroes, seed, dmgMul: [1, easy ? 0.8 : 1] }), bot: createBot(easy ? 'easy' : 'normal', seed ^ 0x5a5a),
    fx: [], joy: { x: 0, y: 0 }, keys: new Set(), atkHeld: false, atkT: 0, castQ: null, recallQ: false, aim: null,
    paused: false, last: 0, acc: 0, raf: 0, hitSnd: 0, placed: false, el: null,
  };
  Snd.sfx('setup');
  broadcast();
}
function finish() {
  const st = G.st, s = S;
  if (!s || st.phase !== 'playing' || st.round !== s.round) return;
  const m = s.match, me = m.heroes[0], win = m.winner === 0;
  const p = st.players.find((x) => (win ? x.cid === G.cid : x.bot));
  if (p) p.wins++;
  st.dc.result = { win, time: clock(m.t), kills: me.kills, deaths: me.deaths, lv: me.lv };
  st.phase = 'ended';
  if (win) { Snd.sfx('win'); vibrate([80, 60, 80]); confetti(); } else Snd.sfx('other');
  broadcast();
}
function stop() {
  if (!S) return;
  cancelAnimationFrame(S.raf); clearTimeout(S.endTimer); clearTimeout(S.msgTimer);
  if (S.unbind) S.unbind();
  if (S.el) S.el.remove();
  document.documentElement.classList.remove('dc-lock');
  S = null;
}

/* ---------- sân đấu ---------- */
function stageHtml(hero) {
  return `<div class="dc-stage"><div class="dc-field">
    <canvas aria-label="Sân đấu"></canvas>
    <div class="dc-top"><div class="dc-score"><b class="me" data-u="k0">0</b><span data-u="time">00:00</span><b class="foe" data-u="k1">0</b></div></div>
    <button class="dc-pause" data-act="dcpause" aria-label="Tạm dừng">Ⅱ</button>
    <div class="dc-msg" data-u="msg" role="status"></div>
    <div class="dc-dead" data-u="dead" hidden></div>
    <div class="dc-zone" data-u="zone"></div>
    <div class="dc-joy" data-u="joy"><i></i></div>
    <button class="dc-btn dc-atk" data-u="atk" aria-label="Đánh thường">⚔️</button>
    ${HEROES[hero].skills.map((k, i) => `<button class="dc-btn dc-s${i}" data-u="s${i}" aria-label="${k.name}"><i>${k.icon}</i><span class="cd"></span></button>`).join('')}
    <button class="dc-btn dc-recall" data-u="recall" aria-label="Biến về">🏠</button>
    <div class="dc-menu" data-u="menu" hidden><div class="modal"><h2>Tạm dừng</h2>
      <button class="btn big" data-act="dcresume">TIẾP TỤC</button>
      <button class="ghostbtn" data-act="settings">Cài đặt âm thanh</button>
      <button class="ghostbtn" data-act="tolobby">Bỏ trận, về chọn tướng</button>
      <button class="ghostbtn" data-act="leave">Thoát</button>
    </div></div>
  </div></div>`;
}
function mount(box) {
  const s = S;
  box.innerHTML = stageHtml(s.match.heroes[0].key);
  s.el = box.firstElementChild;
  s.field = s.el.firstElementChild;
  s.cv = s.field.querySelector('canvas');
  s.ctx = s.cv.getContext('2d');
  s.ui = Object.fromEntries([...s.el.querySelectorAll('[data-u]')].map((e) => [e.dataset.u, e]));
  document.documentElement.classList.add('dc-lock');
  bind(s);
  s.raf = requestAnimationFrame(frame);
}
function pause(on) {
  const s = S;
  if (!s || !s.el) return;
  s.paused = on && !s.match.over;
  s.ui.menu.hidden = !s.paused;
  s.keys.clear(); s.atkHeld = false; s.atkT = 0; s.aim = null;
}

/* ---------- điều khiển: cần ảo bên trái, nút đánh và chiêu bên phải, bàn phím trên máy tính ---------- */
function bind(s) {
  const ac = new AbortController(), u = s.ui;
  const on = (el, ev, fn) => el.addEventListener(ev, fn, { signal: ac.signal, passive: false });
  s.unbind = () => ac.abort();
  const grab = (el, e) => { e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (err) {} };
  const ends = (el, fn) => ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => on(el, ev, fn));

  /* cần điều khiển: chạm chỗ nào ở nửa trái thì gốc cần nhảy tới đó */
  const knob = u.joy.firstElementChild, R = 48;
  let jid = null, ox = 0, oy = 0;
  const joyMove = (e) => {
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    s.joy.x = d < 8 ? 0 : dx / R; s.joy.y = d < 8 ? 0 : dy / R;
  };
  on(u.zone, 'pointerdown', (e) => {
    if (jid !== null) return;
    grab(u.zone, e);
    jid = e.pointerId; ox = e.clientX; oy = e.clientY;
    const r = s.field.getBoundingClientRect();
    u.joy.style.left = (ox - r.left) + 'px'; u.joy.style.top = (oy - r.top) + 'px';
    u.joy.classList.add('on');
    joyMove(e);
  });
  on(u.zone, 'pointermove', (e) => { if (e.pointerId === jid) joyMove(e); });
  ends(u.zone, (e) => {
    if (e.pointerId !== jid) return;
    jid = null; s.joy.x = s.joy.y = 0;
    u.joy.classList.remove('on'); u.joy.style.left = u.joy.style.top = knob.style.transform = '';
  });

  on(u.atk, 'pointerdown', (e) => { grab(u.atk, e); s.atkHeld = true; s.atkT = 0.3; u.atk.classList.add('press'); });
  ends(u.atk, () => { s.atkHeld = false; u.atk.classList.remove('press'); });

  /* chiêu: chạm = tự nhắm; giữ rồi kéo = chọn hướng, thả ra thì đánh */
  [0, 1, 2].forEach((i) => {
    const b = u['s' + i];
    let pid = null, sx = 0, sy = 0;
    on(b, 'pointerdown', (e) => {
      grab(b, e);
      if (pid !== null || s.paused) return;
      if (!canCast(s.match.heroes[0], i)) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; }
      pid = e.pointerId; sx = e.clientX; sy = e.clientY;
      s.aim = { slot: i, manual: false, dx: 0, dy: 0, dist: 1 };
    });
    on(b, 'pointermove', (e) => {
      if (e.pointerId !== pid || !s.aim || s.aim.slot !== i) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, d = Math.hypot(dx, dy);
      if (d > 14) Object.assign(s.aim, { manual: true, dx, dy, dist: Math.min(1, (d - 14) / 70) });
      else s.aim.manual = false;
    });
    on(b, 'pointerup', (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      if (s.aim && s.aim.slot === i) { s.castQ = s.aim; s.aim = null; }
    });
    const drop = (e) => { if (e.pointerId !== pid) return; pid = null; s.aim = null; };
    on(b, 'pointercancel', drop); on(b, 'lostpointercapture', drop);
  });
  on(u.recall, 'pointerdown', (e) => { grab(u.recall, e); s.recallQ = true; });
  on(s.el, 'contextmenu', (e) => e.preventDefault());

  const HOLD = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'j', ' '];
  on(window, 'keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === 'escape') { pause(!s.paused); return; }
    if (s.paused || s.match.over) return;
    if (HOLD.includes(k)) { s.keys.add(k); e.preventDefault(); }
    else if (!e.repeat && (k === 'u' || k === 'i' || k === 'o')) s.castQ = { slot: 'uio'.indexOf(k), manual: false };
    else if (!e.repeat && k === 'b') s.recallQ = true;
  });
  on(window, 'keyup', (e) => s.keys.delete(e.key.toLowerCase()));
  on(window, 'blur', () => { s.keys.clear(); s.atkHeld = false; });
  on(document, 'visibilitychange', () => { if (document.hidden) pause(true); });

  const resize = () => {
    const h = s.el.clientHeight || window.innerHeight;
    const w = Math.min(window.innerWidth, Math.max(340, Math.round(h * 0.6)));     // máy ngang / máy tính: giữ cột dọc ở giữa
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    s.field.style.width = w + 'px';
    s.cv.width = Math.round(w * dpr); s.cv.height = Math.round(h * dpr);
    s.view = makeView(w, h, dpr);
    s.placed = false;
  };
  on(window, 'resize', resize);
  resize();
}
function readInput(s) {
  const has = (...k) => (k.some((x) => s.keys.has(x)) ? 1 : 0);
  let mx = s.joy.x, my = s.joy.y;
  const kx = has('d', 'arrowright') - has('a', 'arrowleft'), ky = has('s', 'arrowdown') - has('w', 'arrowup');
  if (kx || ky) { const l = Math.hypot(kx, ky); mx = kx / l; my = ky / l; }
  const cmd = { mx, my, atk: s.atkHeld || s.atkT > 0 || !!has('j', ' '), cast: s.castQ, recall: s.recallQ };
  s.castQ = null; s.recallQ = false; s.atkT = Math.max(0, s.atkT - STEP);
  return cmd;
}

/* ---------- vòng lặp ---------- */
function say(s, text, color = '#fff') {
  const el = s.ui.msg;
  el.textContent = text; el.style.color = color; el.classList.add('show');
  clearTimeout(s.msgTimer); s.msgTimer = setTimeout(() => el.classList.remove('show'), 2200);
}
function react(s, now) {
  const m = s.match;
  for (const e of m.ev) {
    addFx(s.fx, e, now);
    if (e.k === 'dmg') {
      if (e.by === 0 && now - s.hitSnd > 0.25) { s.hitSnd = now; Snd.sfx('tock', e.on === 'hero' ? 0.6 : 0.25); }
      if (e.team === 0 && e.on === 'hero' && e.v > 100) vibrate(25);
    } else if (e.k === 'cast') { if (e.idx === 0) Snd.sfx(CAST_SFX[e.key][e.slot]); }
    else if (e.k === 'kill') {
      if (e.victim === 1) { say(s, 'Bạn đã hạ gục ' + HEROES[m.heroes[1].key].name + '!', '#ffd84a'); Snd.sfx('take'); }
      else { say(s, 'Bạn đã bị hạ gục', '#ff8a8a'); Snd.sfx('other'); vibrate([60, 50, 60]); }
    } else if (e.k === 'tower') { say(s, e.team === 1 ? 'Trụ địch đã sập! Đánh nhà chính thôi' : 'Trụ nhà đã sập! Về thủ ngay', e.team === 1 ? '#ffd84a' : '#ff8a8a'); Snd.sfx('boom'); vibrate(80); }
    else if (e.k === 'level') { if (e.idx === 0) { Snd.sfx('turn'); if (e.lv === ULT_LEVEL) say(s, 'Cấp ' + ULT_LEVEL + ': đã mở chiêu cuối!', '#ffd84a'); } }
    else if (e.k === 'sudden') say(s, 'TỔNG TIẾN CÔNG! Lính mạnh lên, trụ yếu đi', '#ffb347');
    else if (e.k === 'end') say(s, e.winner === 0 ? 'CHIẾN THẮNG!' : 'NHÀ CHÍNH ĐÃ VỠ', e.winner === 0 ? '#ffd84a' : '#ff8a8a');
  }
  m.ev.length = 0;
}
const setText = (el, v) => { if (el.textContent !== String(v)) el.textContent = v; };
function hud(s) {
  const m = s.match, me = m.heroes[0], u = s.ui;
  setText(u.k0, me.kills); setText(u.k1, m.heroes[1].kills); setText(u.time, clock(m.t));
  for (let i = 0; i < 3; i++) {
    const b = u['s' + i], cd = me.skillCd[i], locked = i === 2 && me.lv < ULT_LEVEL;
    const pct = locked ? 100 : Math.round((cd / HEROES[me.key].skills[i].cd) * 100);
    const label = locked ? 'Cấp ' + ULT_LEVEL : cd > 0 ? String(Math.ceil(cd)) : '';
    const key = pct + '|' + label + '|' + me.dead;
    if (b.dataset.k === key) continue;
    b.dataset.k = key;
    b.classList.toggle('off', locked || cd > 0 || me.dead);
    b.lastElementChild.style.setProperty('--p', pct + '%');
    b.lastElementChild.textContent = label;
  }
  u.recall.classList.toggle('on', me.recall > 0 && me.recall <= RECALL_TIME);
  u.dead.hidden = !me.dead || m.over;
  if (me.dead) {
    const n = String(Math.ceil(me.respawn));
    if (u.dead.dataset.n !== n) { u.dead.dataset.n = n; u.dead.innerHTML = `Hồi sinh sau<b>${n}</b>`; }
  }
}
function frame(ts) {
  const s = S;
  if (!s || !s.el) return;
  s.raf = requestAnimationFrame(frame);
  const now = ts / 1000, dt = s.last ? Math.min(0.1, Math.max(0, now - s.last)) : 0;
  s.last = now;
  const m = s.match;
  if (!s.paused && !m.over) {
    s.acc += dt;
    while (s.acc >= STEP && !m.over) {
      s.acc -= STEP;
      step(m, STEP, [readInput(s), botThink(m, 1, s.bot, STEP)]);
      react(s, now);
    }
  }
  follow(s.view, m.heroes[0], dt, !s.placed);
  s.placed = true;
  draw(s.ctx, s.view, m, s.fx, s.aim, now);
  hud(s);
  if (m.over && !s.endTimer) s.endTimer = setTimeout(finish, 1800);
}

/* ---------- khuôn của trò (xem games/registry.js) ---------- */
function onState(st) { if (st.phase === 'lobby') stop(); }
function renderGame(st) {
  const box = $('#rDC');
  if (!S || S.round !== st.round) return;
  if (!S.el || !box.contains(S.el)) mount(box);
}
function renderBar(bar) { bar.hidden = true; bar.innerHTML = ''; }
function portrait(cv) {
  const c = cv.getContext('2d');
  c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, 64, 64);
  drawHeroBody(c, cv.dataset.hero, 32, 35, { x: 0.45, y: 0.89 }, 1);
}
function renderLobby(st, host) {
  const pick = heroPick(), lv = st.botLevel === 'easy' ? 'easy' : 'normal', box = $('#rLobby');
  const open = box.querySelector('.dc-how')?.open;
  box.innerHTML = `
    <div class="card"><h3>Chọn tướng</h3>
      <div class="dc-heroes">${Object.entries(HEROES).map(([k, h]) =>
        `<button class="dc-hero${k === pick ? ' on' : ''}" data-act="dchero" data-v="${k}" aria-pressed="${k === pick}"><canvas width="128" height="128" data-hero="${k}"></canvas><b>${h.name}</b><small>${h.role}</small></button>`).join('')}</div>
      <ul class="dc-skills">${HEROES[pick].skills.map((k) => `<li><i>${k.icon}</i><span><b>${k.name}${k.ult ? ' · chiêu cuối' : ''}</b>${k.desc}</span></li>`).join('')}</ul>
    </div>
    <details class="card how dc-how"${open ? ' open' : ''}><summary>Cách chơi (chạm để xem)</summary><ol>
      <li>Kéo ở <b>nửa trái</b> màn hình để đi.</li>
      <li>Giữ <b>⚔️</b> để đánh. Đứng yên thì tướng cũng tự đánh kẻ trong tầm.</li>
      <li>Chạm nút chiêu để tự nhắm, hoặc <b>giữ rồi kéo</b> để chọn hướng.</li>
      <li>Phá <b>trụ</b> trước rồi đánh <b>nhà chính</b>. Đừng vào tầm trụ địch khi không có lính đỡ.</li>
      <li><b>🏠</b> đứng yên niệm để biến về suối hồi máu.</li>
      <li>Trên máy tính: WASD đi, J đánh, U I O ra chiêu, B biến về.</li>
    </ol></details>
    ${host ? `<div class="card"><div class="row"><span>Độ khó của máy</span><div class="segs">
        <button class="seg${lv === 'easy' ? ' on' : ''}" data-act="botlvl" data-v="easy">Dễ</button>
        <button class="seg${lv === 'normal' ? ' on' : ''}" data-act="botlvl" data-v="normal">Vừa</button></div></div></div>
      <button class="btn big" data-act="start">VÀO TRẬN</button>` : '<p class="hint center">Chờ chủ phòng bắt đầu…</p>'}`;
  box.querySelectorAll('canvas[data-hero]').forEach(portrait);
}
function renderOver(el) {
  const st = G.st, r = st.dc && st.dc.result;
  if (!r) { el.hidden = true; return; }
  const [a, b] = st.dc.heroes;
  el.innerHTML = `<div class="modal">
    <div class="big">${r.win ? '🏆' : '🛡️'}</div><h2>${r.win ? 'CHIẾN THẮNG!' : 'THUA RỒI'}</h2>
    <p class="hint">${HEROES[a].name} đấu ${HEROES[b].name} · ${r.time}</p>
    <div class="scores">
      <div class="srow"><span>Hạ gục</span><b>${r.kills}</b></div>
      <div class="srow"><span>Bị hạ</span><b>${r.deaths}</b></div>
      <div class="srow"><span>Cấp đạt được</span><b>${r.lv}</b></div>
    </div>
    <button class="btn big" data-act="again">CHƠI LẠI</button>
    <button class="ghostbtn" data-act="tolobby">Đổi tướng / độ khó</button>
  </div>`;
}

registerGame({
  id: 'daichien', title: 'ĐẠI CHIẾN', name: 'Đại chiến truyền thuyết', icon: '⚔️', cardTitle: 'Đại chiến truyền thuyết', blurb: 'Bản thử · 1 đấu máy · phá trụ, hạ nhà chính',
  createHint: 'Bản thử này mới chỉ đấu với máy.',
  maxPlayers: 2, joinMidGame: false, kickMidGame: false, panel: '#rDC',
  bots: true, soloBots: 1, soloOnly: true, soloHint: 'Không cần mạng. Bạn đấu 1 đấu 1 với máy, chọn tướng và độ khó trong phòng chờ.',
  hostStart, onState, renderLobby, renderGame, renderOver, renderBar,
  resetLocal: stop,
  actions: {
    dchero(b) { LS.set('dc_hero', b.dataset.v); renderLobby(G.st, G.role === 'host'); },
    botlvl(b) { hostSetBotLevel(b.dataset.v); },
    dcpause() { pause(true); },
    dcresume() { pause(false); },
  },
});
