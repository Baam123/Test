/* Luật cờ tướng: 10 hàng × 9 cột; chữ HOA = đỏ (0), chữ thường = đen (1), '.' = trống */
export const START = 'rnbakabnr' + '.........' + '.c.....c.' + 'p.p.p.p.p' + '.........' + '.........' + 'P.P.P.P.P' + '.C.....C.' + '.........' + 'RNBAKABNR';
export const side = (x) => (x === '.' ? -1 : x === x.toUpperCase() ? 0 : 1);
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]], DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const inside = (r, c) => r >= 0 && r < 10 && c >= 0 && c < 9;

/* Mọi nước đi đúng cách đi quân (chưa xét có bỏ tướng mình bị chiếu hay không) */
export function pseudo(b, s) {
  const out = [], fw = s === 0 ? -1 : 1;
  const home = (y) => (s === 0 ? y >= 5 : y <= 4);
  const palace = (y, x) => x >= 3 && x <= 5 && (s === 0 ? y >= 7 && y <= 9 : y >= 0 && y <= 2);
  for (let f = 0; f < 90; f++) {
    if (side(b[f]) !== s) continue;
    const r = Math.floor(f / 9), c = f % 9, t = b[f].toLowerCase();
    const add = (y, x) => { if (inside(y, x) && side(b[y * 9 + x]) !== s) out.push([f, y * 9 + x]); };
    if (t === 'k' || t === 'a') {
      for (const [dr, dc] of t === 'k' ? ORTH : DIAG) if (palace(r + dr, c + dc)) add(r + dr, c + dc);
      if (t === 'k') {                       // lộ mặt tướng
        let y = r + fw;
        while (y >= 0 && y < 10 && b[y * 9 + c] === '.') y += fw;
        if (y >= 0 && y < 10 && b[y * 9 + c].toLowerCase() === 'k') out.push([f, y * 9 + c]);
      }
    } else if (t === 'b') {
      for (const [dr, dc] of DIAG) {
        const y = r + 2 * dr, x = c + 2 * dc;
        if (inside(y, x) && home(y) && b[(r + dr) * 9 + c + dc] === '.') add(y, x);
      }
    } else if (t === 'n') {
      for (const [dr, dc] of ORTH) {
        if (!inside(r + dr, c + dc) || b[(r + dr) * 9 + c + dc] !== '.') continue;   // cản chân mã
        for (const k of [-1, 1]) add(r + (dr ? 2 * dr : k), c + (dc ? 2 * dc : k));
      }
    } else if (t === 'r' || t === 'c') {
      for (const [dr, dc] of ORTH) {
        let screen = false;
        for (let y = r + dr, x = c + dc; inside(y, x); y += dr, x += dc) {
          const empty = b[y * 9 + x] === '.';
          if (t === 'r') { add(y, x); if (!empty) break; }
          else if (!screen) { if (empty) add(y, x); else screen = true; }
          else if (!empty) { add(y, x); break; }
        }
      }
    } else if (t === 'p') {
      add(r + fw, c);
      if (!home(r)) { add(r, c - 1); add(r, c + 1); }
    }
  }
  return out;
}
export function move(b, f, t) { const a = [...b]; a[t] = a[f]; a[f] = '.'; return a.join(''); }
export function inCheck(b, s) {
  const k = b.indexOf(s === 0 ? 'K' : 'k');
  return pseudo(b, 1 - s).some((m) => m[1] === k);
}
export const legal = (b, s) => pseudo(b, s).filter(([f, t]) => !inCheck(move(b, f, t), s));
