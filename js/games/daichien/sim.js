/* Mô phỏng một trận Đại chiến: KHÔNG đụng giao diện, không đụng mạng.
   Mỗi nhịp đưa vào "lệnh" của hai tướng (step), trạng thái trận đổi theo và ghi lại các sự kiện trong m.ev (để vẽ, phát tiếng).
   Nhờ tách riêng như vậy, sau này chơi hai máy chỉ cần: chủ phòng chạy step(), người kia gửi lệnh lên.

   Một lệnh: { mx, my (cần điều khiển, -1..1), atk (đang giữ nút đánh), recall (bấm biến về),
               cast: null | { slot: 0|1|2, manual, dx, dy, dist (0..1) } } */
import { BASE, BASE_Y, FIRE, FOUNTAIN_R, HEROES, LEVEL, MAP, MINION, RECALL_TIME, SPAWN, SUDDEN, TOWER, TOWER_Y, ULT_LEVEL, WAVE_EVERY } from './data.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const norm = (x, y) => { const d = Math.hypot(x, y); return d > 1e-6 ? { x: x / d, y: y / d } : { x: 0, y: 0 }; };
export const forward = (team) => (team === 0 ? -1 : 1);          // hướng tiến quân theo trục dọc
export const alive = (u) => !!u && (u.kind === 'hero' ? !u.dead : u.hp > 0);
const mobile = (u) => u.kind === 'hero' || u.kind === 'minion';
const NOCMD = { mx: 0, my: 0, atk: false, cast: null, recall: false };

export function rngOf(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- dựng trận ---------- */
function newHero(m, team, key) {
  const d = HEROES[key];
  return {
    id: m.nextId++, kind: 'hero', team, idx: team, key, x: SPAWN[team].x, y: SPAWN[team].y, r: 17,
    hp: d.hp, max: d.hp, atk: d.atk, def: d.def, range: d.range, interval: d.interval, speed: d.speed,
    lv: 1, xp: 0, cd: 0, skillCd: [0, 0, 0], face: { x: 0, y: forward(team) }, vx: 0, vy: 0, moving: false, swing: 0,
    stun: 0, slowT: 0, slowK: 0, haste: 0, kb: null, dash: null, fire: null, heal: null, recall: 0,
    dead: false, respawn: 0, kills: 0, deaths: 0, hurtAt: -99, attackedHeroAt: -99,
  };
}
export function createMatch({ heroes, seed = 1, dmgMul = [1, 1] }) {
  const m = { t: 0, rand: rngOf(seed), nextId: 1, waveT: 2, wave: 0, heroes: [], towers: [], bases: [], minions: [], shots: [], zones: [], ev: [], over: false, winner: -1, sudden: false, dmgMul };
  for (let team = 0; team < 2; team++) {
    m.heroes.push(newHero(m, team, heroes[team]));
    m.towers.push({ id: m.nextId++, kind: 'tower', team, x: MAP.w / 2, y: TOWER_Y[team], r: TOWER.r, hp: TOWER.hp, max: TOWER.hp, range: TOWER.range, cd: 0, target: null, ramp: 0 });
    m.bases.push({ id: m.nextId++, kind: 'base', team, x: MAP.w / 2, y: BASE_Y[team], r: BASE.r, hp: BASE.hp, max: BASE.hp });
  }
  return m;
}

/* ---------- tìm mục tiêu ---------- */
function forEnemies(m, team, fn) {
  const other = 1 - team;
  if (!m.heroes[other].dead) fn(m.heroes[other]);
  for (const u of m.minions) if (u.team === other && u.hp > 0) fn(u);
  if (m.towers[other].hp > 0) fn(m.towers[other]);
  else if (m.bases[other].hp > 0) fn(m.bases[other]);               // còn trụ thì chưa đánh được nhà chính
}
/* kẻ địch gần nhất trong tầm (tính tới mép thân) thỏa điều kiện */
function nearest(m, from, ok, reach) {
  let best = null, bd = Infinity;
  forEnemies(m, from.team, (u) => {
    if (!ok(u)) return;
    const d = dist(from, u) - u.r;
    if (d <= reach && d < bd) { bd = d; best = u; }
  });
  return best;
}
const isHero = (u) => u.kind === 'hero', isMinion = (u) => u.kind === 'minion', isBuilding = (u) => !mobile(u);
export function pickTarget(m, h) {
  return nearest(m, h, isHero, h.range + 60) || nearest(m, h, isMinion, h.range + 170)
    || nearest(m, h, isBuilding, h.range + 170) || nearest(m, h, isHero, h.range + 170);
}

/* ---------- sát thương, hạ gục, lên cấp ---------- */
function gainXp(m, h, v) {
  if (h.lv >= LEVEL.max) return;
  h.xp += v;
  while (h.lv < LEVEL.max && h.xp >= LEVEL.need(h.lv)) {
    h.xp -= LEVEL.need(h.lv); h.lv++;
    const d = HEROES[h.key];
    h.max += d.hpUp; if (!h.dead) h.hp += d.hpUp; h.atk += d.atkUp;
    m.ev.push({ k: 'level', idx: h.idx, lv: h.lv, x: h.x, y: h.y });
  }
}
function die(m, t, src) {
  t.hp = 0;
  if (t.kind === 'hero') {
    t.dead = true; t.deaths++; t.respawn = 4 + t.lv; t.recall = 0; t.stun = 0; t.slowT = 0; t.haste = 0;
    t.fire = null; t.dash = null; t.heal = null; t.kb = null;
    const other = m.heroes[1 - t.team];
    other.kills++;
    gainXp(m, other, 180 + t.lv * 25);
    m.ev.push({ k: 'kill', victim: t.team, x: t.x, y: t.y });
  } else if (t.kind === 'minion') {
    const h = m.heroes[1 - t.team], last = src === h;
    if (last || (!h.dead && dist(h, t) < 260)) gainXp(m, h, MINION[t.type].xp + (last ? 12 : 0));
    m.ev.push({ k: 'pop', x: t.x, y: t.y, team: t.team });
  } else if (t.kind === 'tower') {
    gainXp(m, m.heroes[1 - t.team], 220);
    m.ev.push({ k: 'tower', team: t.team, x: t.x, y: t.y });
  } else {
    m.over = true; m.winner = 1 - t.team;
    m.ev.push({ k: 'end', winner: m.winner, x: t.x, y: t.y });
  }
}
function damage(m, src, t, amount, quiet) {
  if (m.over || !alive(t)) return;
  if (t.kind === 'base' && m.towers[t.team].hp > 0) return;
  if (src && src.kind === 'hero') amount *= m.dmgMul[src.idx];
  if (t.kind === 'hero') amount *= 1 - t.def;
  else if (t.kind !== 'minion' && m.sudden) amount *= 1.7 + 0.5 * Math.floor((m.t - SUDDEN) / 60);    // càng kéo dài trụ càng mềm
  t.hp -= amount;
  if (t.kind === 'hero') {
    t.hurtAt = m.t;
    if (!quiet) t.recall = 0;
    if (src && src.kind === 'hero') src.attackedHeroAt = m.t;
  }
  if (!quiet) m.ev.push({ k: 'dmg', x: t.x, y: t.y - t.r, v: Math.round(amount), team: t.team, by: src && src.kind === 'hero' ? src.idx : -1, on: t.kind });
  if (t.hp <= 0) die(m, t, src);
}
/* hiệu ứng khống chế: chỉ tướng và lính chịu */
function afflict(m, u, fx) {
  if (!mobile(u) || !alive(u)) return;
  if (fx.stun) { u.stun = Math.max(u.stun, fx.stun); if (u.kind === 'hero') { u.recall = 0; u.fire = null; u.dash = null; } }
  if (fx.slow) { u.slowK = fx.slow[0]; u.slowT = fx.slow[1]; }
  if (fx.push) u.kb = { vx: fx.push.x * fx.push.d / 0.2, vy: fx.push.y * fx.push.d / 0.2, t: 0.2 };
}
function hitArea(m, src, x, y, r, dmg, fx = {}) {           // chiêu chỉ trúng tướng và lính, không phá trụ
  forEnemies(m, src.team, (u) => {
    if (!mobile(u) || Math.hypot(u.x - x, u.y - y) > r + u.r) return;
    damage(m, src, u, dmg);
    afflict(m, u, fx);
  });
}

/* ---------- chiêu của từng tướng ---------- */
const dmgOf = (h, slot) => { const [base, perLv, ratio = 0] = HEROES[h.key].skills[slot].dmg; return base + perLv * h.lv + ratio * h.atk; };
const line = (m, h, dir, o) => m.shots.push({ type: 'line', x: h.x, y: h.y, dx: dir.x, dy: dir.y, src: h, team: h.team, hit: [], ...o });
const SKILLS = {
  giong: [
    (m, h, a) => { h.dash = { dx: a.dir.x, dy: a.dir.y, t: 0.22, speed: HEROES.giong.skills[0].range / 0.22, hit: [] }; },
    (m, h) => { hitArea(m, h, h.x, h.y, 95, dmgOf(h, 1), { slow: [0.4, 1.5] }); m.ev.push({ k: 'spin', x: h.x, y: h.y, r: 95 }); },
    (m, h) => { h.fire = { t: FIRE.time, tick: 0 }; },
  ],
  thuy: [
    (m, h, a) => line(m, h, a.dir, { look: 'bolt', speed: 520, left: 310, r: 16, dmg: dmgOf(h, 0) }),
    (m, h, a) => line(m, h, a.dir, { look: 'wave', speed: 380, left: 230, r: 55, dmg: dmgOf(h, 1), pierce: true, push: 65, slow: [0.3, 1] }),
    (m, h, a) => m.zones.push({ look: 'flood', x: a.point.x, y: a.point.y, r: 130, t: 0.8, max: 0.8, dmg: dmgOf(h, 2), stun: 1, src: h, team: h.team }),
  ],
  thach: [
    (m, h, a) => line(m, h, a.dir, { look: 'arrow', speed: 700, left: 390, r: 14, dmg: dmgOf(h, 0), pierce: true }),
    (m, h) => { h.heal = { t: 3, rate: h.max * HEROES.thach.skills[1].heal / 3 }; h.haste = 1.6; m.ev.push({ k: 'rice', x: h.x, y: h.y }); },
    (m, h) => { hitArea(m, h, h.x, h.y, 175, dmgOf(h, 2), { stun: 1.3 }); m.ev.push({ k: 'music', x: h.x, y: h.y, r: 175 }); },
  ],
};
export const canCast = (h, slot) => !h.dead && h.stun <= 0 && !h.dash && h.skillCd[slot] <= 0 && (slot < 2 || h.lv >= ULT_LEVEL);

/* hướng/điểm đánh: tự nhắm (tướng trước, lính sau, đón đầu nhẹ) hoặc theo tay người chơi kéo */
function resolveAim(m, h, sk, c) {
  if (c.manual && (c.dx || c.dy)) {
    const dir = norm(c.dx, c.dy), k = clamp(c.dist == null ? 1 : c.dist, 0, 1);
    return { dir, point: { x: h.x + dir.x * sk.range * k, y: h.y + dir.y * sk.range * k } };
  }
  const t = nearest(m, h, isHero, sk.range * 0.95) || nearest(m, h, isMinion, sk.range * 0.95);
  if (t) {
    const lead = sk.speed ? Math.min(0.6, dist(h, t) / sk.speed) : (sk.delay || 0) * 0.5;
    const point = { x: t.x + (t.vx || 0) * lead, y: t.y + (t.vy || 0) * lead };
    return { dir: norm(point.x - h.x, point.y - h.y), point };
  }
  const dir = { ...h.face };
  return { dir, point: { x: h.x + dir.x * sk.range * 0.6, y: h.y + dir.y * sk.range * 0.6 } };
}
function cast(m, h, c) {
  const slot = c.slot | 0;
  if (slot < 0 || slot > 2 || !canCast(h, slot)) return;
  const sk = HEROES[h.key].skills[slot], aim = resolveAim(m, h, sk, c);
  h.skillCd[slot] = sk.cd; h.recall = 0;
  if (sk.aim !== 'self' && (aim.dir.x || aim.dir.y)) h.face = aim.dir;
  SKILLS[h.key][slot](m, h, aim);
  m.ev.push({ k: 'cast', idx: h.idx, key: h.key, slot, x: h.x, y: h.y });
}

/* ---------- di chuyển ---------- */
const speedOf = (u) => u.speed * (u.slowT > 0 ? 1 - u.slowK : 1) * (u.haste > 0 ? 1.3 : 1);
function timers(u, dt) {
  u.cd = Math.max(0, u.cd - dt); u.swing = Math.max(0, u.swing - dt);
  u.stun = Math.max(0, u.stun - dt); u.slowT = Math.max(0, u.slowT - dt); if (u.haste) u.haste = Math.max(0, u.haste - dt);
}
function knock(u, dt) {
  const k = Math.min(dt, u.kb.t);
  u.x += u.kb.vx * k; u.y += u.kb.vy * k; u.kb.t -= dt;
  if (u.kb.t <= 0) u.kb = null;
}
function keepInside(u) { u.x = clamp(u.x, MAP.left, MAP.right); u.y = clamp(u.y, 16, MAP.h - 16); }

/* ---------- tướng ---------- */
function strike(m, h, t) {
  if (h.cd > 0) return;
  h.cd = h.interval; h.swing = 0.18;
  const d = HEROES[h.key];
  if (d.melee) { m.ev.push({ k: 'swing', x: h.x, y: h.y, tx: t.x, ty: t.y, idx: h.idx }); damage(m, h, t, h.atk); }
  else m.shots.push({ type: 'homing', x: h.x, y: h.y, src: h, target: t, speed: d.shotSpeed, dmg: h.atk, look: h.key, team: h.team });
}
function heroAttack(m, h, cmd, dt) {
  if (cmd.atk) {
    const t = pickTarget(m, h);
    if (!t) return;
    const to = norm(t.x - h.x, t.y - h.y);
    if (dist(h, t) - t.r <= h.range) {
      h.recall = 0;
      if (!h.moving) h.face = to;
      strike(m, h, t);
    } else if (!h.moving) {                                   // chưa tới tầm thì tự áp sát
      h.x += to.x * speedOf(h) * dt; h.y += to.y * speedOf(h) * dt;
      h.face = to; h.moving = true; h.recall = 0;
    }
  } else if (!h.moving && h.recall <= 0) {                    // đứng yên thì tự đánh kẻ trong tầm (lính trước)
    const t = nearest(m, h, isMinion, h.range) || nearest(m, h, isHero, h.range) || nearest(m, h, isBuilding, h.range);
    if (t) { h.face = norm(t.x - h.x, t.y - h.y); strike(m, h, t); }
  }
}
function stepDash(m, h, dt) {
  const d = h.dash, k = Math.min(dt, d.t);
  h.x += d.dx * d.speed * k; h.y += d.dy * d.speed * k; d.t -= dt; h.moving = true;
  forEnemies(m, h.team, (u) => {
    if (!mobile(u) || d.hit.includes(u.id) || dist(h, u) > h.r + u.r + 14) return;
    d.hit.push(u.id);
    damage(m, h, u, dmgOf(h, 0));
    afflict(m, u, { push: { x: d.dx, y: d.dy, d: 45 } });
  });
  if (d.t <= 0) h.dash = null;
}
function stepFire(m, h, dt) {
  const f = h.fire;
  f.t -= dt; f.tick -= dt;
  if (f.tick <= 0) {
    f.tick += 0.25;
    forEnemies(m, h.team, (u) => {
      if (!mobile(u)) return;
      const d = dist(h, u);
      if (d > FIRE.range + u.r) return;
      const n = norm(u.x - h.x, u.y - h.y);
      if (d > h.r + u.r + 4 && n.x * h.face.x + n.y * h.face.y < FIRE.cos) return;
      damage(m, h, u, dmgOf(h, 2));
    });
  }
  if (f.t <= 0) h.fire = null;
}
function stepHero(m, h, cmd, dt) {
  for (let i = 0; i < 3; i++) h.skillCd[i] = Math.max(0, h.skillCd[i] - dt);
  if (h.dead) {
    h.respawn -= dt;
    if (h.respawn <= 0) {
      h.dead = false; h.hp = h.max; h.x = SPAWN[h.team].x; h.y = SPAWN[h.team].y; h.face = { x: 0, y: forward(h.team) };
      m.ev.push({ k: 'respawn', idx: h.idx });
    }
    return;
  }
  gainXp(m, h, LEVEL.passive * dt);
  timers(h, dt);
  const home = SPAWN[h.team], atHome = dist(h, home) < FOUNTAIN_R;
  h.hp = Math.min(h.max, h.hp + h.max * (atHome ? 0.2 : m.t - h.hurtAt > 5 ? 0.012 : 0.003) * dt);
  if (h.heal) { h.hp = Math.min(h.max, h.hp + h.heal.rate * dt); if ((h.heal.t -= dt) <= 0) h.heal = null; }

  const px = h.x, py = h.y;
  h.moving = false;
  if (h.kb) knock(h, dt);
  if (h.dash) stepDash(m, h, dt);
  else if (h.stun <= 0) {
    if (cmd.cast) cast(m, h, cmd.cast);
    if (!h.dash) {
      const mv = Math.hypot(cmd.mx || 0, cmd.my || 0);
      if (mv > 0.12) {
        const v = speedOf(h) * Math.min(1, mv * 2);
        h.face = { x: cmd.mx / mv, y: cmd.my / mv };
        h.x += h.face.x * v * dt; h.y += h.face.y * v * dt;
        h.moving = true; h.recall = 0;
      }
      if (cmd.recall && !h.moving && h.recall <= 0 && !atHome) h.recall = RECALL_TIME;
      heroAttack(m, h, cmd, dt);
    }
  }
  if (h.recall > 0 && (h.recall -= dt) <= 0) { h.recall = 0; h.x = home.x; h.y = home.y; m.ev.push({ k: 'home', idx: h.idx }); }
  if (h.fire) stepFire(m, h, dt);
  keepInside(h);
  h.vx = (h.x - px) / dt; h.vy = (h.y - py) / dt;
}

/* ---------- lính ---------- */
function spawnWaves(m, dt) {
  if ((m.waveT -= dt) > 0) return;
  m.waveT += WAVE_EVERY; m.wave++;
  const list = [['melee', -36, 62], ['melee', 4, 68], ['melee', 36, 62], ['ranged', -16, 34]];
  if (m.wave % 3 === 0) list.push(['siege', 22, 30]);
  const grow = 1 + Math.floor(m.t / 60) * 0.08 + (m.sudden ? 0.6 : 0);
  for (let team = 0; team < 2; team++) {
    for (const [type, lane, ahead] of list) {
      const d = MINION[type];
      m.minions.push({
        id: m.nextId++, kind: 'minion', type, team, lane, x: MAP.w / 2 + lane + (m.rand() - 0.5) * 6, y: BASE_Y[team] + forward(team) * ahead,
        r: d.r, hp: d.hp * grow, max: d.hp * grow, atk: d.atk * grow, range: d.range, interval: d.interval, speed: d.speed,
        cd: 0, swing: 0, target: null, think: 0, stun: 0, slowT: 0, slowK: 0, kb: null, vx: 0, vy: 0, face: { x: 0, y: forward(team) },
      });
    }
  }
}
function minionPick(m, u) {
  const foe = m.heroes[1 - u.team];
  if (!foe.dead && m.t - foe.attackedHeroAt < 1.5 && dist(u, foe) < 130) return foe;    // đánh tướng mình thì lính quay sang đỡ
  return nearest(m, u, isMinion, 160) || nearest(m, u, isBuilding, 160) || nearest(m, u, isHero, 90);
}
function stepMinion(m, u, dt) {
  if (u.hp <= 0) return;
  timers(u, dt);
  const px = u.x, py = u.y;
  if (u.kb) knock(u, dt);
  if (u.stun <= 0) {
    u.think -= dt;
    let t = u.target;
    if (u.think <= 0 || !alive(t) || dist(u, t) - t.r > 200) { t = u.target = minionPick(m, u); u.think = 0.35; }
    let go = null;
    if (t) {
      if (dist(u, t) - t.r <= u.range) {
        u.face = norm(t.x - u.x, t.y - u.y);
        if (u.cd <= 0) {
          u.cd = u.interval; u.swing = 0.18;
          const dmg = u.atk * (isBuilding(t) ? MINION[u.type].vsTower || 1 : 1);
          if (u.range > 60) m.shots.push({ type: 'homing', x: u.x, y: u.y, src: u, target: t, speed: 380, dmg, look: 'minion', team: u.team });
          else damage(m, u, t, dmg);
        }
      } else go = norm(t.x - u.x, t.y - u.y);
    } else {
      go = norm(clamp(MAP.w / 2 + u.lane - u.x, -40, 40) / 60, forward(u.team));       // không có ai thì đi dọc đường
    }
    if (go) { u.face = go; u.x += go.x * speedOf(u) * dt; u.y += go.y * speedOf(u) * dt; }
  }
  keepInside(u);
  u.vx = (u.x - px) / dt; u.vy = (u.y - py) / dt;
}

/* ---------- trụ, đạn, vùng chiêu, suối ---------- */
function stepTower(m, tw, dt) {
  if (tw.hp <= 0) return;
  tw.cd = Math.max(0, tw.cd - dt);
  const foe = m.heroes[1 - tw.team], mine = m.heroes[tw.team];
  const inRange = (u) => alive(u) && dist(tw, u) <= tw.range + u.r;
  /* tướng địch đánh tướng mình ngay trong tầm trụ thì trụ quay sang bắn tướng địch */
  if (inRange(foe) && m.t - foe.attackedHeroAt < 1.2 && !mine.dead && dist(tw, mine) < tw.range + 40) tw.target = foe;
  else if (!inRange(tw.target)) tw.target = nearest(m, tw, isMinion, tw.range) || (inRange(foe) ? foe : null);
  if (tw.target !== foe) tw.ramp = 0;
  const t = tw.target;
  if (!t || tw.cd > 0) return;
  tw.cd = TOWER.interval;
  const dmg = t.kind === 'hero' ? TOWER.dmg + TOWER.ramp * Math.min(4, tw.ramp++) : t.max * (t.type === 'siege' ? 0.2 : 0.4);
  m.shots.push({ type: 'homing', x: tw.x, y: tw.y - 34, src: tw, target: t, speed: 430, dmg, look: 'tower', team: tw.team });
}
function stepShots(m, dt) {
  m.shots = m.shots.filter((s) => {
    if (s.type === 'homing') {
      const t = s.target;
      if (!alive(t)) return false;
      const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy), k = s.speed * dt;
      if (d <= k + t.r * 0.6) { damage(m, s.src, t, s.dmg); return false; }
      s.dx = dx / d; s.dy = dy / d; s.x += s.dx * k; s.y += s.dy * k;
      return true;
    }
    const k = Math.min(s.speed * dt, s.left);
    s.x += s.dx * k; s.y += s.dy * k; s.left -= k;
    let stop = false;
    forEnemies(m, s.team, (u) => {
      if (stop || !mobile(u) || s.hit.includes(u.id) || Math.hypot(u.x - s.x, u.y - s.y) > s.r + u.r) return;
      s.hit.push(u.id);
      damage(m, s.src, u, s.dmg);
      afflict(m, u, { slow: s.slow, push: s.push ? { x: s.dx, y: s.dy, d: s.push } : null });
      if (!s.pierce) stop = true;
    });
    if (stop) m.ev.push({ k: 'splash', x: s.x, y: s.y, look: s.look });
    return !stop && s.left > 0.01;
  });
}
function stepZones(m, dt) {
  m.zones = m.zones.filter((z) => {
    if ((z.t -= dt) > 0) return true;
    hitArea(m, z.src, z.x, z.y, z.r, z.dmg, { stun: z.stun });
    m.ev.push({ k: 'flood', x: z.x, y: z.y, r: z.r });
    return false;
  });
}
function fountains(m, dt) {
  for (let team = 0; team < 2; team++) {
    forEnemies(m, team, (u) => { if (mobile(u) && dist(u, SPAWN[team]) < FOUNTAIN_R) damage(m, null, u, 500 * dt, true); });
  }
}
/* không cho các đơn vị chồng lên nhau / xuyên qua công trình */
function separate(m) {
  const list = m.heroes.filter((h) => !h.dead && !h.dash).concat(m.minions.filter((u) => u.hp > 0));
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j], need = (a.r + b.r) * 0.85, dx = b.x - a.x, dy = b.y - a.y;
      if (dx > need || dx < -need || dy > need || dy < -need) continue;
      const d = Math.hypot(dx, dy);
      if (d >= need) continue;
      const ux = d > 0.01 ? dx / d : 1, uy = d > 0.01 ? dy / d : 0, push = (need - d) * 0.5;
      const wa = a.kind === b.kind ? 1 : a.kind === 'hero' ? 0.3 : 1.7;          // tướng nặng hơn lính
      a.x -= ux * push * wa; a.y -= uy * push * wa; b.x += ux * push * (2 - wa); b.y += uy * push * (2 - wa);
    }
  }
  for (const s of m.towers.concat(m.bases)) {
    if (s.hp <= 0) continue;
    for (const u of list) {
      const dx = u.x - s.x, dy = u.y - s.y, d = Math.hypot(dx, dy), need = s.r + u.r * 0.8;
      if (d >= need) continue;
      const ux = d > 0.01 ? dx / d : 1, uy = d > 0.01 ? dy / d : 0;
      u.x = s.x + ux * need + (dx >= 0 ? 1.6 : -1.6);          // đẩy lệch sang bên để trượt vòng qua, không kẹt
      u.y = s.y + uy * need;
    }
  }
}

export function step(m, dt, cmds) {
  if (m.over) return;
  m.t += dt;
  if (!m.sudden && m.t >= SUDDEN) { m.sudden = true; m.ev.push({ k: 'sudden' }); }
  spawnWaves(m, dt);
  for (const h of m.heroes) stepHero(m, h, cmds[h.idx] || NOCMD, dt);
  for (const u of m.minions) stepMinion(m, u, dt);
  for (const tw of m.towers) stepTower(m, tw, dt);
  stepShots(m, dt);
  stepZones(m, dt);
  fountains(m, dt);
  separate(m);
  m.minions = m.minions.filter((u) => u.hp > 0);
}
