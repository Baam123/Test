/* Luật Domino (bộ 28 quân, mỗi người 7 quân). chain = các quân đã đánh, đã xoay đúng chiều. */
export const TILES = [];
for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) TILES.push([a, b]);

/* Đặt quân vào đầu trái (side 0) hoặc phải (side 1). Không khớp thì trả null. */
export function place(chain, id, side) {
  if (!TILES[id]) return null;
  const [a, b] = TILES[id];
  if (!chain.length) return [[a, b]];
  const end = side ? chain[chain.length - 1][1] : chain[0][0];
  if (a !== end && b !== end) return null;
  const other = a === end ? b : a;
  return side ? [...chain, [end, other]] : [[other, end], ...chain];
}
export const fits = (chain, id) => [0, 1].filter((s) => place(chain, id, s));
export const pips = (h) => h.reduce((t, id) => t + TILES[id][0] + TILES[id][1], 0);
/* độ ưu tiên: đôi trước, rồi quân nhiều nút */
export const weight = (id) => (TILES[id][0] === TILES[id][1] ? 20 : 0) + pips([id]);
