/* Luật Bi-a lỗ: 8 bi và 9 bi (hàm thuần, chủ phòng giữ luật).

   Trạng thái một ván (st.bi):
     mode   '8' | '9'
     seats  [cid ghế 0, cid ghế 1]
     turn   ghế đang tới lượt đánh (0 hoặc 1)
     pos    16 phần tử: pos[0] = bi cái, pos[1..15] = bi số; [x, y] (cm) hoặc null nếu không còn trên bàn
     group  8 bi: nhóm của từng ghế — 's' (trơn 1-7), 't' (sọc 9-15) hoặc null (chưa chia nhóm)
     hand   null | 'kitchen' | 'any'   người đánh đang được "cầm bi cái" (đặt lại ở sau đường đầu bàn / bất cứ đâu)
     brk    true khi chưa ai đánh cú phá bi
     n      số cú đã đánh; shot = cú vừa đánh (để mọi máy chạy lại hoạt ảnh); res = kết quả cú đó
     over, winner (ghế thắng), why (lý do)

   Luật (bản gọn, không cần gọi lỗ):
   • Cú phá bi: bi cái đặt tự do sau đường đầu bàn.
   • 8 bi: bi 8 xuống lỗ lúc phá bi thì xếp lại bi, người phá đánh lại. Sau phá bi, ai bỏ xuống lỗ trước một bi hợp lệ thì nhận nhóm đó
     (bi trơn 1–7 hoặc bi sọc 9–15). Hết bi nhóm mình mới được đánh bi 8: bỏ bi 8 xuống lỗ mà không phạm lỗi là thắng;
     bỏ bi 8 xuống sớm hoặc cùng lúc phạm lỗi là thua.
   • 9 bi: luôn phải chạm bi nhỏ nhất trên bàn trước. Bi 9 xuống lỗ mà không phạm lỗi (kể cả đánh ăn gián tiếp, kể cả lúc phá bi) là thắng.
     Bi 9 xuống lúc phạm lỗi thì đặt lại ở điểm đầu tam giác.
   • Lỗi: bi cái rơi lỗ; không chạm bi nào; chạm sai bi trước; sau khi chạm không có bi nào xuống lỗ hay chạm băng.
     Phạm lỗi: đối thủ được cầm bi cái, đặt ở bất cứ đâu. Bi đã xuống lỗ vẫn nằm đó.
   • Đánh xuống bi hợp lệ thì được đánh tiếp, không thì mất lượt. */
import { aimLine, canPlace, D, FOOT_X, HEAD_X, makeSim, nearestPlace, R, runToEnd, shoot, snapshot, W } from './physics.js';

export const MODES = { 8: '8 bi', 9: '9 bi' };
export const GROUP_NAME = { s: 'bi trơn (1–7)', t: 'bi sọc (9–15)' };
export const FOUL_TEXT = { scratch: 'bi cái rơi lỗ', nohit: 'không chạm bi nào', wrong: 'chạm sai bi trước', norail: 'không có bi nào xuống lỗ hay chạm băng' };
const ROW_DX = Math.sqrt(3) * R + 0.02, COL_DY = D + 0.02;      // khoảng cách giữa các hàng / cột khi xếp bi

const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const round = (v, k) => { const m = Math.pow(10, k); return Math.round(v * m) / m; };

/* ---------- xếp bi ---------- */
export function rack(mode, rnd = Math.random) {
  const pos = new Array(16).fill(null);
  pos[0] = [HEAD_X, W / 2];
  const rows = mode === '9' ? [1, 2, 3, 2, 1] : [1, 2, 3, 4, 5];
  const slots = [];                                                // [hàng, cột] theo thứ tự từ đầu tam giác ra sau
  rows.forEach((cnt, r) => { for (let c = 0; c < cnt; c++) slots.push({ r, c, cnt, x: FOOT_X + r * ROW_DX, y: W / 2 + (c - (cnt - 1) / 2) * COL_DY }); });
  const at = (r, c) => slots.find((s) => s.r === r && s.c === c);
  const put = (slot, id) => { pos[id] = [round(slot.x, 3), round(slot.y, 3)]; slot.used = true; };
  if (mode === '9') {
    put(at(0, 0), 1); put(at(2, 1), 9);
    const rest = shuffle([2, 3, 4, 5, 6, 7, 8], rnd);
    slots.filter((s) => !s.used).forEach((s) => put(s, rest.pop()));
  } else {
    put(at(2, 1), 8);
    const solid = 1 + Math.floor(rnd() * 7), stripe = 9 + Math.floor(rnd() * 7), flip = rnd() < 0.5;
    put(at(4, 0), flip ? solid : stripe); put(at(4, 4), flip ? stripe : solid);
    const rest = shuffle([1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].filter((b) => b !== solid && b !== stripe), rnd);
    slots.filter((s) => !s.used).forEach((s) => put(s, rest.pop()));
  }
  return pos;
}

export function newGame(mode, seats, breaker, rnd = Math.random) {
  return { v: 1, mode: mode === '9' ? '9' : '8', seats: seats.slice(), turn: breaker, pos: rack(mode === '9' ? '9' : '8', rnd), group: [null, null], hand: 'kitchen', brk: true, n: 0, shot: null, res: null, over: false, winner: -1, why: '' };
}

/* ---------- tiện ích ---------- */
export const ballsOn = (bi) => { const out = []; for (let k = 1; k < 16; k++) if (bi.pos[k]) out.push(k); return out; };
export const isSolid = (k) => k >= 1 && k <= 7;
export const isStripe = (k) => k >= 9 && k <= 15;
const inGroup = (k, g) => (g === 's' ? isSolid(k) : g === 't' ? isStripe(k) : false);
/* đang phải đánh bi 8 (8 bi, đã hết bi của nhóm mình) */
export function onEight(bi, seat) {
  if (bi.mode !== '8') return false;
  const g = bi.group[seat];
  return !!g && !ballsOn(bi).some((k) => inGroup(k, g));
}
/* những bi mà bi cái được phép chạm trước */
export function legalFirst(bi, seat = bi.turn) {
  const on = ballsOn(bi);
  if (bi.mode === '9') return on.length ? [Math.min(...on)] : [];
  const g = bi.group[seat];
  if (!g) return on.filter((k) => k !== 8);
  if (onEight(bi, seat)) return on.includes(8) ? [8] : [];
  return on.filter((k) => inGroup(k, g));
}
/* Nếu bi đầu tiên bi cái sẽ chạm là bi không được chạm (bi của đối thủ, bi 8 quá sớm, bi không phải bi thấp nhất ở 9 bi) thì trả về lý do, ngược lại trả về ''. k = số bi. */
export function whyIllegal(bi, seat, k) {
  const legal = legalFirst(bi, seat);
  if (!(k >= 1) || legal.includes(k)) return '';
  if (bi.mode === '9') return `Phải chạm bi số ${legal[0]} trước, không được chạm bi ${k}`;
  const g = bi.group[seat];
  if (!g) return 'Chưa được chạm bi 8 trước';
  if (onEight(bi, seat)) return `Chỉ còn bi 8: phải chạm bi 8 trước, không được chạm bi ${k}`;
  if (k === 8) return 'Chưa hết bi của bạn nên chưa được chạm bi 8 trước';
  return `Bạn đang đánh ${g === 's' ? 'bi trơn' : 'bi sọc'}: không được chạm ${isSolid(k) ? 'bi trơn' : 'bi sọc'} ${k} trước`;
}
/* Cú ngắm inp = { dx, dy, cx?, cy? } có chạm thẳng vào một bi không hợp lệ trước tiên không? (trả về lý do hoặc '') */
export function illegalAim(bi, inp, seat = bi.turn) {
  const dx = Number(inp.dx), dy = Number(inp.dy);
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) return '';
  const pos = bi.pos.slice();
  if (bi.hand && inp.cx != null && inp.cy != null && Number.isFinite(Number(inp.cx)) && Number.isFinite(Number(inp.cy))) pos[0] = [Number(inp.cx), Number(inp.cy)];
  if (!pos[0]) return '';
  const ln = aimLine(pos, dx, dy);
  return ln && ln.hit >= 0 ? whyIllegal(bi, seat, ln.hit) : '';
}
/* chỗ đặt bi cái mặc định khi được cầm bi */
export function defaultCue(pos, zone) { return nearestPlace(pos, HEAD_X, W / 2, zone) || [HEAD_X, W / 2]; }

/* ---------- đánh một cú ----------
   inp = { dx, dy, pw (0..1), sa?, sb?, cx?, cy? }: hướng, lực, điểm cơ chạm bi cái (sa: lệch trái/phải, sb: cao/thấp, trong hình tròn đơn vị),
   và vị trí đặt bi cái nếu đang được cầm bi.
   Trả về { err } nếu không hợp lệ, hoặc { next, sim, from } với next là trạng thái ván mới (bản sao, không sửa bi cũ). */
export function playShot(bi, inp) {
  if (!bi || bi.over) return { err: 'over' };
  const s = bi.turn;
  let dx = Number(inp.dx), dy = Number(inp.dy), pw = Number(inp.pw);
  if (![dx, dy, pw].every(Number.isFinite)) return { err: 'input' };
  const nn = Math.sqrt(dx * dx + dy * dy);
  if (nn < 1e-9) return { err: 'input' };
  dx = round(dx / nn, 5); dy = round(dy / nn, 5); pw = round(Math.min(1, Math.max(0, pw)), 3);
  let sa = Number(inp.sa) || 0, sb = Number(inp.sb) || 0;                       // điểm chạm: ép vào hình tròn đơn vị, làm tròn 2 chữ số
  const sr = Math.sqrt(sa * sa + sb * sb); if (sr > 1) { sa /= sr; sb /= sr; }
  sa = round(sa, 2); sb = round(sb, 2);
  const from = bi.pos.map((p) => (p ? p.slice() : null));
  if (bi.hand) {
    let c = from[0];
    if (inp.cx != null && inp.cy != null) {
      const cx = Number(inp.cx), cy = Number(inp.cy);
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return { err: 'place' };
      c = [round(cx, 3), round(cy, 3)];
    }
    if (!c || !canPlace(from, c[0], c[1], bi.hand)) return { err: 'place' };
    from[0] = c;
  } else if (!from[0]) return { err: 'nocue' };

  const sim = makeSim(from);
  shoot(sim, dx, dy, pw, sa, sb);
  runToEnd(sim);
  const next = judge(bi, s, from, sim);
  next.shot = { n: bi.n + 1, from, dx, dy, pw, sa, sb, by: s, dur: Math.round(sim.t * 1000) / 1000 };
  return { next, sim, from };
}

function judge(bi, s, from, sim) {
  const opp = 1 - s, mode = bi.mode;
  const final = snapshot(sim);
  const potted = sim.potted.map((p) => p.id);
  const cuePot = potted.includes(0), objPot = potted.filter((k) => k !== 0);
  const first = sim.first;
  const next = { v: 1, mode, seats: bi.seats.slice(), turn: s, pos: final, group: bi.group.slice(), hand: null, brk: false, n: bi.n + 1, shot: null, res: null, over: false, winner: -1, why: '' };
  const res = { by: s, potted: objPot, foul: [], cont: false, assign: null, win: -1, why: '', rerack: false, respot: false, cue: cuePot };
  next.res = res;

  /* lỗi */
  const legal = legalFirst(bi, s);
  if (cuePot) res.foul.push('scratch');
  if (first < 0) res.foul.push('nohit');
  else if (!legal.includes(first)) res.foul.push('wrong');
  if (first >= 0 && !sim.railAfter && objPot.length === 0) res.foul.push('norail');
  const foul = res.foul.length > 0;

  const finish = (winner, why) => { next.over = true; next.winner = winner; next.why = why; res.win = winner; res.why = why; };
  const placeCue = (zone) => { if (!next.pos[0]) next.pos[0] = defaultCue(next.pos, zone); };

  if (mode === '8') {
    const eight = objPot.includes(8);
    if (eight && bi.brk) {                                        // bi 8 xuống lúc phá bi: xếp lại, người phá đánh lại
      res.rerack = true;
      next.pos = rack('8'); next.turn = s; next.hand = 'kitchen'; next.brk = true; next.group = [null, null];
      return next;
    }
    if (eight) {
      const was = onEight(bi, s);
      if (!was) finish(opp, 'eight-early');                       // bỏ bi 8 xuống sớm
      else if (foul) finish(opp, 'eight-foul');                   // bỏ bi 8 xuống nhưng phạm lỗi
      else finish(s, 'eight');
      return next;
    }
    if (foul) {
      next.turn = opp; next.hand = 'any'; placeCue('any');
      return next;
    }
    /* không lỗi */
    if (!bi.group[s] && !bi.brk && objPot.length) {              // chia nhóm theo bi xuống lỗ đầu tiên (không tính cú phá bi)
      const t = isSolid(objPot[0]) ? 's' : 't';
      next.group[s] = t; next.group[opp] = t === 's' ? 't' : 's'; res.assign = t;
    }
    const g = next.group[s];
    const mine = g ? objPot.some((k) => inGroup(k, g)) : objPot.length > 0;
    res.cont = mine;
    next.turn = mine ? s : opp;
    return next;
  }

  /* 9 bi */
  const nine = objPot.includes(9);
  if (nine) {
    if (!foul) { finish(s, 'nine'); return next; }
    const sp = nearestPlace(next.pos.map((p, i) => (i === 0 ? null : p)), FOOT_X, W / 2, 'any') || [FOOT_X, W / 2];
    next.pos[9] = [round(sp[0], 3), round(sp[1], 3)]; res.respot = true;
  }
  if (foul) { next.turn = opp; next.hand = 'any'; placeCue('any'); return next; }
  res.cont = objPot.length > 0;
  next.turn = res.cont ? s : opp;
  return next;
}

/* ---------- lời mô tả kết quả một cú (cho thanh thông báo) ---------- */
export function describe(bi, nameOf) {
  const r = bi && bi.res; if (!r) return '';
  const who = nameOf(r.by), opp = nameOf(1 - r.by), list = r.potted.join(', ');
  if (r.rerack) return `Bi 8 xuống lỗ lúc phá bi: xếp lại bi, ${who} phá lại`;
  if (bi.over) {
    if (r.why === 'nine') return `${who} bỏ bi 9 xuống lỗ`;
    if (r.why === 'eight') return `${who} bỏ bi 8 xuống lỗ`;
    if (r.why === 'eight-early') return `${who} bỏ bi 8 xuống lỗ quá sớm`;
    if (r.why === 'eight-foul') return `${who} bỏ bi 8 xuống lỗ nhưng phạm lỗi (${r.foul.map((f) => FOUL_TEXT[f]).join(', ')})`;
    return '';
  }
  if (r.foul.length) {
    return `${who} phạm lỗi: ${r.foul.map((f) => FOUL_TEXT[f]).join(', ')}${list ? ' (xuống bi ' + list + ')' : ''}. ${opp} được cầm bi cái đặt ở bất cứ đâu${r.respot ? '; bi 9 được đặt lại' : ''}`;
  }
  let t = r.potted.length ? `${who} bỏ xuống bi ${list}` : `${who} không bỏ xuống bi nào`;
  if (r.assign) t += ` · nhận ${GROUP_NAME[r.assign]}`;
  t += r.cont ? ', được đánh tiếp' : `, tới lượt ${opp}`;
  return t;
}

/* ---------- câu nhắc cho người đang đánh ---------- */
export function hintFor(bi, seat = bi.turn) {
  if (bi.mode === '9') { const l = legalFirst(bi, seat); return l.length ? `Phải chạm bi số ${l[0]} trước` : ''; }
  const g = bi.group[seat];
  if (!g) return bi.brk ? 'Cú phá bi' : 'Chưa chia nhóm: chạm bi trơn hoặc bi sọc đều được (không chạm bi 8 trước)';
  if (onEight(bi, seat)) return 'Hết bi của bạn: đánh bi 8 xuống lỗ để thắng';
  return 'Bạn đánh ' + GROUP_NAME[g];
}

/* ---------- để bot dùng: các cú "nhắm bi đích vào lỗ" ---------- */
export { aimLine };
