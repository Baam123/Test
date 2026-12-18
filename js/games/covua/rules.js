/* Luật Cờ vua (hàm thuần, không đụng tới giao diện hay mạng).

   Bàn cờ 64 ô, chỉ số ô = hàng*8 + cột. Hàng 0 là hàng 8 (phía quân đen), cột 0 là cột a.
   Quân: chữ HOA là trắng (P N B R Q K), chữ thường là đen (p n b r q k), '.' là ô trống.
   pos = { b:[64], turn:'w'|'b', castle:số (1=K 2=Q 4=k 8=q), ep:ô bắt tốt qua đường hoặc -1, half, full, ks:[ô vua trắng, ô vua đen] } */

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const FILES = 'abcdefgh';
export const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));
export const sqIndex = (s) => (8 - Number(s[1])) * 8 + FILES.indexOf(s[0]);
export const colorOf = (c) => (c === '.' ? '' : c < 'a' ? 'w' : 'b');
export const other = (t) => (t === 'w' ? 'b' : 'w');

/* cờ của nước đi */
export const NORMAL = 0, DOUBLE = 1, EP = 2, CASTLE_K = 3, CASTLE_Q = 4;

/* ---- bảng tia / ô nhảy dựng sẵn ---- */
const RAY = [], KNIGHT = [], KING = [];
{
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];   // 4 hướng thẳng rồi 4 hướng chéo
  const kn = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  for (let s = 0; s < 64; s++) {
    const r = s >> 3, c = s & 7;
    RAY[s] = dirs.map(([dr, dc]) => { const a = []; for (let y = r + dr, x = c + dc; y >= 0 && y < 8 && x >= 0 && x < 8; y += dr, x += dc) a.push(y * 8 + x); return a; });
    KNIGHT[s] = kn.map(([dr, dc]) => [r + dr, c + dc]).filter(([y, x]) => y >= 0 && y < 8 && x >= 0 && x < 8).map(([y, x]) => y * 8 + x);
    KING[s] = dirs.map(([dr, dc]) => [r + dr, c + dc]).filter(([y, x]) => y >= 0 && y < 8 && x >= 0 && x < 8).map(([y, x]) => y * 8 + x);
  }
}
const CMASK = new Array(64).fill(15);
CMASK[60] = 15 & ~3; CMASK[63] = 15 & ~1; CMASK[56] = 15 & ~2;
CMASK[4] = 15 & ~12; CMASK[7] = 15 & ~4; CMASK[0] = 15 & ~8;

/* ---- FEN ---- */
export function parseFEN(fen) {
  const [placement, turn = 'w', cast = '-', ep = '-', half = '0', full = '1'] = fen.trim().split(/\s+/);
  const b = [], ks = [-1, -1];
  for (const ch of placement) {
    if (ch === '/') continue;
    if (ch >= '1' && ch <= '8') for (let i = 0; i < Number(ch); i++) b.push('.');
    else { if (ch === 'K') ks[0] = b.length; if (ch === 'k') ks[1] = b.length; b.push(ch); }
  }
  let castle = 0;
  if (cast.includes('K')) castle |= 1; if (cast.includes('Q')) castle |= 2; if (cast.includes('k')) castle |= 4; if (cast.includes('q')) castle |= 8;
  return { b, turn, castle, ep: ep === '-' ? -1 : sqIndex(ep), half: Number(half), full: Number(full), ks };
}
export function toFEN(pos) {
  let s = '';
  for (let r = 0; r < 8; r++) {
    let n = 0;
    for (let c = 0; c < 8; c++) { const p = pos.b[r * 8 + c]; if (p === '.') n++; else { if (n) { s += n; n = 0; } s += p; } }
    if (n) s += n;
    if (r < 7) s += '/';
  }
  const cs = (pos.castle & 1 ? 'K' : '') + (pos.castle & 2 ? 'Q' : '') + (pos.castle & 4 ? 'k' : '') + (pos.castle & 8 ? 'q' : '');
  return s + ' ' + pos.turn + ' ' + (cs || '-') + ' ' + (pos.ep < 0 ? '-' : sqName(pos.ep)) + ' ' + pos.half + ' ' + pos.full;
}
export const startPos = () => parseFEN(START_FEN);
export const clonePos = (p) => ({ b: p.b.slice(), turn: p.turn, castle: p.castle, ep: p.ep, half: p.half, full: p.full, ks: p.ks.slice() });

/* ---- ô có bị bên 'by' chiếu không ---- */
export function attacked(b, sq, by) {
  const r = sq >> 3, c = sq & 7;
  if (by === 'w') {
    if (r < 7) { if (c > 0 && b[sq + 7] === 'P') return true; if (c < 7 && b[sq + 9] === 'P') return true; }
  } else if (r > 0) { if (c > 0 && b[sq - 9] === 'p') return true; if (c < 7 && b[sq - 7] === 'p') return true; }
  const N = by === 'w' ? 'N' : 'n', K = by === 'w' ? 'K' : 'k', Rk = by === 'w' ? 'R' : 'r', B = by === 'w' ? 'B' : 'b', Q = by === 'w' ? 'Q' : 'q';
  for (const t of KNIGHT[sq]) if (b[t] === N) return true;
  for (const t of KING[sq]) if (b[t] === K) return true;
  for (let d = 0; d < 8; d++) {
    const ray = RAY[sq][d], slider = d < 4 ? Rk : B;
    for (let i = 0; i < ray.length; i++) {
      const p = b[ray[i]];
      if (p === '.') continue;
      if (p === slider || p === Q) return true;
      break;
    }
  }
  return false;
}
export const inCheck = (pos, color = pos.turn) => attacked(pos.b, pos.ks[color === 'w' ? 0 : 1], other(color));

/* ---- sinh nước đi (chưa loại nước để vua bị chiếu) ---- */
const PROMO = ['q', 'r', 'b', 'n'];
export function gen(pos, capturesOnly = false) {
  const out = [], b = pos.b, w = pos.turn === 'w';
  const add = (f, t, p, c, fl = NORMAL, pr = '') => out.push({ f, t, p, c, pr, fl });
  for (let s = 0; s < 64; s++) {
    const p = b[s];
    if (p === '.' || (p < 'a') !== w) continue;
    const r = s >> 3, col = s & 7, k = p.toLowerCase();
    if (k === 'p') {
      const dir = w ? -8 : 8, last = w ? 0 : 7, start = w ? 6 : 1, t1 = s + dir;
      if (b[t1] === '.') {
        if ((t1 >> 3) === last) { for (const pr of PROMO) add(s, t1, p, '.', NORMAL, pr); }
        else if (!capturesOnly) {
          add(s, t1, p, '.');
          if (r === start && b[t1 + dir] === '.') add(s, t1 + dir, p, '.', DOUBLE);
        }
      }
      for (const dc of [-1, 1]) {
        const x = col + dc; if (x < 0 || x > 7) continue;
        const t = t1 + dc;
        if (b[t] !== '.' && (b[t] < 'a') !== w) {
          if ((t >> 3) === last) { for (const pr of PROMO) add(s, t, p, b[t], NORMAL, pr); } else add(s, t, p, b[t]);
        } else if (t === pos.ep && b[t] === '.') add(s, t, p, w ? 'p' : 'P', EP);
      }
    } else if (k === 'n') {
      for (const t of KNIGHT[s]) { const q = b[t]; if (q === '.') { if (!capturesOnly) add(s, t, p, '.'); } else if ((q < 'a') !== w) add(s, t, p, q); }
    } else if (k === 'k') {
      for (const t of KING[s]) { const q = b[t]; if (q === '.') { if (!capturesOnly) add(s, t, p, '.'); } else if ((q < 'a') !== w) add(s, t, p, q); }
      if (!capturesOnly) {
        const home = w ? 60 : 4, opp = other(pos.turn);
        if (s === home && !attacked(b, s, opp)) {
          if ((pos.castle & (w ? 1 : 4)) && b[s + 1] === '.' && b[s + 2] === '.' && b[s + 3] === (w ? 'R' : 'r') && !attacked(b, s + 1, opp)) add(s, s + 2, p, '.', CASTLE_K);
          if ((pos.castle & (w ? 2 : 8)) && b[s - 1] === '.' && b[s - 2] === '.' && b[s - 3] === '.' && b[s - 4] === (w ? 'R' : 'r') && !attacked(b, s - 1, opp)) add(s, s - 2, p, '.', CASTLE_Q);
        }
      }
    } else {
      const from = k === 'b' ? 4 : 0, to = k === 'r' ? 4 : 8;
      for (let d = from; d < to; d++) {
        const ray = RAY[s][d];
        for (let i = 0; i < ray.length; i++) {
          const t = ray[i], q = b[t];
          if (q === '.') { if (!capturesOnly) add(s, t, p, '.'); continue; }
          if ((q < 'a') !== w) add(s, t, p, q);
          break;
        }
      }
    }
  }
  return out;
}

/* ---- đi / hoàn nước (sửa trực tiếp pos) ---- */
export function make(pos, m) {
  const u = { castle: pos.castle, ep: pos.ep, half: pos.half, full: pos.full, k0: pos.ks[0], k1: pos.ks[1] };
  const b = pos.b, w = pos.turn === 'w';
  b[m.f] = '.';
  b[m.t] = m.pr ? (w ? m.pr.toUpperCase() : m.pr) : m.p;
  if (m.fl === EP) b[w ? m.t + 8 : m.t - 8] = '.';
  else if (m.fl === CASTLE_K) { b[m.t - 1] = b[m.t + 1]; b[m.t + 1] = '.'; }
  else if (m.fl === CASTLE_Q) { b[m.t + 1] = b[m.t - 2]; b[m.t - 2] = '.'; }
  if (m.p === 'K') pos.ks[0] = m.t; else if (m.p === 'k') pos.ks[1] = m.t;
  pos.castle &= CMASK[m.f] & CMASK[m.t];
  pos.ep = m.fl === DOUBLE ? (m.f + m.t) >> 1 : -1;
  pos.half = (m.p === 'P' || m.p === 'p' || m.c !== '.') ? 0 : pos.half + 1;
  if (!w) pos.full++;
  pos.turn = w ? 'b' : 'w';
  return u;
}
export function unmake(pos, m, u) {
  pos.turn = pos.turn === 'w' ? 'b' : 'w';
  const b = pos.b, w = pos.turn === 'w';
  b[m.f] = m.p;
  if (m.fl === EP) { b[m.t] = '.'; b[w ? m.t + 8 : m.t - 8] = m.c; }
  else {
    b[m.t] = m.c;
    if (m.fl === CASTLE_K) { b[m.t + 1] = b[m.t - 1]; b[m.t - 1] = '.'; }
    else if (m.fl === CASTLE_Q) { b[m.t - 2] = b[m.t + 1]; b[m.t + 1] = '.'; }
  }
  pos.castle = u.castle; pos.ep = u.ep; pos.half = u.half; pos.full = u.full; pos.ks[0] = u.k0; pos.ks[1] = u.k1;
}

/* Mọi nước đi hợp lệ của bên đang đến lượt (tạm sửa pos rồi trả lại nguyên vẹn) */
export function legalMoves(pos) {
  const side = pos.turn, opp = other(side), idx = side === 'w' ? 0 : 1, res = [];
  for (const m of gen(pos)) {
    const u = make(pos, m);
    const bad = attacked(pos.b, pos.ks[idx], opp);
    unmake(pos, m, u);
    if (!bad) res.push(m);
  }
  return res;
}
/* Đi một nước: trả về thế cờ mới (không sửa pos gốc) */
export function applyMove(pos, m) { const p = clonePos(pos); make(p, m); return p; }
/* Tìm nước hợp lệ theo ô đi, ô đến, quân phong ('q','r','b','n' hoặc '') */
export function findMove(pos, from, to, promo = '') {
  return legalMoves(pos).find((m) => m.f === from && m.t === to && (m.pr || '') === (promo || '')) || null;
}

/* ---- hòa cờ / kết thúc ---- */
export function insufficient(pos) {
  let minors = 0; const bishopSq = [];
  for (let s = 0; s < 64; s++) {
    const p = pos.b[s];
    if (p === '.' || p === 'K' || p === 'k') continue;
    const k = p.toLowerCase();
    if (k === 'p' || k === 'r' || k === 'q') return false;
    minors++;
    if (k === 'b') bishopSq.push(((s >> 3) + (s & 7)) & 1);
  }
  if (minors <= 1) return true;
  return bishopSq.length === minors && bishopSq.every((x) => x === bishopSq[0]);      // chỉ còn tượng cùng màu ô
}
/* Khoá thế cờ để đếm lặp lại: bàn + lượt + quyền nhập thành + ô bắt tốt qua đường (chỉ khi thật sự bắt được) */
export function posKey(pos, moves = legalMoves(pos)) {
  const ep = pos.ep >= 0 && moves.some((m) => m.fl === EP) ? pos.ep : -1;
  return pos.b.join('') + pos.turn + pos.castle + ep;
}
/* Kết quả của thế cờ: rep là số lần thế này đã xuất hiện */
export function outcome(pos, rep = 1, moves = legalMoves(pos)) {
  if (!moves.length) {
    return inCheck(pos) ? { over: true, result: pos.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate' } : { over: true, result: '1/2-1/2', reason: 'stalemate' };
  }
  if (insufficient(pos)) return { over: true, result: '1/2-1/2', reason: 'material' };
  if (pos.half >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty' };
  if (rep >= 3) return { over: true, result: '1/2-1/2', reason: 'repetition' };
  return { over: false };
}

/* ---- ký hiệu nước đi (SAN), ví dụ e4, Nf3, exd5, O-O, e8=Q+ ---- */
export function san(pos, m, moves = legalMoves(pos)) {
  let s;
  if (m.fl === CASTLE_K) s = 'O-O';
  else if (m.fl === CASTLE_Q) s = 'O-O-O';
  else {
    const k = m.p.toUpperCase(), cap = m.c !== '.';
    if (k === 'P') s = (cap ? FILES[m.f & 7] + 'x' : '') + sqName(m.t) + (m.pr ? '=' + m.pr.toUpperCase() : '');
    else {
      const same = moves.filter((x) => x.p === m.p && x.t === m.t && x.f !== m.f);
      let dis = '';
      if (same.length) {
        if (!same.some((x) => (x.f & 7) === (m.f & 7))) dis = FILES[m.f & 7];
        else if (!same.some((x) => (x.f >> 3) === (m.f >> 3))) dis = String(8 - (m.f >> 3));
        else dis = sqName(m.f);
      }
      s = k + dis + (cap ? 'x' : '') + sqName(m.t);
    }
  }
  const p = clonePos(pos); make(p, m);
  if (inCheck(p)) s += legalMoves(p).length ? '+' : '#';
  return s;
}

/* Chơi lại từ thế ban đầu: trả về { pos, keys } để dựng lại bộ đếm lặp lại khi mở lại phòng */
export function replay(moves) {
  const pos = startPos(), counts = new Map();
  const bump = () => { const k = posKey(pos); counts.set(k, (counts.get(k) || 0) + 1); };
  bump();
  for (const [f, t, pr] of moves) {
    const m = findMove(pos, f, t, pr);
    if (!m) break;
    make(pos, m); bump();
  }
  return { pos, counts };
}

/* tổng điểm quân (tốt 1, mã/tượng 3, xe 5, hậu 9) của một bên: để hiện hơn kém */
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function material(pos, color) {
  let s = 0;
  for (const p of pos.b) if (p !== '.' && colorOf(p) === color) s += VALUE[p.toLowerCase()];
  return s;
}
