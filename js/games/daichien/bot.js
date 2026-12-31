/* Máy điều khiển một tướng: nhìn trận đấu rồi trả về đúng loại "lệnh" như người chơi (xem sim.js).
   'easy' phản ứng chậm, ngắm lệch nhiều và ít khi chủ động gây sự; 'normal' biết thả diều, đón đầu, dọn lính. */
import { HEROES, MAP, SPAWN } from './data.js';
import { canCast, dist, forward, rngOf } from './sim.js';

export const createBot = (level = 'normal', seed = 7) => ({ level, think: 0, cmd: null, state: 'lane', rand: rngOf(seed) });

export function botThink(m, idx, bot, dt) {
  if ((bot.think -= dt) > 0 && bot.cmd) return { ...bot.cmd, cast: null, recall: false };    // chiêu chỉ ra một lần
  const easy = bot.level === 'easy';
  bot.think = easy ? 0.32 : 0.12;
  bot.cmd = decide(m, idx, bot, easy);
  return bot.cmd;
}

/* nhắm vào một mục tiêu, có đón đầu và sai số tay */
function aimAt(me, t, slot, bot, easy) {
  const sk = HEROES[me.key].skills[slot], d = dist(me, t);
  const lead = easy ? 0 : sk.speed ? d / sk.speed : (sk.delay || 0) * 0.6;
  const tx = t.x + (t.vx || 0) * lead, ty = t.y + (t.vy || 0) * lead;
  const a = Math.atan2(ty - me.y, tx - me.x) + (bot.rand() - 0.5) * (easy ? 0.55 : 0.14);
  return { slot, manual: true, dx: Math.cos(a), dy: Math.sin(a), dist: Math.min(1, Math.hypot(tx - me.x, ty - me.y) / (sk.range || 1)) };
}
function fightSkill(me, foe, d, bot, easy) {
  if (bot.rand() > (easy ? 0.22 : 0.7)) return null;
  const can = (s) => canCast(me, s), at = (s) => aimAt(me, foe, s, bot, easy);
  if (me.key === 'giong') {
    if (can(2) && d < 140) return at(2);
    if (can(0) && d > 60 && d < 170) return at(0);
    if (can(1) && d < 100) return at(1);
  } else if (me.key === 'thuy') {
    if (can(2) && d < 270 && foe.hp < foe.max * 0.75) return at(2);
    if (can(1) && d < 190) return at(1);
    if (can(0) && d < 295) return at(0);
  } else {
    if (can(2) && d < 165) return at(2);
    if (can(1) && me.hp < me.max * 0.6) return { slot: 1 };
    if (can(0) && d < 370) return at(0);
  }
  return null;
}

function decide(m, i, bot, easy) {
  const me = m.heroes[i], foe = m.heroes[1 - i];
  const cmd = { mx: 0, my: 0, atk: false, cast: null, recall: false };
  if (me.dead) { bot.state = 'lane'; return cmd; }
  const home = SPAWN[i], d = HEROES[me.key], fw = forward(i);
  const myTower = m.towers[i], eTower = m.towers[1 - i], eBase = m.bases[1 - i];
  const hp = me.hp / me.max, fhp = foe.dead ? 0 : foe.hp / foe.max;
  const dFoe = foe.dead ? 1e9 : dist(me, foe), reach = me.range + foe.r;
  const go = (x, y) => { const dx = x - me.x, dy = y - me.y, l = Math.hypot(dx, dy); if (l > 8) { cmd.mx = dx / l; cmd.my = dy / l; } };
  const allies = m.minions.filter((u) => u.team === i), foes = m.minions.filter((u) => u.team !== i);
  const tanks = eTower.hp > 0 ? allies.filter((u) => dist(u, eTower) < eTower.range - 6).length : 99;

  /* ---- máu thấp thì rút về ---- */
  if (bot.state === 'back') { if (hp > (easy ? 0.65 : 0.85)) bot.state = 'lane'; }
  else if (hp < (easy ? 0.2 : 0.32) && !(fhp < 0.15 && dFoe < reach + 30)) bot.state = 'back';
  if (bot.state === 'back') {
    const far = dist(me, home);
    if (far > 50) {
      if (me.recall > 0) return cmd;
      if (dFoe > 300 && far > 260 && m.t - me.hurtAt > 1.5 && !foes.some((u) => dist(u, me) < 180)) cmd.recall = true;
      else go(home.x + (me.y !== home.y && far > 140 ? 30 : 0), home.y);
    }
    if (me.key === 'thach' && canCast(me, 1) && hp < 0.6) cmd.cast = { slot: 1 };
    else if (!foe.dead && dFoe < 170) {
      if (me.key === 'thuy' && canCast(me, 1)) cmd.cast = aimAt(me, foe, 1, bot, easy);
      else if (me.key === 'thach' && canCast(me, 2)) cmd.cast = { slot: 2 };
      else if (me.key === 'giong' && canCast(me, 0) && dFoe < 120) cmd.cast = { slot: 0, manual: true, dx: 0, dy: -fw, dist: 1 };
    }
    return cmd;
  }

  const inETower = eTower.hp > 0 && dist(me, eTower) < eTower.range + me.r + 10;
  const danger = inETower && (tanks < 1 || eTower.target === me);
  const underMine = !foe.dead && myTower.hp > 0 && dist(foe, myTower) < myTower.range;
  const underTheirs = !foe.dead && eTower.hp > 0 && dist(foe, eTower) < eTower.range;
  const adv = hp - fhp + (me.lv - foe.lv) * 0.07 + (underMine ? 0.35 : 0) - (underTheirs ? 0.45 : 0) - (foes.filter((u) => dist(u, me) < 140).length >= 3 ? 0.18 : 0);
  const fight = !foe.dead && dFoe < (easy ? 220 : 300) && (adv > (easy ? 0.15 : -0.08) || (fhp < 0.2 && hp > 0.3 && !underTheirs));

  if (danger) {                                                                       // lùi khỏi tầm trụ
    go(me.x + (me.x < MAP.w / 2 ? -25 : 25), eTower.y - fw * (eTower.range + 70));
    if (!foe.dead && fhp < 0.12 && dFoe <= reach) cmd.atk = true;
    return cmd;
  }
  if (fight) {
    if (!easy && !d.melee && HEROES[foe.key].melee && dFoe < 115) go(me.x + (me.x - foe.x) + (MAP.w / 2 - me.x), me.y + (me.y - foe.y) - fw * 30);
    else if (dFoe > reach - 12) go(foe.x, foe.y);
    cmd.atk = dFoe <= reach;
    cmd.cast = fightSkill(me, foe, dFoe, bot, easy);
  } else {
    const near = foes.filter((u) => dist(u, me) < 270 && (tanks >= 1 || eTower.hp <= 0 || dist(u, eTower) > eTower.range - 10));
    if (near.length) {                                                                // dọn lính: ưu tiên con sắp chết trong tầm
      let t = null;
      for (const u of near) if (dist(me, u) - u.r <= me.range && (!t || u.hp < t.hp)) t = u;
      if (!t) t = near.reduce((a, b) => (dist(me, a) < dist(me, b) ? a : b));
      const dt = dist(me, t) - t.r;
      if (dt > me.range - 4) go(t.x, t.y);
      else if (!d.melee && dt < 55) go(me.x, me.y - fw * 40);
      cmd.atk = dt <= me.range;
      if (!easy && near.length >= 3 && bot.rand() < 0.35) {
        if (me.key === 'giong' && canCast(me, 1) && dist(me, t) < 90) cmd.cast = { slot: 1 };
        else if (me.key === 'thuy' && canCast(me, 1) && dist(me, t) < 200) cmd.cast = aimAt(me, t, 1, bot, easy);
        else if (me.key === 'thach' && canCast(me, 0) && dist(me, t) < 300) cmd.cast = aimAt(me, t, 0, bot, easy);
      }
    } else {                                                                          // không còn lính địch: đẩy trụ hoặc đi cùng lính
      const goal = eTower.hp > 0 ? eTower : eBase;
      if (tanks >= 1 && dist(me, goal) < 380) {
        const dg = dist(me, goal) - goal.r;
        if (dg > me.range - 4) go(goal.x, goal.y);
        cmd.atk = dg <= me.range;
      } else {
        let front = null;
        for (const u of allies) if (!front || (u.y - front.y) * fw > 0) front = u;
        if (front) go(MAP.w / 2 + 34, front.y - fw * 45);
        else go(MAP.w / 2 + 34, (myTower.hp > 0 ? myTower.y : m.bases[i].y) + fw * 60);
      }
    }
    if (!easy && !foe.dead && !cmd.cast && bot.rand() < 0.12) {                       // thỉnh thoảng cấu máu từ xa
      if (me.key === 'thuy' && canCast(me, 0) && dFoe < 290) cmd.cast = aimAt(me, foe, 0, bot, easy);
      else if (me.key === 'thach' && canCast(me, 0) && dFoe < 360) cmd.cast = aimAt(me, foe, 0, bot, easy);
    }
  }
  /* không tự bước vào tầm trụ khi chưa có lính đỡ */
  if (eTower.hp > 0 && tanks < 1 && Math.hypot(me.x + cmd.mx * 30 - eTower.x, me.y + cmd.my * 30 - eTower.y) < eTower.range + me.r + 6) { cmd.mx = 0; cmd.my = 0; }
  return cmd;
}
