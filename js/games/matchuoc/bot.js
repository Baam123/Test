/* Máy chơi Mạt chược (hàm thuần). Chỉ dùng bài của chính nó và những gì cả bàn cùng thấy, không nhìn lén.
   Cách nghĩ: đếm còn thiếu bao nhiêu bước nữa thì ù (shanten), đánh quân làm con số đó nhỏ nhất
   và còn nhiều quân "đợi" nhất.
     'easy'   — đôi lúc đánh bừa, ít để ý quân đợi.
     'normal' — tính cả quân đợi, chỉ ăn/phỗng khi thật sự tiến gần hơn. */
import { counts, kindOf, selfKongs } from './rules.js';

const memo = new Map();
/* Các cách tách một chất thành [số phu, số bộ dở, có mắt chưa]. seq = chất này ghép được dây liên tiếp */
function parts(c, seq) {
  const key = (seq ? 's' : 'h') + c.join('');
  let out = memo.get(key);
  if (out) return out;
  const found = new Set();
  const go = (i, m, p, h) => {
    while (i < c.length && !c[i]) i++;
    if (i === c.length) { found.add(m * 100 + p * 10 + h); return; }
    const use = (list, nm, np, nh) => {
      list.forEach((j) => c[j]--);
      go(i, nm, np, nh);
      list.forEach((j) => c[j]++);
    };
    if (c[i] >= 3) use([i, i, i], m + 1, p, h);
    if (seq && c[i + 1] && c[i + 2]) use([i, i + 1, i + 2], m + 1, p, h);
    if (c[i] >= 2) { if (!h) use([i, i], m, p, 1); use([i, i], m, p + 1, h); }
    if (seq && c[i + 1]) use([i, i + 1], m, p + 1, h);
    if (seq && c[i + 2]) use([i, i + 2], m, p + 1, h);
    const n = c[i]; c[i] = 0; go(i + 1, m, p, h); c[i] = n;       // bỏ lẻ các quân còn lại ở vị trí này
  };
  go(0, 0, 0, 0);
  const all = [...found].map((v) => [(v / 100) | 0, ((v / 10) | 0) % 10, v % 10]);
  out = all.filter((a) => !all.some((b) => b !== a && b[0] >= a[0] && b[1] >= a[1] && b[2] >= a[2]));
  memo.set(key, out);
  return out;
}

/* -1 = đã ù, 0 = đang chờ 1 quân, càng lớn càng xa. c = mảng đếm 34 loại trên tay, melds = số phu đã hạ */
export function shanten(c, melds) {
  let acc = [[0, 0, 0]];
  for (const [from, to, seq] of [[0, 9, true], [9, 18, true], [18, 27, true], [27, 34, false]]) {
    const opts = parts(c.slice(from, to), seq), next = new Map();
    for (const [m, p, h] of acc) {
      for (const [m2, p2, h2] of opts) {
        const v = [m + m2, Math.min(4, p + p2), Math.min(1, h + h2)];
        next.set(v[0] * 100 + v[1] * 10 + v[2], v);
      }
    }
    acc = [...next.values()];
  }
  let best = 8;
  for (const [m, p, h] of acc) {
    const M = Math.min(4, m + melds);
    best = Math.min(best, 8 - 2 * M - Math.min(p, 4 - M) - h);
  }
  return best;
}
/* Số quân chưa lộ diện mà bốc được thì tiến thêm một bước */
function waits(c, melds, seen, now) {
  let n = 0;
  for (let k = 0; k < 34; k++) {
    if (seen[k] >= 4) continue;
    c[k]++;
    if (shanten(c, melds) < now) n += 4 - seen[k];
    c[k]--;
  }
  return n;
}
/* quân lẻ loi thì đáng bỏ trước: chữ rồi tới 1, 9 */
function lonely(c, k) {
  if (c[k] > 1) return 0;
  if (k >= 27) return 3;
  const r = k % 9, near = (d) => r + d >= 0 && r + d <= 8 && c[k + d] > 0;
  if (near(-1) || near(1)) return 0;
  if (near(-2) || near(2)) return 1;
  return r === 0 || r === 8 ? 2.5 : 2;
}

/* view = { hand:[id], melds:[{type,tiles}], seen:mảng đếm 34 loại đã thấy (cả bài mình), drawn:id|null } */
export function chooseDiscard(view, level, rnd = Math.random) {
  const c = counts(view.hand), melds = view.melds.length;
  if (level === 'easy' && rnd() < 0.25) return view.hand[(rnd() * view.hand.length) | 0];
  const cand = [];
  for (let k = 0; k < 34; k++) {
    if (!c[k]) continue;
    const alone = lonely(c, k);
    c[k]--;
    cand.push({ k, s: shanten(c, melds), alone, w: 0 });
    c[k]++;
  }
  const low = Math.min(...cand.map((x) => x.s));
  const top = cand.filter((x) => x.s === low);
  if (level !== 'easy') top.forEach((x) => { c[x.k]--; x.w = waits(c, melds, view.seen, x.s); c[x.k]++; });
  top.sort((a, b) => b.w - a.w || b.alone - a.alone || rnd() - 0.5);
  const ids = view.hand.filter((id) => kindOf(id) === top[0].k);
  return ids.includes(view.drawn) ? view.drawn : ids[0];
}

export function chooseTurn(view, level, rnd = Math.random) {
  const c = counts(view.hand), melds = view.melds.length;
  if (view.drawn !== null) {
    if (shanten(c, melds) === -1) return { type: 'hu' };
    for (const k of selfKongs(view.hand, view.melds)) {
      const after = c.slice();
      after[k.kind] = 0;
      const without = c.slice(); without[k.kind]--;
      if (shanten(after, melds + (k.type === 'ckong' ? 1 : 0)) <= shanten(without, melds)) return { type: 'kong', kind: k.kind };
    }
  }
  return { type: 'discard', id: chooseDiscard(view, level, rnd) };
}

/* Trả lời lời hỏi: opts như claimsFor(). Trả về {type, v} */
export function chooseClaim(view, opts, level, rnd = Math.random) {
  if (opts.hu) return { type: 'hu' };
  const c = counts(view.hand), melds = view.melds.length, now = shanten(c, melds);
  const after = (ids) => { const a = c.slice(); ids.forEach((id) => a[kindOf(id)]--); return a; };
  /* sau khi ăn/phỗng còn phải đánh 1 quân: lấy kết quả tốt nhất trong các quân có thể đánh */
  const bestAfter = (ids) => {
    const a = after(ids);
    let best = 8;
    for (let k = 0; k < 34; k++) if (a[k]) { a[k]--; best = Math.min(best, shanten(a, melds + 1)); a[k]++; }
    return best;
  };
  if (level === 'easy' && rnd() < 0.35) return { type: 'pass' };
  if (opts.kong && shanten(after(opts.kong), melds + 1) <= now) return { type: 'kong' };
  if (opts.pong && bestAfter(opts.pong) < now) return { type: 'pong' };
  let pick = -1, low = now;
  opts.chi.forEach((ids, i) => { const s = bestAfter(ids); if (s < low) { low = s; pick = i; } });
  return pick >= 0 ? { type: 'chi', v: pick } : { type: 'pass' };
}
