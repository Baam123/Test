/* Bộ óc của máy khi chơi Cá ngựa (hàm thuần).
   'easy'   — 35% chọn bừa, còn lại ưu tiên đá quân, ra quân, đi xa.
   'normal' — chấm điểm từng nước: tiến xa, đá được ngựa đối thủ, vào đường đích an toàn,
              trừ điểm nếu ngựa vừa đi có thể bị đá (tính xác suất theo tổng hai xúc xắc),
              cộng điểm nếu nước đi giúp ngựa thoát khỏi chỗ đang bị đe doạ.
   Không ai được nhảy ngựa: ngựa nào (kể cả cùng màu với kẻ đuổi) nằm giữa đường thì chặn, kẻ đuổi phía sau không thể đá qua nó.
   active = mảng 4 giá trị true/false: ghế nào có người ngồi (ghế trống không phải đối thủ, không có ai ra quân hay đá mình). */
import { applyMove, clonePos, GOAL, isWin, LANE0, legalMoves, RING_LEN, ringIndex, SEATS } from './rules.js';

const P_SUM = (s) => (s < 2 || s > 12 ? 0 : (6 - Math.abs(s - 7)) / 36);   // xác suất hai xúc xắc cộng ra s
const P_SPECIAL = 8 / 36;                                                    // xác suất ra số đặc biệt (để ra quân)
const ALL = [true, true, true, true];

/* ô vòng nào có ngựa của ghế nào: mảng 56 phần tử, mỗi phần tử là bitmask ghế (bit s = có ngựa ghế s) */
function occupancy(pos) {
  const o = new Array(RING_LEN).fill(0);
  for (let s = 0; s < SEATS; s++) for (let h = 0; h < 4; h++) { const q = pos[s][h]; if (q >= 0 && q < RING_LEN) o[ringIndex(s, q)] |= 1 << s; }
  return o;
}

/* Khả năng ngựa của ghế seat đứng ở vị trí p (trên vòng) bị đá ở lượt tới của đối thủ */
export function risk(pos, seat, p, active = ALL) {
  if (p < 0 || p >= RING_LEN) return 0;
  const r = ringIndex(seat, p), occ = occupancy(pos);
  let miss = 1;
  for (let s = 0; s < SEATS; s++) {
    if (s === seat || !active[s]) continue;
    let stable = false;
    for (let h = 0; h < 4; h++) {
      const q = pos[s][h];
      if (q < 0) { stable = true; continue; }
      if (q >= RING_LEN) continue;
      const d = (r - ringIndex(s, q) + RING_LEN) % RING_LEN;
      if (d < 2 || d > 12 || q + d >= RING_LEN) continue;
      let blocked = false;                                                      // có ngựa nào (bất kỳ màu) nằm giữa đường?
      for (let k = 1; k < d && !blocked; k++) if (occ[(ringIndex(s, q) + k) % RING_LEN]) blocked = true;
      if (!blocked) miss *= 1 - P_SUM(d);
    }
    if (stable && r === ringIndex(s, 0)) miss *= 1 - P_SPECIAL;               // đối thủ ra quân đúng ô này
  }
  return 1 - miss;
}

function score(pos, seat, mv, rnd, active) {
  const c = clonePos(pos), r = applyMove(c, seat, mv);
  if (isWin(c, seat)) return 1000;
  let s = mv.kind === 'exit' ? 9 : mv.to - mv.from;
  for (const k of r.caps) s += k.at + 11;                                      // đá ngựa đối thủ: họ mất cả quãng đường và phải ra quân lại
  if (mv.to >= LANE0 && mv.from < LANE0) s += 7;                               // vào đường đích là an toàn
  if (mv.to >= GOAL[0]) s += 4;
  const before = mv.from >= 0 ? risk(pos, seat, mv.from, active) * (mv.from + 8) : 0;
  const after = risk(c, seat, mv.to, active) * (mv.to + 8);
  s += before - after;
  return s + rnd() * 0.4;
}

export function chooseMove(pos, seat, dice, level = 'normal', rnd = Math.random, active = ALL) {
  const ms = legalMoves(pos, seat, dice);
  if (!ms.length) return null;
  if (ms.length === 1) return ms[0];
  if (level === 'easy') {
    if (rnd() < 0.35) return ms[Math.floor(rnd() * ms.length)];
    let best = ms[0], bv = -Infinity;
    for (const m of ms) {
      const c = clonePos(pos), r = applyMove(c, seat, m);
      const v = r.caps.length * 20 + (m.kind === 'exit' ? 12 : m.to - m.from) + (m.to >= LANE0 ? 5 : 0) + rnd() * 6;
      if (v > bv) { bv = v; best = m; }
    }
    return best;
  }
  let best = ms[0], bv = -Infinity;
  for (const m of ms) { const v = score(pos, seat, m, rnd, active); if (v > bv) { bv = v; best = m; } }
  return best;
}
