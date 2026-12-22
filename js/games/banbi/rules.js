/* Luật và vật lý Bắn bi. Chỉ dùng + - * / sqrt nên máy nào tính cũng ra cùng kết quả. */
export const W = 300, H = 420, R = 9, CX = 150, CY = 140, RING = 80, LINE = 340, MAXV = 7;
const DRAG = 0.05;
export const newBalls = () => [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30], [22, 22], [-22, 22], [22, -22], [-22, -22]].map(([x, y]) => [CX + x, CY + y]);

export function simulate(balls, x, vx, vy) {
  const m = balls.map((b) => b && { x: b[0], y: b[1], u: 0, v: 0 });
  m.push({ x, y: LINE, u: vx, v: vy });
  const live = m.filter(Boolean), frames = [];
  for (let n = 0, moving = true; moving && n < 600; n++) {
    moving = false;
    for (const a of live) {
      const s = Math.sqrt(a.u * a.u + a.v * a.v);
      if (!s) continue;
      moving = true; a.x += a.u; a.y += a.v;
      if (a.x < R || a.x > W - R) { a.u *= -0.7; a.x = Math.min(W - R, Math.max(R, a.x)); }
      if (a.y < R || a.y > H - R) { a.v *= -0.7; a.y = Math.min(H - R, Math.max(R, a.y)); }
      const k = Math.max(0, s - DRAG) / s; a.u *= k; a.v *= k;
    }
    live.forEach((a, i) => live.slice(i + 1).forEach((b) => {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy);
      if (!d || d >= 2 * R) return;
      const nx = dx / d, ny = dy / d, o = (2 * R - d) / 2, p = ((a.u - b.u) * nx + (a.v - b.v) * ny) * 0.97;
      a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
      if (p > 0) { a.u -= p * nx; a.v -= p * ny; b.u += p * nx; b.v += p * ny; moving = true; }
    }));
    frames.push(m.map((a) => a && [a.x, a.y]));
  }
  const out = [];
  const end = m.slice(0, -1).map((a, i) => {
    if (!a) return null;
    if ((a.x - CX) ** 2 + (a.y - CY) ** 2 > RING * RING) { out.push(i); return null; }
    return [a.x, a.y];
  });
  return { frames, balls: end, out };
}

/* Máy: thử vài hướng, chọn cú ăn được nhiều bi nhất rồi cộng thêm sai số */
export function botShot(balls, level) {
  let best = null, top = -1;
  for (const x of [70, 150, 230]) for (const b of balls) if (b) for (const sp of [4.5, 5.5, 6.5]) {
    const dx = b[0] - x, dy = b[1] - LINE, d = Math.sqrt(dx * dx + dy * dy);
    const s = { x, vx: (dx / d) * sp, vy: (dy / d) * sp }, n = simulate(balls, x, s.vx, s.vy).out.length + Math.random() / 2;
    if (n > top) { top = n; best = s; }
  }
  const err = level === 'easy' ? 1.6 : 0.6;
  best.vx += (Math.random() - 0.5) * err;
  return best;
}
