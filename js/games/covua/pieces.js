/* Quân cờ vẽ bằng SVG (45×45), tự thiết kế, không phụ thuộc phông chữ của điện thoại.
   Màu quân lấy từ CSS: .cvpc.w / .cvpc.b (biến --cvf nền, --cvs viền, --cvd nét chi tiết).
   Mọi quân dùng chung MỘT đế (BASE): loe từ thân xuống rồi thành bệ phẳng cùng rộng, cùng cao.
   Thân và đế liền một khối: pieceSvg vẽ viền cho cả khối trước, rồi mới tô màu đè lên, nên không còn nét viền ngăn giữa thân và đế. */
const BASE = 'M15.6 31.2c0 3.6-4.6 3.5-4.6 7.6v2.7h23v-2.7c0-4.1-4.6-4-4.6-7.6z';

const SHAPES = {
  p: `<path class="pf" d="M22.5 18.5c-3.4 0-5.3 2.2-5.3 4.7 0 2 1.2 3.4 2.4 4.4-3.6 1.8-6 4.6-6 8.2h17.8c0-3.6-2.4-6.4-6-8.2 1.2-1 2.4-2.4 2.4-4.4 0-2.5-1.9-4.7-5.3-4.7z"/>
      <circle class="pf" cx="22.5" cy="13.6" r="5.2"/>
      <path class="pf" d="${BASE}"/>`,
  r: `<path class="pf" d="M14.9 36.2V19.5h15.2v16.7z"/>
      <path class="pf" d="M13 20.5V10.5h4.3v3.4h3.4v-3.4h3.6v3.4h3.4v-3.4H32v10z"/>
      <path class="dt" d="M14.6 24.7h15.8M14.6 29h15.8"/>
      <path class="pf" d="${BASE}"/>`,
  b: `<path class="pf" d="M22.5 8.5c-5.3 3.4-8.4 7.6-8.4 12 0 2.7 1.5 4.6 3.3 6-1.8 1.7-3.6 3.4-3.6 6.3v3h17.4v-3c0-2.9-1.8-4.6-3.6-6.3 1.8-1.4 3.3-3.3 3.3-6 0-4.4-3.1-8.6-8.4-12z"/>
      <circle class="pf" cx="22.5" cy="8" r="2.8"/>
      <path class="dt" d="M26 14.5l-5 6.5M19.5 29.5h6"/>
      <path class="pf" d="${BASE}"/>`,
  n: `<path class="pf" d="M14.5 36.2c-.2-6 .6-10.4 4.6-14.2-2.6-.3-4.6-.9-6.4-2.1-1.6-1.1-2.6-2.4-2.4-3.9.2-1.5 1.5-2.3 3.1-3.4L16 9.4l2.5 1.2L20.3 7l1.7 2.3c7.4.8 13.4 6.6 13.9 14.7.3 4.7-1.3 8.6-2.4 12.2z"/>
      <circle class="dtf" cx="18.7" cy="14.6" r="1.35"/>
      <path class="dt" d="M10.8 17.9l2.4-.6M22.2 14.4c3 1.3 5.2 3.3 6.3 6.9"/>
      <path class="pf" d="${BASE}"/>`,
  q: `<path class="pf" d="M13.8 36.2L10.2 17.6l7.1 7 5.2-13.4 5.2 13.4 7.1-7-3.6 18.6z"/>
      <circle class="pf" cx="10" cy="15.6" r="2.3"/><circle class="pf" cx="16.9" cy="10.4" r="2.3"/><circle class="pf" cx="22.5" cy="8.2" r="2.3"/><circle class="pf" cx="28.1" cy="10.4" r="2.3"/><circle class="pf" cx="35" cy="15.6" r="2.3"/>
      <path class="pf" d="${BASE}"/>`,
  k: `<path class="dt2" d="M22.5 3.6v8.6M18.4 7.6h8.2"/>
      <path class="pf" d="M22.5 13.6c-4.5 0-7.6 3.2-7.6 7.4 0 2.6 1.2 4.6 2.8 6-3.8 1.8-7 4.8-7 9.2h23.6c0-4.4-3.2-7.4-7-9.2 1.6-1.4 2.8-3.4 2.8-6 0-4.2-3.1-7.4-7.6-7.4z"/>
      <path class="pf" d="${BASE}"/>`,
};

/* lớp viền: mọi hình tô màu (class pf) vẽ lại một lần nữa với nét viền dày, đặt dưới lớp tô */
const OUTLINE = (s) => (s.match(/<(?:path|circle) class="pf"[^>]*\/>/g) || []).map((e) => e.replace('class="pf"', 'class="po"')).join('');

/* chuỗi SVG của quân ch ('P'..'K' trắng, 'p'..'k' đen) */
export function pieceSvg(ch, cls = '', style = '') {
  const k = ch.toLowerCase(), c = ch < 'a' ? 'w' : 'b';
  return `<svg class="cvpc ${c} ${cls}" viewBox="0 0 45 45" aria-hidden="true"${style ? ` style="${style}"` : ''}>${OUTLINE(SHAPES[k])}${SHAPES[k]}</svg>`;
}
export const PROMO_PIECES = ['q', 'r', 'b', 'n'];
