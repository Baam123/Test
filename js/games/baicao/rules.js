/* Luật Bài cào (3 lá). Thuần tính toán, không đụng giao diện.
   Mỗi lá bài là một số id = hạng * 4 + chất; hạng 0..12 = A,2,3…10,J,Q,K; chất 0..3 = ♠ ♣ ♦ ♥ (giống Xì dách). */
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['♠', '♣', '♦', '♥'];
export const HAND_SIZE = 3;
export const MAX_PLAYERS = 6;

export const newDeck = () => Array.from({ length: 52 }, (_, i) => i);

/* Giá trị một lá: Át = 1, 2–9 theo số, 10/J/Q/K = 0 */
export const cardPts = (id) => { const r = id >> 2; return r <= 8 ? r + 1 : 0; };
/* 3 tây: cả 3 lá đều là J, Q hoặc K */
export const isTay3 = (h) => h.length === HAND_SIZE && h.every((id) => (id >> 2) >= 10);
/* Điểm thường: tổng 3 lá, chỉ lấy hàng đơn vị (0–9) */
export const points = (h) => h.reduce((s, id) => s + cardPts(id), 0) % 10;
/* Sức mạnh để so sánh: 3 tây = 10 (hơn mọi điểm, kể cả 9), còn lại bằng điểm */
export const strength = (h) => (isTay3(h) ? 10 : points(h));
export const handName = (h) => (isTay3(h) ? '3 tây' : points(h) + ' điểm');

/* Xếp hạng cả bàn. order = danh sách cid, hands = { cid: [3 lá] }.
   Trả về rank (từ mạnh đến yếu) và winners (mọi người cùng sức mạnh cao nhất: hòa là hòa, cùng thắng). */
export function rankHands(order, hands) {
  const rank = order.map((cid) => ({ cid, s: strength(hands[cid]) })).sort((a, b) => b.s - a.s);
  const top = rank.length ? rank[0].s : -1;
  return { rank, winners: rank.filter((r) => r.s === top).map((r) => r.cid) };
}
