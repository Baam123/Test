/* Máy bắn tàu.
   Chỉ dùng thông tin công khai (ô đã bắn, tàu đã chìm), không nhìn lén hạm đội địch.
   - Dễ: đa số bắn bừa, thỉnh thoảng bắn quanh ô vừa trúng.
   - Vừa: tính xác suất. Với mỗi tàu địch còn sống, thử mọi chỗ nó có thể nằm (không đè lên ô đã trượt hay tàu đã chìm),
     ô nào nằm trong nhiều chỗ nhất thì bắn. Có ô trúng chưa chìm thì chỉ xét các chỗ đi qua ô đó, nên tự bám theo hàng tàu. */
import { CELLS, FLEET, N, shipCells } from './rules.js';

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const around = (i) => {
  const r = Math.floor(i / N), c = i % N, out = [];
  if (r > 0) out.push(i - N);
  if (r < N - 1) out.push(i + N);
  if (c > 0) out.push(i - 1);
  if (c < N - 1) out.push(i + 1);
  return out;
};

/* shots: lưới đã bắn vào địch (0 chưa, 1 trượt, 2 trúng); sunk: các tàu địch đã chìm (mảng các mảng ô). Trả về ô cần bắn */
export function chooseShot(shots, sunk, level) {
  const sunkSet = new Set(sunk.flat());
  const free = [], open = [];                        // ô chưa bắn; ô đã trúng nhưng tàu chưa chìm
  for (let i = 0; i < CELLS; i++) {
    if (!shots[i]) free.push(i);
    else if (shots[i] === 2 && !sunkSet.has(i)) open.push(i);
  }
  if (!free.length) return undefined;

  if (level === 'easy') {
    if (open.length && Math.random() < 0.7) {
      const near = open.flatMap(around).filter((i) => !shots[i]);
      if (near.length) return pick(near);
    }
    return pick(free);
  }

  const left = FLEET.slice();                        // các tàu địch còn sống
  sunk.forEach((cells) => { const k = left.indexOf(cells.length); if (k >= 0) left.splice(k, 1); });
  const w = new Array(CELLS).fill(0);
  for (const len of left) for (let d = 0; d < 2; d++) for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const cells = shipCells(r, c, d, len);
    if (!cells || cells.some((i) => shots[i] === 1 || sunkSet.has(i))) continue;
    const h = cells.filter((i) => shots[i] === 2).length;
    if (open.length && !h) continue;                 // đang đuổi một tàu: bỏ qua các chỗ không liên quan
    const weight = h ? 1 + h * 20 : 1;
    for (const i of cells) if (!shots[i]) w[i] += weight;
  }
  let best = 0;
  for (const i of free) if (w[i] > best) best = w[i];
  if (best === 0) return pick(free);
  return pick(free.filter((i) => w[i] === best));
}
