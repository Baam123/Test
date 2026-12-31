/* Vẽ trận đấu lên canvas. Mọi hình đều tự vẽ bằng nét, không dùng ảnh ngoài.
   Toạ độ vẽ là toạ độ bản đồ (xem data.js); view lo phần thu phóng và máy quay đi theo tướng của mình. */
import { FIRE, FOUNTAIN_R, HEROES, MAP, RECALL_TIME, SPAWN } from './data.js';
import { alive, dist, rngOf } from './sim.js';

export const TEAM = ['#4aa8ff', '#ff5d62'];          // đội 0 là mình (xanh), đội 1 là máy (đỏ)
const TEAM_DARK = ['#1f5f9e', '#9e2b35'];
const TAU = Math.PI * 2;
const VIEW_W = 400;                                  // bề ngang bản đồ nhìn thấy
const BOTTOM = 200;                                  // chừa chỗ cho cần điều khiển và nút (px màn hình)

export function makeView(cssW, cssH, dpr) {
  const s = cssW / VIEW_W;
  return { w: cssW, h: cssH, s, dpr, vw: VIEW_W, vh: cssH / s, camX: (MAP.w - VIEW_W) / 2, camY: 0, bg: null };
}
export function follow(view, h, dt, snap) {
  const max = MAP.h - view.vh + BOTTOM / view.s, min = -70 / view.s;
  const want = max < min ? (MAP.h - view.vh) / 2 : Math.max(min, Math.min(max, h.y - view.vh * 0.47));
  view.camY = snap ? want : view.camY + (want - view.camY) * Math.min(1, dt * 8);
}

/* ---------- nền (vẽ sẵn một lần) ---------- */
function makeBg(k) {
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(MAP.w * k); cv.height = Math.ceil(MAP.h * k);
  const c = cv.getContext('2d'); c.scale(k, k);
  const rand = rngOf(11);
  c.fillStyle = '#1f3b26'; c.fillRect(0, 0, MAP.w, MAP.h);
  for (let i = 0; i < 700; i++) { c.fillStyle = rand() < 0.5 ? '#2546291a' : '#3f6b3a40'; circle(c, rand() * MAP.w, rand() * MAP.h, 3 + rand() * 9); c.fill(); }
  /* đường đất ở giữa */
  c.fillStyle = '#8a7148'; roundRect(c, 112, 40, 196, MAP.h - 80, 80); c.fill();
  c.fillStyle = '#9c8254'; roundRect(c, 124, 52, 172, MAP.h - 104, 70); c.fill();
  for (let i = 0; i < 260; i++) { c.fillStyle = rand() < 0.5 ? '#7a633e66' : '#b8a06e55'; circle(c, 126 + rand() * 168, 56 + rand() * (MAP.h - 112), 1.5 + rand() * 3.5); c.fill(); }
  /* con sông và cầu */
  const mid = MAP.h / 2;
  c.fillStyle = '#2a7590'; c.fillRect(0, mid - 36, MAP.w, 72);
  c.strokeStyle = '#8fd0e055'; c.lineWidth = 2;
  for (let i = 0; i < 22; i++) { const x = rand() * MAP.w, y = mid - 28 + rand() * 56; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 8, y - 5, x + 18, y); c.stroke(); }
  c.fillStyle = '#7b5532'; c.fillRect(128, mid - 42, 164, 84);
  c.strokeStyle = '#5d3d22'; c.lineWidth = 3;
  for (let y = mid - 34; y < mid + 40; y += 14) { c.beginPath(); c.moveTo(128, y); c.lineTo(292, y); c.stroke(); }
  c.fillStyle = '#4e321c'; c.fillRect(124, mid - 46, 8, 92); c.fillRect(288, mid - 46, 8, 92);
  /* sân đá quanh nhà chính và suối của mỗi đội */
  for (let t = 0; t < 2; t++) {
    const sp = SPAWN[t];
    c.fillStyle = '#6f7076'; roundRect(c, 110, t === 0 ? MAP.h - 150 : 20, 200, 130, 40); c.fill();
    c.fillStyle = TEAM[t] + '30'; circle(c, sp.x, sp.y, FOUNTAIN_R); c.fill();
    c.strokeStyle = TEAM[t] + '90'; c.lineWidth = 2; circle(c, sp.x, sp.y, FOUNTAIN_R); c.stroke();
  }
  /* bụi tre và cây hai bên đường */
  for (let y = 40; y < MAP.h - 30; y += 46) {
    if (Math.abs(y - mid) < 62) continue;
    for (const side of [0, 1]) {
      const x = side ? MAP.w - 22 - rand() * 62 : 22 + rand() * 62, yy = y + rand() * 24;
      if (rand() < 0.55) {                                                   // bụi tre
        for (let j = 0; j < 5; j++) {
          const ox = x - 12 + j * 6 + rand() * 3, hh = 22 + rand() * 16, lean = (rand() - 0.5) * 8;
          c.strokeStyle = j % 2 ? '#6da23c' : '#86b84a'; c.lineWidth = 3.2;
          c.beginPath(); c.moveTo(ox, yy + 14); c.lineTo(ox + lean, yy + 14 - hh); c.stroke();
          c.fillStyle = '#4f8a32'; c.beginPath(); c.ellipse(ox + lean + 4, yy + 14 - hh, 7, 2.4, -0.6, 0, TAU); c.fill();
        }
      } else {                                                               // tán cây
        c.fillStyle = '#0004'; c.beginPath(); c.ellipse(x, yy + 12, 18, 7, 0, 0, TAU); c.fill();
        c.fillStyle = '#2f6b34'; circle(c, x, yy, 17); c.fill();
        c.fillStyle = '#438a42'; circle(c, x - 5, yy - 5, 11); c.fill();
      }
    }
  }
  return cv;
}

/* ---------- hình cơ bản ---------- */
function circle(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }
function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function shadow(c, x, y, r) { c.fillStyle = '#0005'; c.beginPath(); c.ellipse(x, y + r * 0.75, r * 1.05, r * 0.45, 0, 0, TAU); c.fill(); }
function bar(c, x, y, w, h, ratio, col, seg) {
  c.fillStyle = '#000b'; c.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
  c.fillStyle = col; c.fillRect(x - w / 2, y, w * Math.max(0, ratio), h);
  if (seg) { c.fillStyle = '#0008'; for (let i = 1; i < seg; i++) c.fillRect(x - w / 2 + (w * i) / seg, y, 1, h); }
}

/* ---------- công trình ---------- */
function drawTower(c, tw, now) {
  const { x, y, team } = tw;
  if (tw.hp <= 0) {                                                  // đống đổ nát
    shadow(c, x, y, 26);
    c.fillStyle = '#585a60';
    for (const [dx, dy, r] of [[-14, 8, 11], [8, 12, 13], [0, -2, 9], [18, 2, 7]]) { circle(c, x + dx, y + dy, r); c.fill(); }
    return;
  }
  shadow(c, x, y + 4, 28);
  c.fillStyle = '#8d8f97'; c.beginPath(); c.moveTo(x - 24, y + 20); c.lineTo(x - 17, y - 26); c.lineTo(x + 17, y - 26); c.lineTo(x + 24, y + 20); c.closePath(); c.fill();
  c.fillStyle = '#73757d'; c.fillRect(x - 24, y + 14, 48, 8);
  c.strokeStyle = '#5c5e66'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(x - 21, y - 1); c.lineTo(x + 21, y - 1); c.moveTo(x - 19, y - 14); c.lineTo(x + 19, y - 14); c.stroke();
  c.fillStyle = TEAM_DARK[team]; c.beginPath(); c.moveTo(x - 25, y - 24); c.lineTo(x, y - 42); c.lineTo(x + 25, y - 24); c.closePath(); c.fill();
  c.fillStyle = TEAM[team]; circle(c, x, y - 45, 6 + Math.sin(now * 3) * 0.8); c.fill();
  c.fillStyle = '#fff9'; circle(c, x - 2, y - 47, 2); c.fill();
  bar(c, x, y - 62, 54, 6, tw.hp / tw.max, TEAM[team]);
}
function drawBase(c, b, shielded, now) {
  const { x, y, team } = b;
  shadow(c, x, y + 8, 46);
  c.fillStyle = '#9a9ba2'; roundRect(c, x - 44, y + 12, 88, 18, 5); c.fill();
  c.fillStyle = '#e9d9ae'; c.fillRect(x - 32, y - 16, 64, 30);
  c.fillStyle = '#5b2a1a'; c.fillRect(x - 9, y - 6, 18, 20);
  c.fillStyle = '#b3261e'; for (const dx of [-34, -18, 13, 29]) c.fillRect(x + dx, y - 16, 5, 30);
  /* mái đình cong */
  const roof = (yy, w, hh) => {
    c.fillStyle = TEAM_DARK[team]; c.beginPath();
    c.moveTo(x - w, yy - 8); c.quadraticCurveTo(x - w + 12, yy + 4, x - w * 0.55, yy);
    c.lineTo(x + w * 0.55, yy); c.quadraticCurveTo(x + w - 12, yy + 4, x + w, yy - 8);
    c.quadraticCurveTo(x + w * 0.5, yy - hh * 0.55, x + w * 0.34, yy - hh);
    c.lineTo(x - w * 0.34, yy - hh); c.quadraticCurveTo(x - w * 0.5, yy - hh * 0.55, x - w, yy - 8);
    c.fill();
    c.strokeStyle = TEAM[team]; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x - w * 0.34, yy - hh); c.lineTo(x + w * 0.34, yy - hh); c.stroke();
  };
  roof(y - 12, 50, 20); roof(y - 30, 34, 16);
  c.fillStyle = '#ffd35a'; circle(c, x, y - 49, 5); c.fill();
  if (shielded) {
    c.strokeStyle = TEAM[team] + (Math.sin(now * 2) > 0 ? '70' : '50'); c.lineWidth = 2; c.setLineDash([7, 7]);
    circle(c, x, y - 8, 56); c.stroke(); c.setLineDash([]);
  }
  bar(c, x, y - 68, 80, 7, b.hp / b.max, TEAM[team]);
}

/* ---------- lính ---------- */
function drawMinion(c, u) {
  const { x, y, team, r } = u, f = u.face, jab = u.swing > 0 ? 6 : 0;
  shadow(c, x, y, r);
  if (u.type === 'siege') {
    c.fillStyle = '#6b4526'; roundRect(c, x - 14, y - 11, 28, 22, 5); c.fill();
    c.fillStyle = TEAM[team]; c.fillRect(x - 12, y - 3, 24, 6);
    c.strokeStyle = '#2b2b30'; c.lineWidth = 7; c.beginPath(); c.moveTo(x, y); c.lineTo(x + f.x * (17 - jab), y + f.y * (17 - jab)); c.stroke();
    c.fillStyle = '#33211a'; for (const dx of [-14, 14]) { circle(c, x + dx, y + 8, 5); c.fill(); }
  } else {
    c.fillStyle = TEAM_DARK[team]; circle(c, x, y, r); c.fill();
    c.fillStyle = TEAM[team]; c.beginPath(); c.arc(x, y - 1, r * 0.82, Math.PI, TAU); c.fill();          // nón
    c.fillStyle = '#f0c9a0'; circle(c, x + f.x * 3, y + 3 + f.y * 1.5, r * 0.45); c.fill();
    if (u.type === 'melee') {
      const sx = x - f.y * r, sy = y + f.x * r;
      c.strokeStyle = '#d9c9a0'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(sx - f.x * 6, sy - f.y * 6); c.lineTo(sx + f.x * (13 + jab), sy + f.y * (13 + jab)); c.stroke();
    } else {
      const a = Math.atan2(f.y, f.x);
      c.strokeStyle = '#d9a15a'; c.lineWidth = 2.4; c.beginPath(); c.arc(x + f.x * (r - 2), y + f.y * (r - 2), 7, a - 1.3, a + 1.3); c.stroke();
    }
  }
  if (u.hp < u.max) bar(c, x, y - r - 9, r * 2.1, 3, u.hp / u.max, TEAM[team]);
}

/* ---------- tướng ---------- */
export function drawHeroBody(c, key, x, y, f, now, swing = 0) {
  const d = HEROES[key], R = 19;
  const a = Math.atan2(f.y, f.x), side = f.x >= 0 ? 1 : -1;
  const px = -f.y, py = f.x;                                              // vuông góc với hướng nhìn
  if (key === 'giong') {                                                  // gậy tre
    const sw = swing > 0 ? (swing / 0.18 - 0.5) * 2.2 : 0.35;
    const bx = x + px * 15, by = y + py * 15, ang = a + sw;
    c.strokeStyle = '#7cb342'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(bx - Math.cos(ang) * 14, by - Math.sin(ang) * 14); c.lineTo(bx + Math.cos(ang) * 28, by + Math.sin(ang) * 28); c.stroke();
    c.strokeStyle = '#4c7a26'; c.lineWidth = 2;
    for (const k of [-4, 9, 21]) { const mx = bx + Math.cos(ang) * k, my = by + Math.sin(ang) * k; c.beginPath(); c.moveTo(mx - Math.sin(ang) * 3.4, my + Math.cos(ang) * 3.4); c.lineTo(mx + Math.sin(ang) * 3.4, my - Math.cos(ang) * 3.4); c.stroke(); }
    c.lineCap = 'butt';
  }
  c.fillStyle = d.color; circle(c, x, y, R); c.fill();
  c.fillStyle = '#f2cfa6'; circle(c, x + f.x * 4, y + 3 + f.y * 3, 11); c.fill();
  c.fillStyle = '#2b1a10';
  for (const k of [-1, 1]) { circle(c, x + f.x * 7 + k * 4.2, y + 2 + f.y * 5, 1.9); c.fill(); }
  if (key === 'giong') {                                                  // mũ sắt, ngù đỏ
    c.fillStyle = '#6d7078'; c.beginPath(); c.arc(x, y - 3, 15, Math.PI, TAU); c.fill();
    c.fillStyle = '#e0b23c'; c.fillRect(x - 15, y - 6, 30, 4);
    c.fillStyle = '#d32f2f'; c.beginPath(); c.moveTo(x - 3, y - 17); c.quadraticCurveTo(x - side * 16, y - 31, x - side * 18, y - 16); c.quadraticCurveTo(x - side * 8, y - 24, x + 3, y - 17); c.fill();
  } else if (key === 'thuy') {                                            // vương miện sóng, giọt nước bay quanh
    c.fillStyle = '#0f5f78'; c.beginPath(); c.arc(x, y - 3, 15, Math.PI, TAU); c.fill();
    c.fillStyle = '#7fe3f2'; c.beginPath(); c.moveTo(x - 15, y - 7);
    for (let i = 0; i < 3; i++) { const bx = x - 15 + i * 10; c.quadraticCurveTo(bx + 3, y - 27 + (i === 1 ? -4 : 0), bx + 8, y - 17); c.quadraticCurveTo(bx + 8, y - 11, bx + 10, y - 9); }
    c.lineTo(x + 15, y - 7); c.closePath(); c.fill();
    const o = now * 2.4; c.fillStyle = '#8fe9ffdd'; circle(c, x + Math.cos(o) * 27, y + Math.sin(o) * 12, 5); c.fill();
  } else {                                                                // khăn đầu rìu, cung vàng
    c.fillStyle = '#3b2415'; c.beginPath(); c.arc(x, y - 3, 14.5, Math.PI, TAU); c.fill();
    c.fillStyle = '#c62828'; c.fillRect(x - 15, y - 8, 30, 5);
    c.beginPath(); c.moveTo(x - side * 14, y - 6); c.lineTo(x - side * 26, y - 14); c.lineTo(x - side * 22, y - 2); c.fill();
    const bx = x + f.x * 20, by = y + f.y * 20, pull = swing > 0 ? 0 : 5;
    c.strokeStyle = '#ffd35a'; c.lineWidth = 3.6; c.beginPath(); c.arc(bx - f.x * 7, by - f.y * 7, 14, a - 1.15, a + 1.15); c.stroke();
    const e1x = bx - f.x * 7 + Math.cos(a - 1.15) * 14, e1y = by - f.y * 7 + Math.sin(a - 1.15) * 14;
    const e2x = bx - f.x * 7 + Math.cos(a + 1.15) * 14, e2y = by - f.y * 7 + Math.sin(a + 1.15) * 14;
    c.strokeStyle = '#fff8'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(e1x, e1y); c.lineTo(bx - f.x * (1 + pull), by - f.y * (1 + pull)); c.lineTo(e2x, e2y); c.stroke();
  }
}
function drawHero(c, h, now) {
  const { x, y, team } = h;
  shadow(c, x, y, 20);
  c.strokeStyle = TEAM[team]; c.lineWidth = 3.5; circle(c, x, y, 23); c.stroke();
  if (h.haste > 0) { c.strokeStyle = '#ffe27a99'; c.lineWidth = 2; circle(c, x, y, 28); c.stroke(); }
  if (h.dash) { c.globalAlpha = 0.4; c.fillStyle = '#ffb347'; circle(c, x - h.dash.dx * 22, y - h.dash.dy * 22, 17); c.fill(); circle(c, x - h.dash.dx * 40, y - h.dash.dy * 40, 12); c.fill(); c.globalAlpha = 1; }
  drawHeroBody(c, h.key, x, y, h.face, now, h.swing);
  if (h.slowT > 0) { c.fillStyle = '#6ec8ff44'; circle(c, x, y, 21); c.fill(); }
  if (h.stun > 0) {
    c.fillStyle = '#ffe34d';
    for (let i = 0; i < 3; i++) { const a = now * 6 + (i * TAU) / 3; circle(c, x + Math.cos(a) * 16, y - 24 + Math.sin(a) * 5, 3.4); c.fill(); }
  }
  if (h.heal) { c.fillStyle = '#7dff8a'; for (let i = 0; i < 3; i++) { const k = (now * 1.4 + i / 3) % 1, ox = x - 18 + i * 18, oy = y + 8 - k * 34; c.fillRect(ox - 1.5, oy - 5, 3, 10); c.fillRect(ox - 5, oy - 1.5, 10, 3); } }
  if (h.recall > 0) {
    c.fillStyle = TEAM[team] + '44'; c.fillRect(x - 16, y - 90, 32, 100);
    c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - h.recall / RECALL_TIME)); c.stroke();
  }
  /* thanh máu + cấp */
  bar(c, x + 5, y - 41, 46, 6, h.hp / h.max, team === 0 ? '#5ee06a' : '#ff5d62', Math.round(h.max / 250));
  c.fillStyle = '#000d'; circle(c, x - 23, y - 38, 8.5); c.fill();
  c.strokeStyle = TEAM[team]; c.lineWidth = 1.5; circle(c, x - 23, y - 38, 8.5); c.stroke();
  c.fillStyle = '#fff'; c.font = '800 10px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(h.lv, x - 23, y - 37.5);
}

/* ---------- đạn, vùng chiêu ---------- */
function drawShot(c, s) {
  const { x, y } = s, dx = s.dx || 0, dy = s.dy || (s.dx ? 0 : -1);
  if (s.look === 'tower') { c.fillStyle = TEAM[s.team] + '66'; circle(c, x, y, 11); c.fill(); c.fillStyle = '#fff'; circle(c, x, y, 5); c.fill(); return; }
  if (s.look === 'minion') { c.fillStyle = TEAM[s.team]; circle(c, x, y, 3.6); c.fill(); return; }
  if (s.look === 'wave') {
    const a = Math.atan2(dy, dx);
    c.lineCap = 'round';
    c.strokeStyle = '#3fc6e8cc'; c.lineWidth = 18; c.beginPath(); c.arc(x - dx * 34, y - dy * 34, 56, a - 0.95, a + 0.95); c.stroke();
    c.strokeStyle = '#e4fbff'; c.lineWidth = 5; c.beginPath(); c.arc(x - dx * 28, y - dy * 28, 56, a - 0.9, a + 0.9); c.stroke();
    c.lineCap = 'butt';
    return;
  }
  if (s.look === 'bolt' || s.look === 'thuy') {
    const big = s.look === 'bolt' ? 1.6 : 1;
    c.fillStyle = '#3fc6e877'; circle(c, x - dx * 11 * big, y - dy * 11 * big, 4 * big); c.fill();
    c.fillStyle = '#62d9f7'; circle(c, x, y, 6 * big); c.fill();
    c.fillStyle = '#eafcff'; circle(c, x + dx * 2, y + dy * 2, 2.6 * big); c.fill();
    return;
  }
  const gold = s.look === 'arrow', len = gold ? 30 : 17;                  // mũi tên
  if (gold) { c.strokeStyle = '#ffd35a55'; c.lineWidth = 12; c.beginPath(); c.moveTo(x - dx * len * 1.7, y - dy * len * 1.7); c.lineTo(x, y); c.stroke(); }
  c.strokeStyle = gold ? '#ffd35a' : '#f4e3bd'; c.lineWidth = gold ? 4 : 2.6;
  c.beginPath(); c.moveTo(x - dx * len, y - dy * len); c.lineTo(x, y); c.stroke();
  c.fillStyle = gold ? '#fff3b0' : '#fff'; c.beginPath(); c.moveTo(x + dx * 7, y + dy * 7); c.lineTo(x - dy * 4.5, y + dx * 4.5); c.lineTo(x + dy * 4.5, y - dx * 4.5); c.fill();
}
function drawZone(c, z) {
  const k = 1 - z.t / z.max;
  c.fillStyle = TEAM[z.team] + '22'; circle(c, z.x, z.y, z.r); c.fill();
  c.fillStyle = '#3fc6e866'; circle(c, z.x, z.y, z.r * k); c.fill();
  c.strokeStyle = TEAM[z.team]; c.lineWidth = 2.5; circle(c, z.x, z.y, z.r); c.stroke();
}
function drawFire(c, h, now) {
  const a = Math.atan2(h.face.y, h.face.x), half = Math.acos(FIRE.cos);
  const g = c.createRadialGradient(h.x, h.y, 10, h.x, h.y, FIRE.range);
  g.addColorStop(0, '#fff3a0ee'); g.addColorStop(0.45, '#ff9a2ecc'); g.addColorStop(1, '#e5301a00');
  c.fillStyle = g; c.beginPath(); c.moveTo(h.x, h.y); c.arc(h.x, h.y, FIRE.range, a - half, a + half); c.fill();
  for (let i = 0; i < 16; i++) {
    const k = (now * 2.6 + i * 0.137) % 1, aa = a + Math.sin(i * 7.3 + now * 9) * half * 0.8, rr = 20 + k * (FIRE.range - 30);
    c.fillStyle = k < 0.5 ? '#ffd84acc' : '#ff6a1f99'; circle(c, h.x + Math.cos(aa) * rr, h.y + Math.sin(aa) * rr, 3 + k * 6); c.fill();
  }
}

/* ---------- hiệu ứng ngắn ---------- */
export function addFx(list, e, now) {
  const add = (o) => list.push({ t0: now, ...o });
  if (e.k === 'dmg') {
    if (e.by !== 0 && !(e.team === 0 && e.on === 'hero')) return;            // chỉ hiện số sát thương liên quan tới mình
    add({ type: 'num', x: e.x + (Math.random() - 0.5) * 16, y: e.y - 16, v: e.v, col: e.team === 0 ? '#ff8a8a' : e.on === 'hero' ? '#ffd84a' : '#fff', dur: 0.7, size: e.on === 'hero' ? 17 : 13 });
  } else if (e.k === 'swing') add({ type: 'swing', x: e.x, y: e.y, a: Math.atan2(e.ty - e.y, e.tx - e.x), dur: 0.18 });
  else if (e.k === 'spin') add({ type: 'spin', x: e.x, y: e.y, r: e.r, dur: 0.4 });
  else if (e.k === 'music') add({ type: 'music', x: e.x, y: e.y, r: e.r, dur: 0.9 });
  else if (e.k === 'flood') add({ type: 'flood', x: e.x, y: e.y, r: e.r, dur: 0.6 });
  else if (e.k === 'splash') add({ type: 'ring', x: e.x, y: e.y, r: 26, col: '#8fe9ff', dur: 0.25 });
  else if (e.k === 'pop') add({ type: 'ring', x: e.x, y: e.y, r: 18, col: TEAM[e.team], dur: 0.3 });
  else if (e.k === 'kill') add({ type: 'ring', x: e.x, y: e.y, r: 60, col: '#fff', dur: 0.6 });
  else if (e.k === 'tower') add({ type: 'ring', x: e.x, y: e.y, r: 110, col: '#ffb347', dur: 0.9 });
  else if (e.k === 'level') add({ type: 'ring', x: e.x, y: e.y, r: 42, col: '#ffe27a', dur: 0.6 });
}
function drawFx(c, list, now) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i], k = (now - f.t0) / f.dur;
    if (k >= 1) { list.splice(i, 1); continue; }
    c.globalAlpha = 1 - k * k;
    if (f.type === 'num') {
      c.font = `800 ${f.size}px system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 3; c.strokeStyle = '#000c'; c.strokeText(f.v, f.x, f.y - k * 24); c.fillStyle = f.col; c.fillText(f.v, f.x, f.y - k * 24);
    } else if (f.type === 'swing') {
      c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.arc(f.x, f.y, 44, f.a - 0.9 + k, f.a + 0.3 + k); c.stroke();
    } else if (f.type === 'spin') {
      c.strokeStyle = '#8bd44a'; c.lineWidth = 9;
      for (let j = 0; j < 3; j++) { const a = k * 9 + (j * TAU) / 3; c.beginPath(); c.arc(f.x, f.y, f.r * (0.6 + k * 0.4), a, a + 1.4); c.stroke(); }
    } else if (f.type === 'music') {
      c.strokeStyle = '#ffd35a'; c.lineWidth = 3;
      for (let j = 0; j < 3; j++) { const kk = Math.min(1, k * 1.4 + j * 0.12); circle(c, f.x, f.y, f.r * kk); c.stroke(); }
      c.fillStyle = '#fff3b0'; c.font = '20px system-ui,sans-serif'; c.textAlign = 'center';
      for (let j = 0; j < 7; j++) { const a = (j * TAU) / 7 + k * 2; c.fillText('♪', f.x + Math.cos(a) * f.r * k, f.y + Math.sin(a) * f.r * k); }
    } else if (f.type === 'flood') {
      c.fillStyle = '#4fd0f0aa'; circle(c, f.x, f.y, f.r); c.fill();
      c.strokeStyle = '#eafcff'; c.lineWidth = 6; circle(c, f.x, f.y, f.r * (0.4 + k * 0.8)); c.stroke();
    } else {
      c.strokeStyle = f.col; c.lineWidth = 4 * (1 - k) + 1; circle(c, f.x, f.y, f.r * (0.3 + k * 0.7)); c.stroke();
    }
    c.globalAlpha = 1;
  }
}

/* đường ngắm khi đang giữ / kéo nút chiêu */
function drawAim(c, m, h, aim) {
  const sk = HEROES[h.key].skills[aim.slot];
  let dir = h.face, k = 1;
  if (aim.manual) { const l = Math.hypot(aim.dx, aim.dy) || 1; dir = { x: aim.dx / l, y: aim.dy / l }; k = aim.dist; }
  c.fillStyle = '#ffffff24'; c.strokeStyle = '#ffffffaa'; c.lineWidth = 2;
  if (sk.aim === 'self') { if (sk.range) { circle(c, h.x, h.y, sk.range); c.fill(); c.stroke(); } return; }
  circle(c, h.x, h.y, sk.range); c.stroke();
  if (!aim.manual) return;                                  // chưa kéo: thả ra sẽ tự nhắm
  if (sk.aim === 'point') { circle(c, h.x + dir.x * sk.range * k, h.y + dir.y * sk.range * k, sk.radius); c.fill(); c.stroke(); return; }
  const a = Math.atan2(dir.y, dir.x);
  if (sk.cone) { const half = Math.acos(FIRE.cos); c.beginPath(); c.moveTo(h.x, h.y); c.arc(h.x, h.y, sk.range, a - half, a + half); c.closePath(); c.fill(); c.stroke(); return; }
  c.save(); c.translate(h.x, h.y); c.rotate(a);
  c.fillRect(0, -sk.width, sk.range, sk.width * 2); c.strokeRect(0, -sk.width, sk.range, sk.width * 2);
  c.restore();
}

/* ---------- vẽ cả khung hình ---------- */
export function draw(c, view, m, fx, aim, now) {
  const k = view.s * view.dpr;
  if (!view.bg) view.bg = makeBg(Math.min(2, k));
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#1f3b26'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.setTransform(k, 0, 0, k, -view.camX * k, -view.camY * k);
  c.drawImage(view.bg, 0, 0, MAP.w, MAP.h);
  const top = view.camY - 120, bottom = view.camY + view.vh + 120, seen = (u) => u.y > top && u.y < bottom;
  const me = m.heroes[0];
  for (const tw of m.towers) {                                             // vòng tầm bắn của trụ địch khi tới gần
    if (tw.team === me.team || tw.hp <= 0 || me.dead || dist(me, tw) > tw.range + 90) continue;
    c.strokeStyle = tw.target === me ? '#ff3b3b' : '#ff9d9d88'; c.lineWidth = tw.target === me ? 4 : 2; c.setLineDash([10, 8]);
    circle(c, tw.x, tw.y, tw.range + me.r); c.stroke(); c.setLineDash([]);
  }
  for (const z of m.zones) drawZone(c, z);
  for (const h of m.heroes) if (!h.dead && h.fire) drawFire(c, h, now);
  if (aim && !me.dead) drawAim(c, m, me, aim);
  const items = [...m.towers, ...m.bases, ...m.minions, ...m.heroes.filter(alive)].filter(seen).sort((a, b) => a.y - b.y);
  for (const u of items) {
    if (u.kind === 'tower') drawTower(c, u, now);
    else if (u.kind === 'base') { if (u.hp > 0) drawBase(c, u, m.towers[u.team].hp > 0, now); }
    else if (u.kind === 'minion') drawMinion(c, u);
    else drawHero(c, u, now);
  }
  for (const s of m.shots) if (seen(s)) drawShot(c, s);
  drawFx(c, fx, now);
  /* mũi tên chỉ hướng máy khi nó ở ngoài màn hình */
  const foe = m.heroes[1];
  if (!foe.dead && (foe.y < view.camY + 40 || foe.y > view.camY + view.vh - 40)) {
    const up = foe.y < view.camY + 40, x = Math.max(30, Math.min(MAP.w - 30, foe.x)), y = up ? view.camY + 90 / view.s : view.camY + view.vh - 220 / view.s;
    c.fillStyle = TEAM[1]; c.beginPath(); c.moveTo(x, y + (up ? -12 : 12)); c.lineTo(x - 10, y + (up ? 4 : -4)); c.lineTo(x + 10, y + (up ? 4 : -4)); c.fill();
  }
}
