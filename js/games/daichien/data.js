/* Số liệu trận đấu: bản đồ, trụ, lính, tướng. Muốn cân bằng lại thì chỉ cần sửa ở file này.
   Đơn vị: khoảng cách theo "ô bản đồ" (bản đồ rộng 420, cao 1300), thời gian theo giây. Đội 0 ở dưới, đội 1 ở trên. */
export const MAP = { w: 420, h: 1300, left: 40, right: 380 };
export const SPAWN = [{ x: 210, y: 1270 }, { x: 210, y: 30 }];     // suối hồi máu của mỗi đội
export const BASE_Y = [1210, 90];
export const TOWER_Y = [915, 385];

export const FOUNTAIN_R = 95;      // đứng trong suối nhà thì hồi máu nhanh, địch bước vào suối thì bị đốt
export const RECALL_TIME = 3.5;    // thời gian "biến về"
export const WAVE_EVERY = 18;      // mỗi đợt lính cách nhau
export const SUDDEN = 300;         // sau 5 phút: tổng tiến công (lính mạnh lên, trụ và nhà chính yếu đi) để trận không kéo mãi
export const ULT_LEVEL = 4;        // cấp mở chiêu cuối
export const LEVEL = { max: 12, passive: 3, need: (lv) => 90 + 55 * (lv - 1) };

export const TOWER = { hp: 1700, r: 26, range: 160, dmg: 125, ramp: 45, interval: 1 };
export const BASE = { hp: 2000, r: 40 };

export const MINION = {
  melee: { hp: 420, atk: 22, range: 24, interval: 1, speed: 60, r: 11, xp: 34 },
  ranged: { hp: 280, atk: 30, range: 115, interval: 1.25, speed: 60, r: 10, xp: 40 },
  siege: { hp: 800, atk: 48, range: 125, interval: 1.6, speed: 54, r: 14, xp: 70, vsTower: 2 },   // xe phá trụ
};

export const FIRE = { range: 175, cos: Math.cos(0.6), time: 2.5 };      // hình quạt của chiêu phun lửa

/* aim: 'dir' = nhắm theo hướng, 'point' = chọn vùng, 'self' = quanh mình.
   dmg: [gốc, thêm mỗi cấp, phần cộng theo sức đánh] */
export const HEROES = {
  giong: {
    name: 'Thánh Gióng', role: 'Đấu sĩ', color: '#c9742f',
    hp: 1150, hpUp: 110, atk: 72, atkUp: 8, def: 0.15, range: 52, interval: 0.9, speed: 140, melee: true,
    skills: [
      { name: 'Ngựa Sắt', icon: '🐎', cd: 8, dmg: [110, 22, 0.5], aim: 'dir', range: 170, width: 26, desc: 'Cưỡi ngựa sắt lao tới, đụng ai hất lùi người đó.' },
      { name: 'Nhổ Tre', icon: '🎋', cd: 7, dmg: [120, 24], aim: 'self', range: 95, desc: 'Quét bụi tre quanh mình, gây sát thương và làm chậm.' },
      { name: 'Lửa Ngựa Sắt', icon: '🔥', cd: 38, dmg: [38, 7], aim: 'dir', range: FIRE.range, cone: true, ult: true, desc: 'Phun lửa phía trước trong 2,5 giây, vẫn đi lại được.' },
    ],
  },
  thuy: {
    name: 'Thủy Tinh', role: 'Pháp sư', color: '#1f9bb5',
    hp: 800, hpUp: 75, atk: 60, atkUp: 7, def: 0.08, range: 170, interval: 0.95, speed: 132, shotSpeed: 480,
    skills: [
      { name: 'Thủy Tiễn', icon: '💧', cd: 3.5, dmg: [140, 31], aim: 'dir', range: 310, speed: 520, width: 16, desc: 'Bắn một mũi nước, trúng kẻ đầu tiên trên đường.' },
      { name: 'Sóng Dâng', icon: '🌊', cd: 8, dmg: [105, 23], aim: 'dir', range: 230, speed: 380, width: 55, desc: 'Đẩy con sóng rộng, hất lùi và làm chậm.' },
      { name: 'Đại Hồng Thủy', icon: '⛈️', cd: 40, dmg: [295, 60], aim: 'point', range: 280, radius: 130, delay: 0.8, ult: true, desc: 'Dâng lũ xuống một vùng, sát thương lớn và làm choáng.' },
    ],
  },
  thach: {
    name: 'Thạch Sanh', role: 'Xạ thủ', color: '#4f8f3a',
    hp: 875, hpUp: 83, atk: 71, atkUp: 9, def: 0.05, range: 168, interval: 0.88, speed: 136, shotSpeed: 620,
    skills: [
      { name: 'Cung Vàng', icon: '🏹', cd: 6, dmg: [125, 28, 0.55], aim: 'dir', range: 390, speed: 700, width: 14, desc: 'Mũi tên vàng xuyên qua mọi kẻ địch.' },
      { name: 'Niêu Cơm Thần', icon: '🍚', cd: 14, heal: 0.22, aim: 'self', range: 0, desc: 'Hồi máu và chạy nhanh hơn một lúc.' },
      { name: 'Đàn Thần', icon: '🎵', cd: 42, dmg: [175, 40], aim: 'self', range: 175, ult: true, desc: 'Tiếng đàn làm choáng mọi kẻ địch xung quanh.' },
    ],
  },
};
