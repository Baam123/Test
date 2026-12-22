/* Luật Bắn tàu (Battleship): lưới 10×10, mỗi hạm đội có 4 tàu dài 4-3-3-2 ô.
   Tàu đặt ngang (d = 0) hoặc dọc (d = 1), được nằm sát nhau nhưng không được chồng lên nhau.
   Ô trên lưới đánh số i = hàng * N + cột (0..99).

   Mọi hàm trong file này là hàm thuần (không đụng giao diện, không đụng mạng) nên chạy thử được bằng Node. */
export const N = 10;
export const CELLS = N * N;
export const FLEET = [4, 3, 3, 2];                 // chiều dài của tàu số k (k = 0..3)

/* Tàu nào do ai đặt.
   Solo: một người đặt cả 4 tàu. Đội 2v2: dùng chung một hạm đội, người thứ nhất (m = 0) đặt tàu 4 + tàu 2, người thứ hai (m = 1) đặt hai tàu 3 → mỗi người đặt 6 ô. */
export const slotsFor = (mode, m) => (mode !== 'team' ? [0, 1, 2, 3] : m === 0 ? [0, 3] : [1, 2]);

/* Các ô của một tàu dài len, đầu tàu ở (r, c), hướng d. Trả về null nếu tàu thò ra ngoài lưới */
export function shipCells(r, c, d, len) {
  const cells = [];
  for (let k = 0; k < len; k++) {
    const rr = r + (d ? k : 0), cc = c + (d ? 0 : k);
    if (rr < 0 || rr >= N || cc < 0 || cc >= N) return null;
    cells.push(rr * N + cc);
  }
  return cells;
}
/* Chạm vào ô (r, c) mà tàu thò ra ngoài lưới thì dịch lùi cho vừa */
export const clampStart = (r, c, d, len) => (d ? [Math.min(r, N - len), c] : [r, Math.min(c, N - len)]);
export const dirOf = (cells) => (cells[1] - cells[0] === 1 ? 0 : 1);
export const overlaps = (cells, taken) => cells.some((i) => taken.has(i));

/* Xếp ngẫu nhiên các tàu số `ks` vào lưới, tránh các ô trong `taken` (Set). Trả về { k: cells } hoặc null nếu bí chỗ */
export function randomPlace(ks, taken) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const used = new Set(taken), out = {};
    let ok = true;
    for (const k of ks) {
      const len = FLEET[k];
      let cells = null;
      for (let t = 0; t < 100 && !cells; t++) {
        const d = Math.random() < 0.5 ? 0 : 1;
        const r = Math.floor(Math.random() * (d ? N - len + 1 : N)), c = Math.floor(Math.random() * (d ? N : N - len + 1));
        const cc = shipCells(r, c, d, len);
        if (cc && !overlaps(cc, used)) cells = cc;
      }
      if (!cells) { ok = false; break; }
      cells.forEach((i) => used.add(i));
      out[k] = cells;
    }
    if (ok) return out;
  }
  return null;
}

/* ---------- chia đội ở phòng chờ ----------
   want = { cid: 0|1 } là chỗ người chơi đã chọn; ai chưa chọn thì được xếp vào đội đang ít người hơn.
   Chỉ tính người đang online (máy luôn online). Mỗi đội tối đa 2 người. Hàm thuần nên mọi máy trong phòng tính ra cùng một kết quả. */
export function lobbyTeams(players, want) {
  const ps = players.filter((p) => p.online), cnt = [0, 0], out = {};
  ps.forEach((p) => { const t = want && want[p.cid]; if ((t === 0 || t === 1) && cnt[t] < 2) { out[p.cid] = t; cnt[t]++; } });
  ps.forEach((p) => { if (out[p.cid] === undefined) { const t = cnt[0] <= cnt[1] ? 0 : 1; out[p.cid] = t; cnt[t]++; } });
  return out;
}

/* ---------- diễn biến ván ----------
   bt = phần trạng thái công khai của ván (xem hostStart trong index.js):
     mode 'solo' | 'team', teams [[cid…],[cid…]], shots[t][i] = 0 chưa bắn | 1 trượt | 2 trúng (bắn VÀO lưới của đội t),
     sunk[t] = các tàu của đội t đã chìm (mỗi tàu là mảng ô), turn { team, m } = đội nào đang bắn, thành viên thứ m của đội. */
export const shooterOf = (bt) => bt.teams[bt.turn.team][bt.turn.m];

/* Bắn ô i vào lưới đội bên kia. fleets[t] = các tàu thật của đội t ([{ cells }]) — chỉ chủ phòng có.
   Trúng thì người đó bắn tiếp; trượt thì: Đội 2v2 chuyền cho đồng đội (nếu mới là người thứ nhất) rồi mới sang đội kia. Chìm hết tàu địch là thắng. */
export function fire(bt, fleets, by, i) {
  const tm = bt.turn.team, en = 1 - tm;
  const ship = fleets[en].find((s) => s.cells.includes(i));
  const hit = !!ship;
  bt.shots[en][i] = hit ? 2 : 1;
  bt.seq++;
  let sunk = 0;
  if (ship && ship.cells.every((c) => bt.shots[en][c] === 2)) { sunk = ship.cells.length; bt.sunk[en].push(ship.cells.slice()); }
  bt.last = { by, en, i, hit, sunk };
  if (fleets[en].every((s) => s.cells.every((c) => bt.shots[en][c] === 2))) { bt.over = true; bt.winTeam = tm; }
  else if (!hit) bt.turn = bt.mode === 'team' && bt.turn.m === 0 ? { team: tm, m: 1 } : { team: en, m: 0 };
  return bt.last;
}
