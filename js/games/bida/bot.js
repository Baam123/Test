/* Bộ óc của máy khi chơi Bi-a (hàm thuần).
   Máy sinh ra nhiều cú "nhắm bi đích vào lỗ" (bi đích × 6 lỗ × vài mức lực), xếp hạng sơ bộ bằng hình học (góc cắt, độ xa),
   rồi chạy thử bằng chính bộ vật lý + luật thật và chấm điểm kết quả: thắng, bỏ bi xuống, được đánh tiếp, tránh lỗi,
   và (nếu mất lượt) hạn chế thế dễ cho đối thủ. Cú chọn xong mới thêm sai số tay để máy không đánh "hoàn hảo":
   'easy' sai nhiều và đôi khi chọn bừa trong số cú khá, 'normal' sai ít. */
import { aimLine, canPlace, D, HEAD_X, POCKETS, R, VMAX, VMIN, W } from './physics.js';
import { ballsOn, legalFirst, playShot } from './rules.js';

const FRIC = 85, FRIC_CUE = 105;                         // bi trượt rồi lăn: quãng đường của bi đích như ma sát 85, bi cái đi chặng đầu (đang trượt) hơi chậm nhanh hơn
const isIn = (k, g) => (g === 's' ? k >= 1 && k <= 7 : g === 't' ? k >= 9 && k <= 15 : false);

/* lực (0..1) vừa đủ để bi đích lăn tới lỗ, sau khi bi cái đã đi một quãng và va chạm lệch góc */
function needPw(distCue, distObj, cutCos) {
  const vObj = Math.sqrt(2 * FRIC * distObj) * 1.12 + 30;
  const vImp = vObj / Math.max(0.4, cutCos);
  const v0 = Math.sqrt(vImp * vImp + 2 * FRIC_CUE * distCue);
  return Math.min(1, Math.max(0.1, (v0 - VMIN) / (VMAX - VMIN)));
}

/* các cú ứng viên cho một vị trí bi cái */
function potShots(pos, cue, targets, out, hand) {
  const tmp = pos.slice(); tmp[0] = cue;
  for (const t of targets) {
    const tp = pos[t]; if (!tp) continue;
    for (let q = 0; q < 6; q++) {
      const P = POCKETS[q];
      let ux = P[0] - tp[0], uy = P[1] - tp[1]; const dp = Math.sqrt(ux * ux + uy * uy); if (dp < 1) continue;
      ux /= dp; uy /= dp;
      const gx = tp[0] - ux * D, gy = tp[1] - uy * D;                            // chỗ bi cái phải tới để đẩy bi đích về phía lỗ
      let dx = gx - cue[0], dy = gy - cue[1]; const dc = Math.sqrt(dx * dx + dy * dy); if (dc < 1) continue;
      dx /= dc; dy /= dc;
      const cutCos = dx * ux + dy * uy;
      if (cutCos < 0.22) continue;                                               // cắt quá mỏng
      const a = aimLine(tmp, dx, dy);
      if (!a || a.hit !== t) continue;                                           // đường tới bi đích bị bi khác chắn
      const cost = (1 - cutCos) * 90 + dc * 0.05 + dp * 0.12;
      const pw = needPw(dc, dp, cutCos);
      for (const m of [1, 1.3]) out.push({ inp: { dx, dy, pw: Math.min(1, pw * m) }, cue, cost: cost + (m > 1 ? 4 : 0), hand });
    }
  }
}
/* nhắm thẳng vào bi hợp lệ gần nhất: cú "an toàn" để không phạm lỗi khi không có đường xuống bi */
function safeShots(pos, cue, targets, out, hand) {
  const tmp = pos.slice(); tmp[0] = cue;
  for (const t of targets) {
    const tp = pos[t]; if (!tp) continue;
    let dx = tp[0] - cue[0], dy = tp[1] - cue[1]; const dc = Math.sqrt(dx * dx + dy * dy); if (dc < 1) continue;
    dx /= dc; dy /= dc;
    const a = aimLine(tmp, dx, dy); if (!a || a.hit !== t) continue;
    for (const pw of [0.3, 0.5]) out.push({ inp: { dx, dy, pw }, cue, cost: 400 + dc * 0.1, hand });
  }
}

/* số đường bắn "thẳng vào lỗ" đang có cho một bên (đo độ thoáng của thế bi) */
function openShots(pos, targets) {
  const c = pos[0]; if (!c) return 0;
  let n = 0;
  for (const t of targets) {
    const tp = pos[t]; if (!tp) continue;
    for (let q = 0; q < 6; q++) {
      const P = POCKETS[q]; let ux = P[0] - tp[0], uy = P[1] - tp[1]; const dp = Math.sqrt(ux * ux + uy * uy); if (dp < 1) continue;
      ux /= dp; uy /= dp;
      let dx = tp[0] - ux * D - c[0], dy = tp[1] - uy * D - c[1]; const dc = Math.sqrt(dx * dx + dy * dy); if (dc < 1) continue;
      dx /= dc; dy /= dc;
      if (dx * ux + dy * uy < 0.3) continue;
      const a = aimLine(pos, dx, dy);
      if (a && a.hit === t) n++;
    }
  }
  return n;
}

function scoreShot(bi, next, seat) {
  const r = next.res;
  if (next.over) return next.winner === seat ? 100000 : -100000;
  if (r.rerack) return 0;
  const g = bi.group[seat], opp = 1 - seat;
  let own = 0, other = 0;
  for (const k of r.potted) {
    if (bi.mode === '9') own++;
    else if (!g) own++;
    else if (isIn(k, g)) own++; else other++;
  }
  let s = own * 100 - other * 90;
  if (r.foul.length) return s - 400;
  if (r.cont) return s + 40 + 5 * openShots(next.pos, legalFirst(next, seat));
  return s - 5 * openShots(next.pos, legalFirst(next, opp));
}

const gauss = (rnd) => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) / 0.7071; };   // xấp xỉ phân phối chuẩn, độ lệch ≈ 1

/* Thêm sai số tay vào cú đã chọn */
function withError(inp, level, rnd) {
  const sigma = level === 'easy' ? 0.05 : 0.018;                     // radian: ≈ 2,9° / 1°
  const a = Math.atan2(inp.dy, inp.dx) + gauss(rnd) * sigma;
  const pw = Math.min(1, Math.max(0.05, inp.pw * (1 + gauss(rnd) * (level === 'easy' ? 0.12 : 0.05))));
  const out = { dx: Math.cos(a), dy: Math.sin(a), pw };
  if (inp.cx != null) { out.cx = inp.cx; out.cy = inp.cy; }
  return out;
}

export function chooseShot(bi, level = 'normal', rnd = Math.random) {
  const seat = bi.turn, pos = bi.pos;
  /* cú phá bi: đặt bi cái sau đường đầu bàn rồi đánh mạnh vào đầu tam giác */
  if (bi.brk) {
    let apex = null;
    for (const k of ballsOn(bi)) if (!apex || pos[k][0] < pos[apex][0]) apex = k;
    const ap = pos[apex], spots = [[HEAD_X, W / 2], [HEAD_X - 12, W / 2 - 14], [HEAD_X - 12, W / 2 + 14], [R + 14, W / 2]];
    let best = null, bv = -Infinity;
    for (const c of spots) {
      if (!canPlace(pos, c[0], c[1], 'kitchen')) continue;
      for (const pw of [0.8, 0.92, 1]) {
        const dx = ap[0] - c[0], dy = ap[1] - c[1], inp = { dx, dy, pw, cx: c[0], cy: c[1] };
        const res = playShot(bi, inp); if (res.err) continue;
        const v = scoreShot(bi, res.next, seat) + rnd() * 3;
        if (v > bv) { bv = v; best = inp; }
      }
    }
    if (!best) best = { dx: 1, dy: 0, pw: 0.9, cx: pos[0][0], cy: pos[0][1] };
    return withError(best, level === 'easy' ? 'easy' : 'normal', rnd);
  }

  const targets = legalFirst(bi, seat);
  const cands = [];
  const hand = !!bi.hand;
  if (!hand) {
    potShots(pos, pos[0], targets, cands, false);
    safeShots(pos, pos[0], targets, cands, false);
  } else {
    /* cầm bi cái: thử đặt bi cái thẳng hàng sau từng cặp (bi đích, lỗ) ở hai khoảng cách, cộng với chỗ bi cái đang nằm */
    for (const t of targets) {
      const tp = pos[t]; if (!tp) continue;
      for (let q = 0; q < 6; q++) {
        const P = POCKETS[q]; let ux = P[0] - tp[0], uy = P[1] - tp[1]; const dp = Math.sqrt(ux * ux + uy * uy); if (dp < 1) continue;
        ux /= dp; uy /= dp;
        for (const back of [28, 65]) {
          const cx = tp[0] - ux * (D + back), cy = tp[1] - uy * (D + back);
          if (!canPlace(pos, cx, cy, 'any')) continue;
          potShots(pos, [cx, cy], [t], cands, true);
        }
      }
    }
    potShots(pos, pos[0], targets, cands, false);
    safeShots(pos, pos[0], targets, cands, false);
  }
  if (!cands.length) {                                                     // bị chặn hết: đánh bừa vào bi hợp lệ để khỏi đứng im
    const t = targets[0], tp = t ? pos[t] : null;
    const dx = tp ? tp[0] - pos[0][0] : 1, dy = tp ? tp[1] - pos[0][1] : 0;
    const inp = { dx, dy, pw: 0.4 }; if (hand) { inp.cx = pos[0][0]; inp.cy = pos[0][1]; }
    return withError(inp, level, rnd);
  }
  cands.sort((a, b) => a.cost - b.cost);
  const N = level === 'easy' ? 10 : 26;
  const sims = [];
  for (const c of cands.slice(0, N)) {
    const inp = { dx: c.inp.dx, dy: c.inp.dy, pw: c.inp.pw };
    if (hand) { inp.cx = c.cue[0]; inp.cy = c.cue[1]; }
    const res = playShot(bi, inp); if (res.err) continue;
    sims.push({ inp, v: scoreShot(bi, res.next, seat) + rnd() * 2 });
  }
  if (!sims.length) return withError({ dx: cands[0].inp.dx, dy: cands[0].inp.dy, pw: 0.4 }, level, rnd);
  sims.sort((a, b) => b.v - a.v);
  let pick = sims[0];
  if (level === 'easy' && rnd() < 0.3) pick = sims[Math.floor(rnd() * Math.min(4, sims.length))];
  return withError(pick.inp, level, rnd);
}
