/* Vẽ bi-a như quả cầu thật: mỗi bi có một hướng xoay (ma trận 3×3), bi lăn thì số và sọc lăn theo,
   bi cái có các chấm đỏ để nhìn thấy xoáy (đánh cao, đánh thấp, lệch).
   Chỉ để vẽ cho đẹp: không ảnh hưởng luật hay vật lý. Mỗi điểm ảnh của quả cầu được tính riêng rồi dán lên canvas chính. */

export const COLORS = ['#f4f1e6', '#f2c40f', '#1f4fc0', '#d92d2d', '#5b2a8a', '#f07a1a', '#1c8040', '#8c1b24', '#161616'];
export const colorOf = (id) => COLORS[id > 8 ? id - 8 : id];
const RGB = COLORS.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);

/* Hướng xoay ban đầu: số quay mặt về phía người chơi, sọc nằm ngang. Ma trận biến toạ độ trên quả bi → toạ độ màn hình (X phải, Y lên, Z hướng ra người xem). */
export const oriNew = () => [0, 1, 0, 0, 0, 1, 1, 0, 0];

/* Xoay thêm một góc nhỏ quanh trục (wx, wy, wz) (rad/s) trong dt giây, rồi chuẩn hoá lại cho khỏi lệch dần. Sửa trực tiếp m, trả về true nếu có đổi. */
export function spinOri(m, wx, wy, wz, dt) {
  let th = Math.sqrt(wx * wx + wy * wy + wz * wz) * dt;
  if (th < 1e-4) return false;
  if (th > 0.9) { dt *= 0.9 / th; th = 0.9; }
  const k = dt / th;                                              // = 1 / |ω|
  const ax = wx * k, ay = wy * k, az = wz * k, c = Math.cos(th), s = Math.sin(th), t = 1 - c;
  const r0 = t * ax * ax + c, r1 = t * ax * ay - s * az, r2 = t * ax * az + s * ay;
  const r3 = t * ax * ay + s * az, r4 = t * ay * ay + c, r5 = t * ay * az - s * ax;
  const r6 = t * ax * az - s * ay, r7 = t * ay * az + s * ax, r8 = t * az * az + c;
  const o = m.slice();
  for (let col = 0; col < 3; col++) {
    const a = o[col], b = o[3 + col], d = o[6 + col];
    m[col] = r0 * a + r1 * b + r2 * d; m[3 + col] = r3 * a + r4 * b + r5 * d; m[6 + col] = r6 * a + r7 * b + r8 * d;
  }
  /* trực chuẩn hoá theo cột */
  let c0x = m[0], c0y = m[3], c0z = m[6], n0 = Math.sqrt(c0x * c0x + c0y * c0y + c0z * c0z) || 1; c0x /= n0; c0y /= n0; c0z /= n0;
  let c1x = m[1], c1y = m[4], c1z = m[7]; const dp = c0x * c1x + c0y * c1y + c0z * c1z; c1x -= dp * c0x; c1y -= dp * c0y; c1z -= dp * c0z;
  const n1 = Math.sqrt(c1x * c1x + c1y * c1y + c1z * c1z) || 1; c1x /= n1; c1y /= n1; c1z /= n1;
  m[0] = c0x; m[3] = c0y; m[6] = c0z; m[1] = c1x; m[4] = c1y; m[7] = c1z;
  m[2] = c0y * c1z - c0z * c1y; m[5] = c0z * c1x - c0x * c1z; m[8] = c0x * c1y - c0y * c1x;
  return true;
}

/* chữ số trên mặt bi: ảnh độ đậm 48×48 cho từng số, tạo một lần */
const TEX = 48, glyphs = [];
function glyph(id) {
  if (glyphs[id]) return glyphs[id];
  const cv = document.createElement('canvas'); cv.width = cv.height = TEX;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = '#fff'; c.fillRect(0, 0, TEX, TEX);
  c.fillStyle = '#000'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '800 ' + (id > 9 ? 27 : 34) + 'px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  c.fillText(String(id), TEX / 2, TEX / 2 + 2);
  if (id === 6 || id === 9) c.fillRect(TEX / 2 - 7, TEX - 8, 14, 3);        // gạch chân để khỏi nhầm 6 với 9 khi bi đang xoay
  const d = c.getImageData(0, 0, TEX, TEX).data, out = new Uint8Array(TEX * TEX);
  for (let i = 0; i < out.length; i++) out[i] = 255 - d[i * 4];
  return (glyphs[id] = out);
}

const LX = -0.42, LY = 0.5, LZ = 0.76, LN = Math.sqrt(LX * LX + LY * LY + LZ * LZ), lx = LX / LN, ly = LY / LN, lz = LZ / LN;   // ánh sáng từ trên-trái
const HX = lx, HY = ly, HZ = lz + 1, HN = Math.sqrt(HX * HX + HY * HY + HZ * HZ), hx = HX / HN, hy = HY / HN, hz = HZ / HN;       // vector nửa đường cho điểm sáng bóng
const DISC = 0.86, DISC_R = Math.sqrt(1 - DISC * DISC);                                                                      // mặt số: bán kính góc ≈ 31°
const BAND = 0.58;                                                                                                          // nửa bề rộng dải sọc

const sprites = new Map();
/* Trả về canvas nhỏ chứa quả bi id với hướng xoay m, bán kính rpx (điểm ảnh thiết bị). Dùng lại bản cũ nếu ver chưa đổi. */
export function ballSprite(id, m, rpx, ver, tag = '') {
  const key = tag + id + ':' + Math.round(rpx * 10);
  let sp = sprites.get(key);
  if (!sp) {
    const n = Math.ceil(rpx) * 2 + 4, cv = document.createElement('canvas'); cv.width = cv.height = n;
    const cx = cv.getContext('2d');
    sp = { cv, cx, img: cx.createImageData(n, n), n, ver: -1, r: rpx };
    sprites.set(key, sp);
  }
  if (sp.ver === ver && ver >= 0) return sp;
  sp.ver = ver;
  const n = sp.n, data = sp.img.data, c0 = n / 2, g = id > 0 ? glyph(id) : null;
  const base = RGB[id > 8 ? id - 8 : id], white = RGB[0], stripe = id >= 9;
  const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7], m8 = m[8];
  for (let py = 0; py < n; py++) {
    for (let px = 0; px < n; px++) {
      const o = (py * n + px) * 4;
      let X = (px + 0.5 - c0) / rpx, Y = -(py + 0.5 - c0) / rpx;
      const d2 = X * X + Y * Y, dist = Math.sqrt(d2);
      const alpha = (1 - dist) * rpx + 0.5;
      if (alpha <= 0) { data[o + 3] = 0; continue; }
      if (dist > 1) { X /= dist; Y /= dist; }
      const Z = dist >= 1 ? 0 : Math.sqrt(1 - d2);
      /* toạ độ trên quả bi (xoay ngược lại) */
      const bx = m0 * X + m3 * Y + m6 * Z, by = m1 * X + m4 * Y + m7 * Z, bz = m2 * X + m5 * Y + m8 * Z;
      let r, gg, b;
      if (id === 0) {
        r = white[0]; gg = white[1]; b = white[2];
        const mx = Math.max(Math.abs(bx), Math.abs(by), Math.abs(bz));
        if (mx > 0.972) { const t = Math.min(1, (mx - 0.972) / 0.016); r += (205 - r) * t; gg += (40 - gg) * t; b += (45 - b) * t; }   // chấm đỏ
      } else {
        if (stripe && Math.abs(bz) > BAND) { r = white[0]; gg = white[1]; b = white[2]; } else { r = base[0]; gg = base[1]; b = base[2]; }
        const ax = bx < 0 ? -bx : bx;
        if (ax > DISC) {
          const u = (bx > 0 ? by : -by) / DISC_R, v = bz / DISC_R, dd = Math.sqrt(u * u + v * v);
          if (dd < 1.08) {
            const cov = Math.min(1, Math.max(0, (1 - dd) * DISC_R * rpx * 1.6 + 0.5));
            let ink = 0;
            if (dd < 1) { const iu = Math.floor(((u + 1) / 2) * TEX), iv = Math.floor(((1 - v) / 2) * TEX); ink = g[(iv < 0 ? 0 : iv > TEX - 1 ? TEX - 1 : iv) * TEX + (iu < 0 ? 0 : iu > TEX - 1 ? TEX - 1 : iu)] / 255; }
            const dr = 247 * (1 - ink) + 16 * ink, dg = 244 * (1 - ink) + 16 * ink, db = 234 * (1 - ink) + 16 * ink;
            r += (dr - r) * cov; gg += (dg - gg) * cov; b += (db - b) * cov;
          }
        }
      }
      /* ánh sáng */
      const diff = Math.max(0, X * lx + Y * ly + Z * lz), sh = 0.36 + 0.7 * diff;
      const rim = 0.8 + 0.2 * Z;
      const nh = Math.max(0, X * hx + Y * hy + Z * hz), spec = Math.pow(nh, 64) * 140;
      r = r * sh * rim + spec; gg = gg * sh * rim + spec; b = b * sh * rim + spec;
      data[o] = r > 255 ? 255 : r; data[o + 1] = gg > 255 ? 255 : gg; data[o + 2] = b > 255 ? 255 : b;
      data[o + 3] = alpha >= 1 ? 255 : Math.round(alpha * 255);
    }
  }
  sp.cx.putImageData(sp.img, 0, 0);
  return sp;
}
