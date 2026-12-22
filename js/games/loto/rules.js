/* Luật Lô tô (hàm thuần, dễ kiểm thử) */
import { shuffle } from '../../core/util.js';

/* Số người tối đa trong một phòng Lô tô (tính cả chủ phòng và máy) */
export const MAX_PLAYERS = 30;

/* =====================================================================
   Luật Lô tô (hàm thuần, dễ kiểm thử)
   Mỗi tờ: 3 hàng x 9 cột, mỗi hàng đúng 5 số, mỗi cột có 1–3 số.
   Cột 0: 1–9, cột 1: 10–19, ..., cột 8: 80–90.
   ===================================================================== */
export function genTicket(used) {
  used = used || new Set();
  for (;;) {
    const counts = Array(9).fill(1);
    let rest = 6;
    while (rest > 0) {
      const c = Math.floor(Math.random() * 9);
      if (counts[c] < 3) { counts[c]++; rest--; }
    }
    const grid = Array.from({ length: 3 }, () => Array(9).fill(false));
    for (let c = 0; c < 9; c++) {
      shuffle([0, 1, 2]).slice(0, counts[c]).forEach((r) => { grid[r][c] = true; });
    }
    if (!grid.every((row) => row.filter(Boolean).length === 5)) continue;
    const t = grid.map((r) => r.map(() => null));
    const picked = [];
    let ok = true;
    for (let c = 0; c < 9 && ok; c++) {
      const lo = c === 0 ? 1 : c * 10;
      const hi = c === 8 ? 90 : c * 10 + 9;
      const pool = [];
      for (let n = lo; n <= hi; n++) if (!used.has(n)) pool.push(n);   // bỏ số đã nằm ở tờ khác
      if (pool.length < counts[c]) { ok = false; break; }
      const picks = shuffle(pool).slice(0, counts[c]).sort((a, b) => a - b);
      let k = 0;
      for (let r = 0; r < 3; r++) if (grid[r][c]) t[r][c] = picks[k++];
      picked.push(...picks);
    }
    if (!ok) continue;
    picked.forEach((n) => used.add(n));
    return t;
  }
}
// Bộ tờ của một người: mỗi cột dọc (qua tất cả các tờ) không có số nào trùng nhau
export function genTickets(k) {
  const used = new Set();
  const cnt = Math.max(1, Math.min(3, k | 0));
  return Array.from({ length: cnt }, () => genTicket(used));
}
export function validClaim(row, calledList) {
  const called = new Set(calledList);
  return Array.isArray(row) && row.length === 5 && new Set(row).size === 5 &&
    row.every((n) => Number.isInteger(n) && n >= 1 && n <= 90 && called.has(n));
}
/* Chủ phòng kiểm tra kinh: tìm hàng đã đủ 5 số đã hô trong bộ tờ chủ phòng đã chia cho người đó.
   pref = { ti, r } (tờ thứ ti, hàng r) được ưu tiên nếu hợp lệ; không thì lấy hàng đủ đầu tiên.
   Trả về { ti, r, row } hoặc null (kinh nhầm). Không bao giờ nhận hàng số do máy khách tự đưa lên. */
export function findClaim(tickets, calledList, pref) {
  if (!Array.isArray(tickets)) return null;
  const called = new Set(calledList);
  const full = (ti, r) => {
    const t = tickets[ti];
    if (!Array.isArray(t) || !Array.isArray(t[r])) return null;
    const row = t[r].filter((n) => n !== null);
    return row.length === 5 && row.every((n) => called.has(n)) ? { ti, r, row } : null;
  };
  if (pref && Number.isInteger(pref.ti) && Number.isInteger(pref.r)) { const f = full(pref.ti, pref.r); if (f) return f; }
  for (let ti = 0; ti < tickets.length; ti++) for (let r = 0; r < 3; r++) { const f = full(ti, r); if (f) return f; }
  return null;
}
/* Cho máy: hàng đầu tiên của bộ tờ đủ 5 số ở lần hô thứ mấy (0 = số hô đầu tiên). -1 nếu chưa hàng nào đủ. */
export function doneAt(tickets, calledList) {
  if (!Array.isArray(tickets)) return -1;
  const pos = new Map();
  calledList.forEach((n, i) => { if (!pos.has(n)) pos.set(n, i); });
  let best = -1;
  for (const t of tickets) {
    if (!Array.isArray(t)) continue;
    for (const row of t) {
      if (!Array.isArray(row)) continue;
      const nums = row.filter((n) => n !== null);
      if (nums.length !== 5 || !nums.every((n) => pos.has(n))) continue;
      const at = Math.max(...nums.map((n) => pos.get(n)));
      if (best < 0 || at < best) best = at;
    }
  }
  return best;
}

/* Tờ gửi kèm khi kinh để mọi người xem: 3 hàng x 9 ô, ô trống là null, mỗi hàng đúng 5 số, không trùng số. */
export function validTicket(t) {
  if (!Array.isArray(t) || t.length !== 3) return false;
  const seen = new Set();
  for (const row of t) {
    if (!Array.isArray(row) || row.length !== 9) return false;
    let k = 0;
    for (const n of row) {
      if (n === null) continue;
      if (!Number.isInteger(n) || n < 1 || n > 90 || seen.has(n)) return false;
      seen.add(n); k++;
    }
    if (k !== 5) return false;
  }
  return true;
}
