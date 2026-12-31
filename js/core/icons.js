/* Logo của từng trò ở trang chủ: ô vuông bo góc, màu phẳng, một hình lớn dễ nhận ra (kem + viền nâu đậm).
   Tất cả tự vẽ bằng SVG (64×64), không dùng ảnh ngoài và không phụ thuộc phông chữ của máy (trừ vài con số in đậm).
   Muốn đổi logo trò nào thì sửa đúng hàm của trò đó, muốn thêm trò mới thì thêm một dòng vào ICONS. */
const CREAM = '#fff4dc', INK = '#3a1f0f', RED = '#d62839';
const OUT = `stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;   // nét viền chung

const tile = (c, body) => `<svg class="gico" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="16" fill="${c}"/>${body}</svg>`;

/* các hình chất bài, vẽ quanh gốc (0,0), cao khoảng 10 đơn vị */
const SUIT = {
  heart: (f) => `<path d="M0 5.2C-8.6-.6-6.4-7.4 0-3.2 6.4-7.4 8.6-.6 0 5.2Z" fill="${f}"/>`,
  diamond: (f) => `<path d="M0-5.6 4.6 0 0 5.6-4.6 0Z" fill="${f}"/>`,
  spade: (f) => `<path d="M0-5.6C8.4 0 6.6 6 0 3.4-6.6 6-8.4 0 0-5.6Z" fill="${f}"/><path d="M-1.8 7 0 2.6 1.8 7Z" fill="${f}"/>`,
};
const at = (x, y, s, a, inner) => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${inner}</g>`;
const card = (x, y, a, inner, w = 22, h = 31) => at(x, y, 1, a, `<rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="3.6" fill="${CREAM}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>${inner}`);
const num = (x, y, size, fill, t) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="system-ui,'Segoe UI',Arial,sans-serif" font-weight="900" font-size="${size}" fill="${fill}">${t}</text>`;
/* nét có viền: vẽ hai lớp (nét nâu dày bên dưới, nét màu mảnh hơn bên trên) */
const line = (d, col, w) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 2.8}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const ICONS = {
  /* Đại chiến truyền thuyết: khiên vàng trước hai cây tre bắt chéo */
  daichien: () => tile('#b8342b',
    `${line('M13 52 50 13', '#7cb342', 4.4)}${line('M51 52 14 13', '#7cb342', 4.4)}
     <path d="M32 16 48 22.5V34C48 44 41 50.5 32 54 23 50.5 16 44 16 34V22.5Z" fill="#ffc933" ${OUT}/>
     <path d="M32 24 34.8 30.8 42 31.4 36.5 36 38.3 43 32 39.2 25.7 43 27.5 36 22 31.4 29.2 30.8Z" fill="${CREAM}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`),

  /* Lô tô: quả bóng bốc số */
  loto: () => tile('#e8505b',
    `<circle cx="32" cy="32" r="21.5" fill="${CREAM}" ${OUT}/>
     <circle cx="32" cy="32" r="13" fill="#fff" stroke="${INK}" stroke-width="1.8"/>
     ${num(32, 38.4, 17.5, INK, '45')}`),

  /* Bầu cua: con cua đỏ */
  baucua: () => tile('#f6b21a',
    `${line('M20 39 9.5 38 6.5 45M21.5 43.5 12 48 10.5 55M25.5 46 19 52 19 58M44 39 54.5 38 57.5 45M42.5 43.5 52 48 53.5 55M38.5 46 45 52 45 58', '#e8452c', 2.2)}
     ${line('M21.5 32.5 14 27M42.5 32.5 50 27', '#e8452c', 3.2)}
     <ellipse cx="9.4" cy="17.5" rx="4.2" ry="9" transform="rotate(-22 9.4 17.5)" fill="#e8452c" ${OUT}/>
     <ellipse cx="16.8" cy="21.4" rx="4.4" ry="7.4" transform="rotate(24 16.8 21.4)" fill="#e8452c" ${OUT}/>
     <ellipse cx="54.6" cy="17.5" rx="4.2" ry="9" transform="rotate(22 54.6 17.5)" fill="#e8452c" ${OUT}/>
     <ellipse cx="47.2" cy="21.4" rx="4.4" ry="7.4" transform="rotate(-24 47.2 21.4)" fill="#e8452c" ${OUT}/>
     ${line('M26.5 30V25M37.5 30V25', '#e8452c', 2.4)}
     <ellipse cx="32" cy="38" rx="19.5" ry="13.5" fill="#e8452c" ${OUT}/>
     <circle cx="26.5" cy="23.4" r="4.4" fill="${CREAM}" stroke="${INK}" stroke-width="2"/><circle cx="37.5" cy="23.4" r="4.4" fill="${CREAM}" stroke="${INK}" stroke-width="2"/>
     <circle cx="26.8" cy="23.9" r="1.9" fill="${INK}"/><circle cx="37.2" cy="23.9" r="1.9" fill="${INK}"/>
     <path d="M28.8 36.2Q32 39.4 35.2 36.2" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`),

  /* Ô ăn quan: bàn gỗ đặt dọc, hai ô quan hai đầu và các ô dân ở giữa */
  oanquan: () => tile('#4fa23a',
    `<rect x="17" y="5.5" width="30" height="53" rx="15" fill="#c98a4b" ${OUT}/>
     <g fill="${CREAM}" stroke="${INK}" stroke-width="1.8">
       <circle cx="25.5" cy="23" r="4.6"/><circle cx="38.5" cy="23" r="4.6"/>
       <circle cx="25.5" cy="32" r="4.6"/><circle cx="38.5" cy="32" r="4.6"/>
       <circle cx="25.5" cy="41" r="4.6"/><circle cx="38.5" cy="41" r="4.6"/>
     </g>
     <g fill="#e8505b"><circle cx="25.5" cy="23" r="1.5"/><circle cx="38.5" cy="32" r="1.5"/><circle cx="25.5" cy="41" r="1.5"/><circle cx="38.5" cy="41" r="1.5"/></g>
     <circle cx="32" cy="13" r="5.4" fill="#ffc933" stroke="${INK}" stroke-width="2"/><circle cx="32" cy="51" r="5.4" fill="#ffc933" stroke="${INK}" stroke-width="2"/>`),

  /* Cờ caro: hai dấu X và một dấu O trên lưới */
  caro: () => tile('#0f8a7e',
    '<path d="M24 10V54M40 10V54M10 24H54M10 40H54" stroke="#fff" stroke-opacity=".35" stroke-width="2"/><path d="M13 13 21 21M21 13 13 21M27 27 37 37M37 27 27 37" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><circle cx="47" cy="47" r="5" fill="none" stroke="#ffe28a" stroke-width="3.5"/>'),
  /* Cờ lật (Othello): bàn xanh, quân đen trắng xen kẽ */
  othello: () => tile('#1c7c54',
    `<path d="M32 10V54M10 32H54" stroke="#0b4a30" stroke-opacity=".55" stroke-width="2"/>
     <circle cx="22.5" cy="22.5" r="9.2" fill="#171a21" ${OUT}/><circle cx="41.5" cy="22.5" r="9.2" fill="${CREAM}" ${OUT}/>
     <circle cx="22.5" cy="41.5" r="9.2" fill="${CREAM}" ${OUT}/><circle cx="41.5" cy="41.5" r="9.2" fill="#171a21" ${OUT}/>
     <path d="M17.5 19.5C19 17.5 21 16.6 23.4 16.6" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>
     <path d="M36.5 38.5C38 36.5 40 35.6 42.4 35.6" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"/>`),
  cotuong: () => tile('#a8182d',
    '<circle cx="32" cy="32" r="21" fill="#fdf0cd"/><circle cx="32" cy="32" r="17" fill="none" stroke="#b3122a" stroke-width="2"/><text x="32" y="40" text-anchor="middle" font-family="serif" font-size="23" font-weight="700" fill="#b3122a">帥</text>'),
  /* Cờ chặt: bàn cờ chéo và hai quân */
  cochat: () => tile('#6c4df6',
    `<g fill="none" stroke="${CREAM}" stroke-linecap="round" stroke-linejoin="round">
       <rect x="13" y="13" width="38" height="38" stroke-width="3.4"/>
       <path d="M13 13 51 51M51 13 13 51" stroke-width="2.8"/>
       <path d="M32 13V51M13 32H51" stroke-width="2.8"/>
     </g>
     <circle cx="22.5" cy="41.5" r="7" fill="${CREAM}" ${OUT}/>
     <circle cx="41.5" cy="22.5" r="7" fill="#2b1b5e" ${OUT}/>`),

  /* Cá ngựa: đầu ngựa có bờm, dây cương và con xúc xắc */
  cangua: () => tile('#0f9eb0',
    `<path d="M36 7.6C44.8 11.2 51.8 21.2 55.6 32.6 57 38.6 57.8 49 58.8 57.4H52C51.6 50.4 50.8 44 49.4 38.4 47 27.6 43 19 36.6 12.8Z" fill="${INK}"/>
     <path d="M30.5 13.5 33.6 5.4 38 14C45 17 51 28 52.6 40 53.4 47 55 52 56 57H33C33.6 52.6 36 49.6 35.4 45.4 31 47.6 24 47.8 19.6 46 16.2 45.2 13.6 43.4 12.6 40.6 11.6 38 12.6 35.2 15.2 33.4Z" fill="#c47a35" ${OUT}/>
     <path d="M14 34.2C19 33.4 23.4 35.6 25 39.2" fill="none" stroke="${RED}" stroke-width="3" stroke-linecap="round"/>
     <circle cx="28" cy="23.4" r="3.1" fill="${CREAM}" stroke="${INK}" stroke-width="1.4"/><circle cx="28.3" cy="23.7" r="1.7" fill="${INK}"/>
     <ellipse cx="14.8" cy="39" rx="1.1" ry="1.7" transform="rotate(-30 14.8 39)" fill="${INK}"/>
     <g transform="translate(14 50) rotate(-12)"><rect x="-8" y="-8" width="16" height="16" rx="3.6" fill="${CREAM}" stroke="${INK}" stroke-width="2.2"/><g fill="${INK}"><circle cx="-3.6" cy="-3.6" r="1.6"/><circle cx="3.6" cy="3.6" r="1.6"/><circle cx="0" cy="0" r="1.6"/><circle cx="3.6" cy="-3.6" r="1.6"/><circle cx="-3.6" cy="3.6" r="1.6"/></g></g>`),

  /* Cờ vua: quân vua */
  covua: () => tile('#3a6df0',
    `<path d="M32 17C23.4 17 19 23 20.6 30.2 21.6 34.2 24.4 36.2 26 38.4L21.4 50H42.6L38 38.4C39.6 36.2 42.4 34.2 43.4 30.2 45 23 40.6 17 32 17Z" fill="${CREAM}" ${OUT}/>
     <path d="M26.2 37.6H37.8" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
     <path d="M30 4.6h4v3.8h3.8v4H34V17h-4v-4.6h-3.8v-4H30Z" fill="${CREAM}" ${OUT}/>
     <rect x="15.5" y="49.5" width="33" height="8" rx="3.6" fill="${CREAM}" ${OUT}/>`),

  /* Cờ thú: đầu sư tử */
  cothu: () => tile('#5b8c2a',
    `<path d="M32 6 39.5 11 48.5 11 51.5 19.5 58 26 55 34.5 57 43.5 49 47.5 45 55.5 36 54.5 32 58 28 54.5 19 55.5 15 47.5 7 43.5 9 34.5 6 26 12.500 19.5 15.5 11 24.5 11Z" fill="#e8872c" ${OUT}/>
     <circle cx="19" cy="20" r="5.6" fill="#f6b84a" ${OUT}/><circle cx="45" cy="20" r="5.6" fill="#f6b84a" ${OUT}/>
     <ellipse cx="32" cy="34" rx="16.5" ry="17.5" fill="#f6c766" ${OUT}/>
     <ellipse cx="32" cy="43" rx="10" ry="7.4" fill="${CREAM}" stroke="${INK}" stroke-width="1.8"/>
     <circle cx="25.5" cy="30" r="2.6" fill="${INK}"/><circle cx="38.5" cy="30" r="2.6" fill="${INK}"/>
     <path d="M28.4 37.6H35.6L32 41.6Z" fill="${INK}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
     <path d="M32 41.6V44.4M32 44.4Q29 47.6 26 45M32 44.4Q35 47.6 38 45" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round"/>`),

  /* Bi-a: bi số 8 và bi cái */
  bida: () => tile('#b4652b',
    `<circle cx="27" cy="29" r="19" fill="#1d1d22" ${OUT}/>
     <circle cx="27" cy="29" r="8.8" fill="${CREAM}" stroke="${INK}" stroke-width="1.8"/>
     ${num(27, 34.6, 14, INK, '8')}
     <ellipse cx="19.4" cy="19.6" rx="4.8" ry="3" transform="rotate(-35 19.4 19.6)" fill="#fff" opacity=".5"/>
     <circle cx="46.5" cy="46.5" r="11.5" fill="${CREAM}" ${OUT}/>
     <ellipse cx="42.6" cy="42.2" rx="3.2" ry="2" transform="rotate(-35 42.6 42.2)" fill="#fff" opacity=".95"/>`),

  /* Tiến lên: ba lá bài xòe quạt */
  tienlen: () => tile('#c2255c',
    `${at(32, 58, 1, -31, card(0, -22, 0, at(-4.5, -7.5, 1.1, 0, SUIT.spade(INK)), 22, 31))}
     ${at(32, 58, 1, 31, card(0, -22, 0, at(4.5, -7.5, 1.1, 0, SUIT.diamond(RED)), 22, 31))}
     ${at(32, 58, 1, 0, card(0, -23, 0, at(0, -2, 1.55, 0, SUIT.heart(RED)), 22, 31))}`),

  /* Xì dách: lá Ách và lá mười */
  xidach: () => tile('#1d8a57',
    `${card(21.5, 34, -13, num(-2.5, 5, 15, INK, '10'), 23, 34)}
     ${card(43, 32, 10, `${num(-4.2, -4.2, 14, RED, 'A')}${at(0, 5.6, 1.8, 0, SUIT.heart(RED))}`, 23, 34)}`),

  /* Bài cào: ba lá J, Q, K xòe quạt (bộ 3 tây) */
  baicao: () => tile('#e8590c',
    `${at(32, 58, 1, -30, card(0, -22, 0, num(0, 6, 16, INK, 'J'), 22, 31))}
     ${at(32, 58, 1, 30, card(0, -22, 0, num(0, 6, 16, RED, 'Q'), 22, 31))}
     ${at(32, 58, 1, 0, card(0, -23, 0, num(0, 6.5, 18, INK, 'K'), 22, 31))}`),

  /* Bắn tàu: chiến hạm trên sóng biển, kèm tâm ngắm */
  bantau: () => tile('#2b7fc0',
    `<circle cx="47" cy="17" r="10" fill="none" stroke="${CREAM}" stroke-width="2.6"/>
     <circle cx="47" cy="17" r="3.4" fill="${RED}" stroke="${INK}" stroke-width="1.6"/>
     <path d="M47 4V10M47 24V30M34 17H40M54 17H60" stroke="${CREAM}" stroke-width="2.6" stroke-linecap="round"/>
     <path d="M7 38H57L51 49H14Z" fill="#46556b" ${OUT}/>
     <rect x="16" y="30" width="22" height="8" rx="2" fill="${CREAM}" ${OUT}/>
     <rect x="23" y="22" width="9" height="8" rx="2" fill="${CREAM}" ${OUT}/>
     <path d="M27.5 22V14" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
     <path d="M28 14.4 34 16.4 28 18.4Z" fill="${RED}" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round"/>
     ${line('M38 34 50 29', INK, 2.4)}
     <path d="M3 56Q9 51.5 15 56T27 56T39 56T51 56T61 55" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.6" stroke-linecap="round"/>`),

  /* Poker: đồng chip */
  poker: () => tile('#2d3561',
    `<circle cx="32" cy="32" r="22" fill="${CREAM}" ${OUT}/>
     <circle cx="32" cy="32" r="16" fill="none" stroke="${RED}" stroke-width="5.4" stroke-dasharray="8.1 4.6" transform="rotate(-8 32 32)"/>
     <circle cx="32" cy="32" r="10.8" fill="${CREAM}" stroke="${INK}" stroke-width="1.8"/>
     ${at(32, 32.5, 1.45, 0, SUIT.spade(INK))}`),

  /* Binh xập xám: 13 lá xếp ba chi (3 – 5 – 5) */
  binh: () => tile('#8a3d91', [[3, 13.5, 'shd'], [5, 32, 'dshds'], [5, 50.5, 'hsdsh']].map(([n, y, s]) =>
    [...s.slice(0, n)].map((k, i) => card(32 + (i - (n - 1) / 2) * 9.6, y, 0,
      at(-0.6, 0, 0.66, 0, k === 's' ? SUIT.spade(INK) : k === 'h' ? SUIT.heart(RED) : SUIT.diamond(RED)), 11.6, 16)).join('')).join('')),

  /* Domino: hai quân nghiêng */
  domino: () => {
    const domi = (x, y, a, pips) => at(x, y, 1, a, `<rect x="-11" y="-20" width="22" height="40" rx="5" fill="${CREAM}" ${OUT}/><path d="M-7 0H7" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>${pips.map(([px, py, f]) => `<circle cx="${px}" cy="${py}" r="2.5" fill="${f || INK}"/>`).join('')}`);
    return tile('#4a5a70',
      `${domi(20.5, 29, -14, [[-5, -15], [5, -15], [0, -10], [-5, -5], [5, -5], [-5, 5, RED], [0, 10, RED], [5, 15, RED]])}
       ${domi(44.5, 36, 13, [[-5, -15, RED], [5, -5, RED], [-5, 5], [5, 5], [-5, 10], [5, 10], [-5, 15], [5, 15]])}`);
  },
};

/* chuỗi SVG logo của trò id; trò chưa có logo thì trả về chuỗi rỗng (trang chủ sẽ dùng biểu tượng chữ cũ) */
export const gameIcon = (id) => (ICONS[id] ? ICONS[id]() : '');
export const iconIds = () => Object.keys(ICONS);
