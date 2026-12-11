/* Bộ óc của máy khi chơi Cờ vua (hàm thuần, chạy trên điện thoại của chủ phòng).
   'easy'   — nhìn trước 2 nước, hay chấm điểm lệch và 20% đi bừa nên thỉnh thoảng bỏ quân.
   'normal' — tìm kiếm alpha-beta sâu dần tới 5 nước (có giới hạn thời gian ~0,7 giây), tìm tiếp các nước ăn quân
              để không nhìn nhầm, điểm quân + bảng vị trí quân, biết dồn vua đối phương vào góc khi đang hơn quân. */
import { applyMove, attacked, gen, legalMoves, make, other, sqIndex, sqName, startPos, unmake } from './rules.js';

const MATE = 100000, INF = 1e9;
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const PST = {
  p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
  n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
  b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
  r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
  q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
  k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
};
const KING_END = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
const KEYS = ['p', 'n', 'b', 'r', 'q', 'k'];
let JIT = null;                                              // nhiễu nhỏ theo từng lần gọi để các ván không giống hệt nhau

const centerDist = (s) => { const r = s >> 3, c = s & 7; return Math.max(3 - r, r - 4) + Math.max(3 - c, c - 4); };
const kingDist = (a, b) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));

/* Điểm theo góc nhìn quân trắng (centipawn) */
export function staticEval(pos) {
  const b = pos.b;
  let npm = 0, w = 0, bl = 0, wBish = 0, bBish = 0, wMat = 0, bMat = 0, wPawns = 0, bPawns = 0;
  for (let s = 0; s < 64; s++) {
    const p = b[s]; if (p === '.') continue;
    const k = p.toLowerCase();
    if (k !== 'p' && k !== 'k') npm += VAL[k];
  }
  const ph = Math.max(0, Math.min(1, (npm - 2000) / 4400));
  for (let s = 0; s < 64; s++) {
    const p = b[s]; if (p === '.') continue;
    const k = p.toLowerCase(), white = p < 'a', i = white ? s : s ^ 56;
    let v = VAL[k];
    if (k === 'k') v += ph * PST.k[i] + (1 - ph) * KING_END[i]; else v += PST[k][i];
    if (JIT) v += JIT[KEYS.indexOf(k) * 64 + s];
    if (white) { w += v; if (k === 'b') wBish++; if (k === 'p') wPawns++; if (k !== 'k') wMat += VAL[k]; }
    else { bl += v; if (k === 'b') bBish++; if (k === 'p') bPawns++; if (k !== 'k') bMat += VAL[k]; }
  }
  let sc = w - bl + (wBish >= 2 ? 30 : 0) - (bBish >= 2 ? 30 : 0);
  // Đang hơn nhiều mà đối phương chỉ còn vua: dồn vua vào góc, đưa vua mình lại gần
  if (bMat === 0 && bPawns === 0 && wMat >= 500) sc += 47 * centerDist(pos.ks[1]) + 16 * (14 - 2 * kingDist(pos.ks[0], pos.ks[1]));
  if (wMat === 0 && wPawns === 0 && bMat >= 500) sc -= 47 * centerDist(pos.ks[0]) + 16 * (14 - 2 * kingDist(pos.ks[0], pos.ks[1]));
  return sc;
}
const evalSide = (pos) => (pos.turn === 'w' ? staticEval(pos) : -staticEval(pos));

function order(moves, ply, S, first) {
  for (const m of moves) {
    let s = 0;
    if (first && m.f === first.f && m.t === first.t && m.pr === first.pr) s = 1e6;
    else if (m.c !== '.') s = 10000 + VAL[m.c.toLowerCase()] * 10 - VAL[m.p.toLowerCase()];
    else if (S.killers[ply] && (S.killers[ply][0] === m.f * 64 + m.t || S.killers[ply][1] === m.f * 64 + m.t)) s = 9000;
    if (m.pr) s += 8000 + VAL[m.pr];
    m.s = s;
  }
  moves.sort((a, b) => b.s - a.s);
}

function quiesce(pos, alpha, beta, ply, S) {
  S.nodes++;
  const stand = evalSide(pos);
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  if (ply > 24) return stand;
  const side = pos.turn, opp = other(side), idx = side === 'w' ? 0 : 1;
  const moves = gen(pos, true); order(moves, ply, S, null);
  for (const m of moves) {
    if (!m.pr && stand + VAL[m.c.toLowerCase()] + 200 < alpha) continue;                  // cắt tỉa: ăn quân này cũng không đủ gỡ
    const u = make(pos, m);
    if (attacked(pos.b, pos.ks[idx], opp)) { unmake(pos, m, u); continue; }
    const sc = -quiesce(pos, -beta, -alpha, ply + 1, S);
    unmake(pos, m, u);
    if (sc >= beta) return sc;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function search(pos, depth, alpha, beta, ply, S) {
  if ((++S.nodes & 1023) === 0 && Date.now() > S.deadline) S.abort = true;
  if (S.abort) return 0;
  const side = pos.turn, opp = other(side), idx = side === 'w' ? 0 : 1;
  const chk = attacked(pos.b, pos.ks[idx], opp);
  if (chk && ply < 12) depth++;
  if (depth <= 0) return S.quiet ? quiesce(pos, alpha, beta, ply, S) : evalSide(pos);
  if (pos.half >= 100) return 0;
  const moves = gen(pos); order(moves, ply, S, null);
  let legal = 0, best = -INF;
  for (const m of moves) {
    const u = make(pos, m);
    if (attacked(pos.b, pos.ks[idx], opp)) { unmake(pos, m, u); continue; }
    legal++;
    const sc = -search(pos, depth - 1, -beta, -alpha, ply + 1, S);
    unmake(pos, m, u);
    if (S.abort) return 0;
    if (sc > best) best = sc;
    if (best > alpha) alpha = best;
    if (alpha >= beta) {
      if (m.c === '.') { const k = S.killers[ply] || (S.killers[ply] = [0, 0]), key = m.f * 64 + m.t; if (k[0] !== key) { k[1] = k[0]; k[0] = key; } }
      break;
    }
  }
  if (!legal) return chk ? -MATE + ply : 0;
  return best;
}

const LEVELS = {
  easy: { depth: 2, ms: 200, quiet: false, noise: 40, blunder: 0.2 },
  normal: { depth: 5, ms: 700, quiet: true, noise: 4, blunder: 0 },
};
/* mấy nước mở đầu cho khỏi ván nào cũng giống nhau */
const BOOK_W = ['e2e4', 'd2d4', 'g1f3', 'c2c4'];
const START_BOARD = startPos().b.join('');
/* trắng vừa đi nước đầu gì (nếu ván mới đi đúng 1 nước), ví dụ 'e2e4' */
function firstMoveKey(pos) {
  const sp = startPos(), t = pos.b.join('');
  for (const m of legalMoves(sp)) if (applyMove(sp, m).b.join('') === t) return sqName(m.f) + sqName(m.t);
  return '';
}
const BOOK_B = { e2e4: ['e7e5', 'c7c5', 'e7e6', 'c7c6'], d2d4: ['d7d5', 'g8f6'], c2c4: ['e7e5', 'g8f6'], g1f3: ['d7d5', 'g8f6'] };

export function chooseMove(pos, level = 'normal', rnd = Math.random, opts = {}) {
  const L = Object.assign({}, LEVELS[level] || LEVELS.normal, opts);
  const root = legalMoves(pos);
  if (!root.length) return null;
  if (root.length === 1) return root[0];
  if (L.blunder && rnd() < L.blunder) return root[Math.floor(rnd() * root.length)];
  // sách mở đầu: chỉ ở nước đầu của mỗi bên, để các ván không giống hệt nhau
  if (pos.full === 1 && L.book !== false) {
    const cand = pos.turn === 'w' ? (pos.b.join('') === START_BOARD ? BOOK_W : null) : BOOK_B[firstMoveKey(pos)];
    if (cand) {
      const pick = cand[Math.floor(rnd() * cand.length)], m = root.find((x) => x.f === sqIndex(pick.slice(0, 2)) && x.t === sqIndex(pick.slice(2, 4)));
      if (m) return m;
    }
  }
  JIT = new Array(384); for (let i = 0; i < 384; i++) JIT[i] = Math.round((rnd() - 0.5) * 2 * L.noise);
  const S = { nodes: 0, abort: false, deadline: Date.now() + L.ms, killers: [], quiet: L.quiet };
  let best = root[0], prevBest = null;
  try {
    for (let d = 1; d <= L.depth; d++) {
      const moves = root.slice(); order(moves, 0, S, prevBest);
      let alpha = -INF, curBest = null;
      for (const m of moves) {
        const u = make(pos, m);
        const sc = -search(pos, d - 1, -INF, -alpha, 1, S);
        unmake(pos, m, u);
        if (S.abort) break;
        if (sc > alpha || !curBest) { alpha = sc; curBest = m; }
      }
      if (S.abort) { if (d === 1 && !curBest) best = root[0]; break; }       // lần tìm dở dang bị bỏ, dùng kết quả của độ sâu trước
      best = curBest; prevBest = curBest;
      if (alpha > MATE - 100) break;                                         // đã thấy nước chiếu hết
    }
  } finally { JIT = null; }
  return best;
}

/* Máy có đồng ý hòa không: chỉ khi đang thua rõ (hơn kém từ 2,5 tốt trở lên) */
export function acceptsDraw(pos, botColor) {
  const e = staticEval(pos);
  return (botColor === 'w' ? e : -e) <= -250;
}
