/* Luật cờ caro: bàn N×N, ô trống = -1, quân = 0 (X) hoặc 1 (O) */
export const N = 15;
export const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
export const at = (b, r, c) => (r >= 0 && r < N && c >= 0 && c < N ? b[r * N + c] : undefined);
export const newBoard = () => Array(N * N).fill(-1);

/* Trả về các ô tạo thành hàng thắng đi qua ô i (5 quân liền nhau trở lên), hoặc null */
export function winLine(b, i) {
  const p = b[i], r = Math.floor(i / N), c = i % N;
  for (const [dr, dc] of DIRS) {
    const line = [i];
    for (const s of [1, -1]) {
      for (let k = 1; at(b, r + dr * k * s, c + dc * k * s) === p; k++) line.push((r + dr * k * s) * N + c + dc * k * s);
    }
    if (line.length >= 5) return line;
  }
  return null;
}
