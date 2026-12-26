/* Luật cờ thú (đấu thú kỳ): 9 hàng × 7 cột; chữ HOA = phe đỏ (0), chữ thường = phe xanh (1), '.' = trống.
   r chuột 1 · c mèo 2 · d chó 3 · w sói 4 · p báo 5 · t hổ 6 · l sư tử 7 · e voi 8 */
export const CELLS = 63;
export const RANK = { r: 1, c: 2, d: 3, w: 4, p: 5, t: 6, l: 7, e: 8 };
export const START = 'l.....t' + '.d...c.' + 'r.p.w.e' + '.......' + '.......' + '.......' + 'E.W.P.R' + '.C...D.' + 'T.....L';
export const DEN = [59, 3];                                   // hang của phe đỏ (đáy), phe xanh (đỉnh)
export const TRAPS = [[58, 52, 60], [2, 10, 4]];              // 3 bẫy quanh hang của mỗi phe
export const side = (x) => (x === '.' ? -1 : x === x.toUpperCase() ? 0 : 1);
export const isWater = (i) => { const r = Math.floor(i / 7), c = i % 7; return r >= 3 && r <= 5 && c !== 0 && c !== 3 && c !== 6; };
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/* Quân ở ô f có ăn được quân địch ở ô t không */
export function canTake(b, f, t) {
  if (isWater(f) !== isWater(t)) return false;                // chuột không ăn được từ dưới nước lên bờ, hay từ bờ xuống nước
  if (TRAPS[side(b[f])].includes(t)) return true;             // địch đang sa bẫy của mình: quân nào ăn cũng được
  const x = RANK[b[f].toLowerCase()], y = RANK[b[t].toLowerCase()];
  if (x === 1 && y === 8) return true;                        // chuột ăn voi
  if (x === 8 && y === 1) return false;                       // voi không ăn được chuột
  return x >= y;
}

/* Mọi nước đi hợp lệ của phe s, dạng [từ, đến]. b là chuỗi hoặc mảng 63 ô */
export function legal(b, s) {
  const out = [];
  for (let f = 0; f < CELLS; f++) {
    if (side(b[f]) !== s) continue;
    const r = Math.floor(f / 7), c = f % 7, k = b[f].toLowerCase();
    for (const [dr, dc] of ORTH) {
      let y = r + dr, x = c + dc;
      if (y < 0 || y > 8 || x < 0 || x > 6) continue;
      let t = y * 7 + x;
      if (isWater(t)) {
        if (k === 't' || k === 'l') {                         // hổ, sư tử nhảy qua sông; có chuột chắn đường thì không nhảy được
          let blocked = false;
          while (isWater(y * 7 + x)) { if (b[y * 7 + x] !== '.') blocked = true; y += dr; x += dc; }
          if (blocked) continue;
          t = y * 7 + x;
        } else if (k !== 'r') continue;                       // ngoài ra chỉ chuột biết bơi
      }
      if (t === DEN[s]) continue;                             // không được vào hang của mình
      const who = side(b[t]);
      if (who === s || (who >= 0 && !canTake(b, f, t))) continue;
      out.push([f, t]);
    }
  }
  return out;
}
export function move(b, f, t) { const a = b.split(''); a[t] = a[f]; a[f] = '.'; return a.join(''); }

/* Sau khi phe s vừa đi tới ô t, phe s đã thắng chưa: 'den' vào hang, 'wipe' ăn hết quân, 'stuck' đối phương hết nước, '' chưa */
export function winBy(b, s, t) {
  if (t === DEN[1 - s]) return 'den';
  for (let i = 0; i < CELLS; i++) if (side(b[i]) === 1 - s) return legal(b, 1 - s).length ? '' : 'stuck';
  return 'wipe';
}
