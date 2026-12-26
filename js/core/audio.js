/* Âm thanh: tổng hợp bằng Web Audio, không cần file nhạc */
import { sendTo } from './host.js';
import { G } from './state.js';

/* =====================================================================
   Âm thanh: tổng hợp hoàn toàn bằng Web Audio, không cần file nhạc
   ===================================================================== */
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const TRACK_INFO = { jazz: 'Casino Jazz', lofi: 'Lofi Đêm', synth: 'Neon Synth', xuan: 'Hội Xuân' };
export const THEME_TRACK = { casino: 'jazz', neon: 'synth', giay: 'xuan', dem: 'lofi' };
export const FILE_TRACK = 'jazz';                  // bản nhạc (giao diện VIP) sẽ phát file mp3 thay cho nhạc tự sinh
export const FILE_URL = 'audio/vip.mp3';           // đường dẫn file mp3, tính từ index.html
export const FILE_GAIN = 0.6;                      // độ to của file mp3 so với nhạc tự sinh (chỉnh nếu thấy to/nhỏ quá)
export const DUCKS = { win: 1.8, kinh: 1.0, chat: 1.0, other: 1.0 };      // hiệu ứng nào làm nhạc nền nhỏ lại một lúc
export const QUAL = { maj7: [0, 4, 7, 11], dom7: [0, 4, 7, 10], min7: [0, 3, 7, 10], maj: [0, 4, 7], min: [0, 3, 7] };
export const EXT = { maj7: [0, 2, 4, 7, 9, 11], dom7: [0, 2, 4, 7, 9, 10], min7: [0, 2, 3, 7, 9, 10] };
export function nearPick(pool, from, avoid) {
  const s = pool.slice().sort((a, b) => Math.abs(a - from) - Math.abs(b - from)).filter((n) => n !== avoid);
  return s[Math.floor(Math.random() * Math.min(3, s.length))];
}

export function makeEngine(ctx, dest) {
  const curve = (v) => Math.pow(Math.max(0, Math.min(1, v)), 1.6);
  const out = ctx.createGain(); out.gain.value = 0.85;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
  const mk = ctx.createGain(); mk.gain.value = 1.7;            // bù lại âm lượng sau bộ nén
  const sat = ctx.createWaveShaper(), cv = new Float32Array(2048);   // chặn vỡ tiếng khi nhiều âm chồng nhau
  for (let i = 0; i < cv.length; i++) { const x = i / (cv.length - 1) * 2 - 1; cv[i] = 0.95 * Math.tanh(x / 0.95); }
  sat.curve = cv; sat.oversample = '2x';
  out.connect(comp); comp.connect(mk); mk.connect(sat); sat.connect(dest);
  const sfxBus = ctx.createGain(), musMaster = ctx.createGain();
  sfxBus.connect(out); musMaster.connect(out);
  sfxBus.gain.value = curve(0.7); musMaster.gain.value = curve(0.5) * 0.8;
  let musVol = 0.5;

  function makeEcho(into, time, fb, cutoff) {
    const send = ctx.createGain(), d = ctx.createDelay(1.0), g = ctx.createGain(), f = ctx.createBiquadFilter();
    d.delayTime.value = time; g.gain.value = fb; f.type = 'lowpass'; f.frequency.value = cutoff;
    send.connect(d); d.connect(f); f.connect(g); g.connect(d); f.connect(into);
    return send;
  }
  const sfxEcho = makeEcho(sfxBus, 0.17, 0.28, 3200);

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  // một nốt: o = { f, to, glide, t, dur, type, vol, a, lp, lpTo, q, detune, send, sendTo, bus }
  function tone(o) {
    const t = o.t, a = o.a == null ? 0.004 : o.a, dur = o.dur, bus = o.bus || sfxBus;
    const os = ctx.createOscillator(), g = ctx.createGain();
    os.type = o.type || 'sine';
    os.frequency.setValueAtTime(o.f, t);
    if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
    if (o.detune) os.detune.value = o.detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol == null ? 0.2 : o.vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.01));
    let node = os;
    if (o.lp) {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = o.q || 0.7;
      lp.frequency.setValueAtTime(o.lp, t);
      if (o.lpTo) lp.frequency.exponentialRampToValueAtTime(o.lpTo, t + dur);
      os.connect(lp); node = lp;
    }
    node.connect(g); g.connect(bus);
    if (o.send) { const s = ctx.createGain(); s.gain.value = o.send; g.connect(s); s.connect(o.sendTo || sfxEcho); }
    os.start(t); os.stop(t + Math.max(dur, a + 0.01) + 0.06);
  }
  // một tiếng ồn lọc (trống, xập xòe, lá bài…): o = { t, dur, vol, type, f, to, q, a, bus }
  function noise(o) {
    const t = o.t, dur = o.dur, bus = o.bus || sfxBus;
    const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    src.buffer = noiseBuf; src.loop = true;
    f.type = o.type || 'bandpass'; f.Q.value = o.q || 0.8; f.frequency.setValueAtTime(o.f || 2000, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol == null ? 0.2 : o.vol, t + (o.a || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
  }

  // một viên sỏi nhỏ chạm mặt gỗ: v = độ to, f0 = độ trong (cao thấp), mỗi viên lệch nhẹ để nghe tự nhiên
  function pebble(t, v = 1, f0 = 3200) {
    const f = f0 * rnd(0.8, 1.25);
    noise({ t, dur: 0.018, vol: 0.15 * v, type: 'bandpass', f, q: 3, a: 0.001 });
    tone({ f: f * 0.55, to: f * 0.4, t, dur: 0.022, vol: 0.09 * v, a: 0.001 });
  }

  /* ---------------- hiệu ứng ---------------- */
  const SFX = {
    click(t) { tone({ f: 1500, to: 900, t, dur: 0.035, type: 'triangle', vol: 0.14 }); },
    mark(t) { tone({ f: 520, to: 880, t, dur: 0.08, vol: 0.22 }); },
    unmark(t) { tone({ f: 700, to: 380, t, dur: 0.07, vol: 0.16 }); },
    select(t) { tone({ f: 760, t, dur: 0.05, type: 'triangle', vol: 0.14 }); },
    err(t) {
      tone({ f: 170, t, dur: 0.14, type: 'sawtooth', vol: 0.12, lp: 900 });
      tone({ f: 150, t: t + 0.13, dur: 0.18, type: 'sawtooth', vol: 0.12, lp: 800 });
    },
    ball(t) {            // bóng lăn rồi "ting"
      for (let i = 0; i < 7; i++) tone({ f: rnd(900, 1400), t: t + i * 0.045, dur: 0.025, type: 'square', vol: 0.05, lp: 3000 });
      const f = 660 + Math.floor(Math.random() * 4) * 55, t2 = t + 0.32;
      tone({ f, t: t2, dur: 0.9, vol: 0.26, send: 0.25 });
      tone({ f: f * 2.01, t: t2, dur: 0.5, vol: 0.12 });
      tone({ f: f * 3.02, t: t2, dur: 0.25, vol: 0.06 });
    },
    kinh(t) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ f, t: t + i * 0.07, dur: 0.35, type: 'triangle', vol: 0.22, send: 0.2 }));
      tone({ f: 1568, t: t + 0.3, dur: 0.5, vol: 0.1 });
    },
    win(t) {
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone({ f, t: t + i * 0.09, dur: 0.5, type: 'triangle', vol: 0.2, send: 0.25 }));
      [523.25, 659.25, 783.99].forEach((f) => tone({ f, t: t + 0.6, dur: 1.3, type: 'sawtooth', vol: 0.06, lp: 1800, a: 0.03 }));
      for (let i = 0; i < 6; i++) tone({ f: rnd(2400, 4200), t: t + 0.7 + i * 0.07, dur: 0.12, vol: 0.05 });
    },
    other(t) {
      tone({ f: 523.25, t, dur: 0.25, type: 'triangle', vol: 0.14 });
      tone({ f: 392, t: t + 0.13, dur: 0.4, type: 'triangle', vol: 0.12 });
    },
    join(t) { tone({ f: 659.25, t, dur: 0.18, vol: 0.18 }); tone({ f: 880, t: t + 0.09, dur: 0.3, vol: 0.18 }); },
    leave(t) { tone({ f: 880, t, dur: 0.18, vol: 0.15 }); tone({ f: 659.25, t: t + 0.09, dur: 0.3, vol: 0.15 }); },
    start(t) {
      noise({ t, dur: 0.35, vol: 0.07, type: 'bandpass', f: 400, to: 3500, q: 1.2 });
      tone({ f: 784, t: t + 0.3, dur: 0.4, type: 'triangle', vol: 0.18 });
    },
    deal(t) { for (let i = 0; i < 8; i++) noise({ t: t + i * 0.075, dur: 0.05, vol: 0.12, type: 'bandpass', f: rnd(2600, 3400), q: 1.5 }); },
    play(t) { noise({ t, dur: 0.09, vol: 0.2, type: 'bandpass', f: 1500, q: 0.9 }); tone({ f: 160, to: 70, t, dur: 0.07, vol: 0.25 }); },
    pass(t) { tone({ f: 330, to: 220, t, dur: 0.14, vol: 0.16 }); },
    chat(t) {            // chặt!
      tone({ f: 140, to: 40, t, dur: 0.5, vol: 0.5 });
      noise({ t, dur: 0.4, vol: 0.22, type: 'highpass', f: 1800, q: 0.7 });
      tone({ f: 220, t: t + 0.05, dur: 0.6, type: 'sawtooth', vol: 0.1, lp: 1400 });
      tone({ f: 233.1, t: t + 0.05, dur: 0.6, type: 'sawtooth', vol: 0.1, lp: 1400 });
    },
    turn(t) { tone({ f: 880, t, dur: 0.16, vol: 0.16 }); tone({ f: 1318.5, t: t + 0.1, dur: 0.28, vol: 0.16 }); },
    react(t) { tone({ f: 420, to: 1200, t, dur: 0.06, vol: 0.18 }); },

    /* ---- Bi-a ---- (k = độ mạnh 0..1: nhẹ thì nhỏ và trầm hơn) */
    cue(t, k = 1) {      // đầu cơ da chạm bi cái: "tạch" khô, kèm tiếng thân cơ gỗ
      noise({ t, dur: 0.012, vol: 0.07 + 0.13 * k, type: 'bandpass', f: 3600, q: 1.4, a: 0.001 });
      tone({ f: 2300 + 500 * k, to: 1400, t, dur: 0.03, type: 'triangle', vol: 0.03 + 0.09 * k, a: 0.001 });
      tone({ f: 310, to: 150, t, dur: 0.08, vol: 0.05 + 0.13 * k, a: 0.002 });
      noise({ t, dur: 0.05, vol: 0.015 + 0.035 * k, type: 'lowpass', f: 1100 });
    },
    tock(t, k = 1) {     // bi chạm bi: "cạch" trong, cứng như nhựa
      const j = rnd(0.96, 1.05);
      noise({ t, dur: 0.012, vol: 0.05 + 0.1 * k, type: 'highpass', f: 3500, q: 0.7, a: 0.001 });
      tone({ f: (2650 + 450 * k) * j, t, dur: 0.05, vol: 0.03 + 0.1 * k, a: 0.001 });
      tone({ f: (4200 + 500 * k) * j, t, dur: 0.028, vol: 0.015 + 0.045 * k, a: 0.001 });
      tone({ f: 900 + 300 * k, to: 600, t, dur: 0.035, type: 'triangle', vol: 0.02 + 0.07 * k, a: 0.001 });
    },
    rail(t, k = 1) {     // bi đập băng: "thịch" bịt tiếng của đệm cao su
      tone({ f: 150 + 50 * k, to: 70 + 20 * k, t, dur: 0.09, vol: 0.05 + 0.15 * k, a: 0.002 });
      noise({ t, dur: 0.06, vol: 0.02 + 0.05 * k, type: 'lowpass', f: 650 + 300 * k });
      tone({ f: 520, to: 340, t, dur: 0.03, type: 'triangle', vol: 0.01 + 0.03 * k, a: 0.001 });
    },
    pocket(t) {          // bi rơi lỗ: "bịch", lăn trong ống rồi va vào các bi trong máng
      tone({ f: 170, to: 85, t, dur: 0.13, vol: 0.22, a: 0.004 });
      noise({ t: t + 0.02, dur: 0.34, vol: 0.06, type: 'bandpass', f: 520, to: 260, q: 1.2, a: 0.05 });
      tone({ f: 1500, to: 900, t: t + 0.36, dur: 0.04, type: 'triangle', vol: 0.07, a: 0.001 });
      tone({ f: 1250, to: 800, t: t + 0.43, dur: 0.035, type: 'triangle', vol: 0.045, a: 0.001 });
    },

    /* ---- Ô ăn quan: sỏi trên mặt gỗ/đất ---- */
    sow(t, k = 1) {      // thả một viên vào ô: "tạch" rồi lăn lách tách
      pebble(t, 0.9 + 0.3 * k, 3400);
      pebble(t + rnd(0.025, 0.045), 0.4, 4300);
      if (Math.random() < 0.45) pebble(t + rnd(0.06, 0.09), 0.25, 3800);
      tone({ f: 230, to: 150, t, dur: 0.045, vol: 0.05, a: 0.002 });
    },
    pickup(t) {          // vốc cả nắm sỏi lên: lạo xạo
      noise({ t, dur: 0.22, vol: 0.08, type: 'bandpass', f: 1300, to: 2600, q: 0.9, a: 0.02 });
      for (let i = 0; i < 6; i++) pebble(t + rnd(0, 0.2), 0.55 * (1 - i / 9), rnd(2800, 4200));
    },
    scoop(t) {           // gom sỏi vừa ăn về: nhiều viên lăn vào nhau
      noise({ t, dur: 0.3, vol: 0.05, type: 'bandpass', f: 1800, to: 900, q: 0.9, a: 0.02 });
      for (let i = 0; i < 9; i++) pebble(t + i * 0.03 + rnd(0, 0.02), 0.8 * (1 - i / 14), rnd(2600, 4000));
      tone({ f: 200, to: 110, t: t + 0.05, dur: 0.08, vol: 0.14, a: 0.003 });
    },
    scoopq(t) {          // ăn được quan: viên đá to cộp xuống kèm cả nắm sỏi
      tone({ f: 130, to: 60, t, dur: 0.28, vol: 0.34, a: 0.003 });
      noise({ t, dur: 0.12, vol: 0.12, type: 'bandpass', f: 1200, q: 0.8 });
      for (let i = 0; i < 12; i++) pebble(t + 0.04 + i * 0.03 + rnd(0, 0.02), 0.85 * (1 - i / 18), rnd(2400, 4200));
      tone({ f: 880, t: t + 0.12, dur: 0.5, vol: 0.07, send: 0.25 });
    },
    pour(t) {            // rải sỏi ra các ô: sỏi đổ lách tách
      noise({ t, dur: 0.7, vol: 0.045, type: 'bandpass', f: 1500, to: 2400, q: 0.8, a: 0.05 });
      for (let i = 0; i < 24; i++) { const x = Math.random(); pebble(t + x * x * 0.75, 0.3 + 0.5 * Math.random(), rnd(2600, 4600)); }
    },

    rack(t) {            // xếp bi vào tam giác: bi lách cách chạm nhau
      for (let i = 0; i < 7; i++) SFX.tock(t + i * 0.055 + rnd(0, 0.02), 0.25 + 0.2 * Math.random());
    },
    setup(t) {           // bày quân lên bàn
      for (let i = 0; i < 6; i++) SFX.piece(t + i * 0.07 + rnd(0, 0.02), 0.4);
    },
    chipsbig(t) { SFX.chips(t, 1); },

    /* ---- Cờ (vua, chặt): quân gỗ đặt lên bàn ---- */
    piece(t, k = 1) {    // đặt quân: "cộp"
      const j = rnd(0.95, 1.06);
      tone({ f: 430 * j, to: 240 * j, t, dur: 0.07, vol: 0.14 + 0.08 * k, a: 0.001 });
      noise({ t, dur: 0.02, vol: 0.09, type: 'bandpass', f: 2200, q: 1.5, a: 0.001 });
      tone({ f: 1250 * j, to: 900, t, dur: 0.03, type: 'triangle', vol: 0.04, a: 0.001 });
    },
    lift(t) {            // nhấc quân lên: "tách" nhẹ
      tone({ f: 900, to: 1200, t, dur: 0.03, type: 'triangle', vol: 0.1, a: 0.001 });
      noise({ t, dur: 0.015, vol: 0.07, type: 'bandpass', f: 3000, q: 1.5, a: 0.001 });
    },
    take(t) {            // ăn quân: cộp, rồi quân bị gạt đi
      SFX.piece(t, 1);
      noise({ t: t + 0.06, dur: 0.14, vol: 0.05, type: 'bandpass', f: 1600, to: 700, q: 1, a: 0.01 });
      tone({ f: 330, to: 190, t: t + 0.09, dur: 0.06, vol: 0.12, a: 0.001 });
    },
    chop(t) {            // cờ chặt: chặt mạnh xuống bàn, gỗ nứt nhẹ
      tone({ f: 190, to: 75, t, dur: 0.16, vol: 0.3, a: 0.001 });
      noise({ t, dur: 0.07, vol: 0.16, type: 'highpass', f: 2200, q: 0.7, a: 0.001 });
      tone({ f: 480, to: 260, t: t + 0.07, dur: 0.07, vol: 0.12, a: 0.001 });
      noise({ t: t + 0.07, dur: 0.14, vol: 0.04, type: 'bandpass', f: 1500, to: 700, q: 1, a: 0.01 });
    },
    check(t) {           // chiếu tướng: hai tiếng gõ gỗ và một tiếng "ting"
      SFX.piece(t, 0.8); SFX.piece(t + 0.11, 0.8);
      tone({ f: 1568, t: t + 0.2, dur: 0.45, vol: 0.09, send: 0.2 });
    },

    /* ---- Cá ngựa, bầu cua: xúc xắc ---- */
    dice(t) {            // xúc xắc nhựa lăn rồi chậm dần
      let at = t, gap = 0.035;
      for (let i = 0; i < 9; i++) {
        const v = 0.14 * (1 - i / 12);
        noise({ t: at, dur: 0.014, vol: v, type: 'bandpass', f: rnd(2200, 3600), q: 2.5, a: 0.001 });
        tone({ f: rnd(700, 1100), to: 500, t: at, dur: 0.025, type: 'triangle', vol: v * 0.5, a: 0.001 });
        at += gap; gap *= 1.18;
      }
    },
    peg(t) {             // quân ngựa bước một ô: "cộc"
      tone({ f: 520, to: 320, t, dur: 0.05, vol: 0.15, a: 0.001 });
      noise({ t, dur: 0.015, vol: 0.06, type: 'bandpass', f: 1800, q: 1.5, a: 0.001 });
    },
    pegout(t) {          // ra chuồng / về đích: cộc rồi "tinh"
      SFX.peg(t);
      tone({ f: 1318.5, t: t + 0.05, dur: 0.14, vol: 0.08, send: 0.15 });
    },
    kick(t) {            // đá quân đối phương: "cạch" rồi vút
      tone({ f: 210, to: 70, t, dur: 0.14, vol: 0.3, a: 0.001 });
      noise({ t, dur: 0.02, vol: 0.14, type: 'bandpass', f: 2400, q: 1.2, a: 0.001 });
      noise({ t: t + 0.02, dur: 0.2, vol: 0.09, type: 'bandpass', f: 2800, to: 450, q: 1, a: 0.01 });
    },
    shake(t) {           // lắc xóc đĩa: xúc xắc lách cách trong bát sứ rồi úp xuống
      noise({ t, dur: 0.8, vol: 0.035, type: 'bandpass', f: 900, q: 0.9, a: 0.04 });
      for (let i = 0; i < 16; i++) {
        const at = t + i * 0.05 + rnd(0, 0.025), v = 0.1 * (1 - i / 26);
        noise({ t: at, dur: 0.014, vol: v, type: 'bandpass', f: rnd(2200, 3400), q: 2.5, a: 0.001 });
        tone({ f: rnd(2200, 2900), t: at, dur: 0.04, vol: v * 0.45, a: 0.001 });
      }
      tone({ f: 1800, t: t + 0.85, dur: 0.3, vol: 0.09, send: 0.15 });
      tone({ f: 220, to: 130, t: t + 0.85, dur: 0.07, vol: 0.18, a: 0.002 });
    },

    /* ---- Chip (bầu cua, poker) ---- */
    chip(t, k = 1) {     // một chip đặt xuống chồng chip: "cạch"
      const j = rnd(0.95, 1.08);
      tone({ f: 2600 * j, t, dur: 0.06, vol: 0.05 + 0.05 * k, a: 0.001 });
      tone({ f: 3900 * j, t, dur: 0.035, vol: 0.025, a: 0.001 });
      noise({ t, dur: 0.015, vol: 0.06 + 0.05 * k, type: 'bandpass', f: 3200, q: 2, a: 0.001 });
      tone({ f: 330, to: 200, t, dur: 0.05, vol: 0.05 + 0.06 * k, a: 0.002 });
    },
    chipoff(t) {         // lấy chip ra: nhẹ hơn
      tone({ f: 3100, t, dur: 0.05, vol: 0.08, a: 0.001 });
      noise({ t, dur: 0.012, vol: 0.08, type: 'bandpass', f: 3600, q: 2, a: 0.001 });
    },
    chips(t, k = 0.5) {  // đẩy một xấp chip: k càng lớn càng nhiều
      const n = Math.round(2 + 5 * k);
      for (let i = 0; i < n; i++) SFX.chip(t + i * rnd(0.04, 0.06), 0.6 + 0.4 * (i / n));
      if (k > 0.6) tone({ f: 120, to: 65, t: t + n * 0.045, dur: 0.12, vol: 0.14, a: 0.003 });
    },
    allin(t) {           // tất tay: đẩy cả đống chip
      SFX.chips(t, 1);
      for (let i = 0; i < 6; i++) SFX.chip(t + 0.3 + i * 0.05, 1);
      tone({ f: 110, to: 55, t: t + 0.3, dur: 0.3, vol: 0.2, a: 0.003 });
    },

    /* ---- Bài (tiến lên, xì dách, poker): lá bài trượt trên nỉ ---- */
    cardflick(t, k = 1) { // một lá bài lướt qua: "xoẹt"
      noise({ t, dur: 0.07, vol: 0.1 + 0.05 * k, type: 'bandpass', f: 1800, to: 4800, q: 0.9, a: 0.008 });
      noise({ t: t + 0.055, dur: 0.012, vol: 0.08, type: 'bandpass', f: 3400, q: 2, a: 0.001 });
    },
    cardDeal(t) {        // chia bài: nhiều lá lướt đi
      for (let i = 0; i < 6; i++) SFX.cardflick(t + i * 0.085 + rnd(0, 0.015), 0.8);
    },
    cardPlay(t) {        // đánh một lá xuống bàn: "pạch"
      noise({ t, dur: 0.04, vol: 0.06, type: 'bandpass', f: 1800, to: 4200, q: 0.9, a: 0.006 });
      noise({ t: t + 0.035, dur: 0.05, vol: 0.14, type: 'bandpass', f: 1600, q: 0.9, a: 0.001 });
      tone({ f: 190, to: 105, t: t + 0.035, dur: 0.07, vol: 0.14, a: 0.002 });
    },
    cardPass(t) {        // bỏ bài / úp bài: lá bài trượt rồi nằm yên
      noise({ t, dur: 0.15, vol: 0.07, type: 'bandpass', f: 3200, to: 1200, q: 0.8, a: 0.01 });
      tone({ f: 170, to: 120, t: t + 0.12, dur: 0.06, vol: 0.06, a: 0.002 });
    },
    cardPick(t) {        // nhấc lá bài lên khỏi tay: "sột"
      noise({ t, dur: 0.035, vol: 0.06, type: 'highpass', f: 3500, q: 0.7, a: 0.004 });
      tone({ f: 1100, to: 1400, t, dur: 0.03, type: 'triangle', vol: 0.04, a: 0.002 });
    },
    knock(t) {           // gõ hai cái xuống bàn (xem bài, dằn bài)
      [0, 0.11].forEach((d) => {
        tone({ f: 260, to: 170, t: t + d, dur: 0.06, vol: 0.2, a: 0.001 });
        noise({ t: t + d, dur: 0.04, vol: 0.05, type: 'lowpass', f: 1400 });
      });
    },

    /* ---- Lô tô: bóng gỗ lăn trong lồng ---- */
    ballDraw(t) {        // bóng gỗ lộn trong lồng, rơi ra khay rồi "ting" báo số
      for (let i = 0; i < 10; i++) {
        const at = t + i * 0.048 + rnd(0, 0.014), v = 0.05 + rnd(0, 0.04);
        tone({ f: rnd(500, 900), to: 340, t: at, dur: 0.04, type: 'triangle', vol: v, lp: 2500, a: 0.001 });
        noise({ t: at, dur: 0.015, vol: v * 0.7, type: 'bandpass', f: 1400, q: 1.5, a: 0.001 });
      }
      tone({ f: 300, to: 170, t: t + 0.52, dur: 0.09, vol: 0.2, a: 0.002 });
      noise({ t: t + 0.52, dur: 0.03, vol: 0.1, type: 'bandpass', f: 1800, q: 1.5, a: 0.001 });
      const f = 660 + Math.floor(Math.random() * 4) * 55, t2 = t + 0.6;
      tone({ f, t: t2, dur: 0.8, vol: 0.16, send: 0.25 });
      tone({ f: f * 2.01, t: t2, dur: 0.4, vol: 0.07 });
    },
    daub(t) {            // dò số: đặt/chấm một hạt lên vé
      tone({ f: 620, to: 420, t, dur: 0.05, vol: 0.18, a: 0.001 });
      noise({ t, dur: 0.02, vol: 0.07, type: 'bandpass', f: 2400, q: 1.5, a: 0.001 });
    },
    daubOff(t) {         // bỏ dò: "tách" nhẹ hơn
      tone({ f: 800, to: 560, t, dur: 0.04, vol: 0.1, a: 0.001 });
    },

    /* ---- Mạt chược: quân ngà cứng gõ vào nhau ---- */
    mjTile(t, k = 1) {   // một quân chạm quân: "lách"
      const j = rnd(0.9, 1.12);
      noise({ t, dur: 0.012, vol: 0.1 * k, type: 'bandpass', f: 4200 * j, q: 2.2, a: 0.001 });
      tone({ f: 2100 * j, to: 1500 * j, t, dur: 0.028, type: 'triangle', vol: 0.07 * k, a: 0.001 });
      tone({ f: 780 * j, to: 560 * j, t, dur: 0.04, vol: 0.05 * k, a: 0.001 });
    },
    mjClack(t) {         // đập quân xuống bàn: "chát"
      SFX.mjTile(t, 1.3);
      tone({ f: 240, to: 140, t, dur: 0.07, vol: 0.2, a: 0.001 });
      noise({ t, dur: 0.05, vol: 0.07, type: 'lowpass', f: 1500, a: 0.001 });
      SFX.mjTile(t + rnd(0.04, 0.06), 0.35);
    },
    mjPick(t) { SFX.mjTile(t, 1); },
    mjShuffle(t) {       // xào bài: cả đống quân lạo xạo rồi dựng tường
      noise({ t, dur: 1.0, vol: 0.03, type: 'bandpass', f: 2600, q: 0.7, a: 0.08 });
      for (let i = 0; i < 38; i++) SFX.mjTile(t + Math.random() * 0.9, 0.3 + Math.random() * 0.6);
      for (let i = 0; i < 4; i++) SFX.mjClack(t + 1.05 + i * 0.09);
    },
    mjCall(t) {          // ăn / phỗng / khui: dằn ba quân rồi một tiếng "ting"
      for (let i = 0; i < 3; i++) SFX.mjTile(t + i * 0.045, 1);
      SFX.mjClack(t + 0.16);
      tone({ f: 988, t: t + 0.2, dur: 0.35, type: 'triangle', vol: 0.12, send: 0.2 });
    },
    mjFlower(t) {        // bốc được hoa
      SFX.mjTile(t, 0.7);
      tone({ f: 1318.5, t: t + 0.05, dur: 0.2, vol: 0.08, send: 0.2 });
      tone({ f: 1760, t: t + 0.12, dur: 0.3, vol: 0.07, send: 0.2 });
    },

    /* ---- Bắn tàu ---- */
    boom(t) {            // trúng tàu: đại bác nổ, tiếng ầm trầm rồi vỡ vụn
      tone({ f: 120, to: 38, t, dur: 0.55, vol: 0.45, a: 0.002 });
      noise({ t, dur: 0.5, vol: 0.28, type: 'lowpass', f: 1800, to: 200, q: 0.7, a: 0.002 });
      noise({ t: t + 0.04, dur: 0.22, vol: 0.12, type: 'highpass', f: 2200, q: 0.7, a: 0.002 });
      tone({ f: 70, to: 40, t: t + 0.05, dur: 0.6, type: 'sawtooth', vol: 0.12, lp: 500 });
    },
    splash(t) {          // trượt: đạn rơi xuống nước, "bùm" nhẹ rồi nước sủi tung tóe
      tone({ f: 260, to: 90, t, dur: 0.18, vol: 0.18, a: 0.002 });
      noise({ t, dur: 0.38, vol: 0.2, type: 'bandpass', f: 900, to: 2600, q: 0.9, a: 0.01 });
      for (let i = 0; i < 4; i++) pebble(t + 0.12 + i * 0.05 + rnd(0, 0.02), 0.5, 2400);
    },
  };
  function duck(t, dur) {
    const base = curve(musVol) * 0.8, g = musMaster.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(base * 0.35, t, 0.04);
    g.setTargetAtTime(base, t + dur, 0.35);
  }
  function sfx(name, t, k) {
    const f = SFX[name]; if (!f) return;
    const at = t == null ? ctx.currentTime + 0.005 : t;
    f(at, k);
    if (DUCKS[name]) duck(at, DUCKS[name]);
  }

  /* ---------------- nhạc nền (tự sinh, lặp vô hạn) ---------------- */
  let cur = null;
  const mt = (o) => tone(Object.assign({}, o, { bus: cur.bus, sendTo: cur.echo }));
  const mn = (o) => noise(Object.assign({}, o, { bus: cur.bus }));

  const TRACKS = {
    // Casino Jazz: swing, bass đi bộ, đàn điện rải hợp âm, chổi quét trống
    jazz() {
      const prog = [[0, 'maj7'], [9, 'dom7'], [2, 'min7'], [7, 'dom7'], [4, 'min7'], [9, 'dom7'], [2, 'min7'], [7, 'dom7']];
      let melo = 76, last = -1;
      return {
        bpm: 100, swing: 0.55, echo: 0.3,
        step(s, t, sec) {
          const bar = Math.floor(s / 16) % prog.length, p = s % 16;
          const pc = prog[bar][0], q = prog[bar][1], nextPc = prog[(bar + 1) % prog.length][0];
          const rootB = 36 + pc;
          if (p % 4 === 0) {
            const beat = p / 4;
            const n = beat === 0 ? rootB : beat === 1 ? rootB + 7 : beat === 2 ? rootB + (q === 'min7' ? 3 : 4) : 36 + nextPc + (Math.random() < 0.5 ? 1 : -1);
            mt({ f: mtof(n), t, dur: sec * 3.4, type: 'triangle', vol: 0.34, lp: 700, a: 0.01 });
          }
          if (p === 0 || p === 6) {
            const r4 = 48 + pc, third = r4 + (q === 'min7' ? 3 : 4), seventh = r4 + (q === 'maj7' ? 11 : 10);
            [third, r4 + 7, seventh, r4 + 14].forEach((n) => mt({ f: mtof(n), t, dur: sec * (p === 0 ? 3.4 : 2.2), type: 'triangle', vol: 0.04, lp: 2600, a: 0.006, send: 0.15 }));
          }
          if (p % 4 === 0) mn({ t, dur: 0.09, vol: 0.05, type: 'highpass', f: 6500, q: 0.5 });
          if (p === 6 || p === 14) mn({ t, dur: 0.08, vol: 0.04, type: 'highpass', f: 6500, q: 0.5 });
          if (p === 4 || p === 12) mn({ t, dur: 0.05, vol: 0.05, type: 'bandpass', f: 1100, q: 0.8 });
          if (p === 0 || p === 8) mt({ f: 100, to: 55, t, dur: 0.12, vol: 0.09, glide: 0.08 });
          if (p % 2 === 0 && Math.random() < (p % 4 === 0 ? 0.22 : 0.3)) {
            const pool = [];
            EXT[q].forEach((x) => [60, 72].forEach((o) => { const n = pc + o + x; if (n >= 69 && n <= 86) pool.push(n); }));
            const n = nearPick(pool, melo, last);
            last = n; melo = n;
            mt({ f: mtof(n), t, dur: sec * pick([2, 3, 4]), type: 'triangle', vol: 0.085, lp: 3200, a: 0.006, send: 0.3 });
          }
        },
      };
    },
    // Lofi Đêm: chậm, pad ấm, trống lười, tiếng xẹt đĩa than
    lofi() {
      const prog = [[5, 'maj7'], [7, 'dom7'], [4, 'min7'], [9, 'min7']];
      return {
        bpm: 76, swing: 0.25, echo: 0.395,
        step(s, t, sec) {
          const bar = Math.floor(s / 16) % 4, p = s % 16, pc = prog[bar][0], q = prog[bar][1];
          if (p === 0) QUAL[q].forEach((x) => [-7, 7].forEach((d) => mt({ f: mtof(48 + pc + x), t, dur: sec * 15.5, type: 'triangle', vol: 0.03, lp: 1300, a: 0.35, detune: d, send: 0.2 })));
          if (p === 0) mt({ f: mtof(36 + pc), t, dur: sec * 6, vol: 0.4, lp: 320 });
          if (p === 10) mt({ f: mtof(43 + pc), t, dur: sec * 3, vol: 0.28, lp: 320 });
          if (p === 0 || p === 10) mt({ f: 118, to: 44, t, dur: 0.2, vol: 0.3, glide: 0.12 });
          if (p === 4 || p === 12) {
            mn({ t, dur: 0.17, vol: 0.09, type: 'bandpass', f: 1900, q: 0.7 });
            mt({ f: 190, to: 150, t, dur: 0.09, type: 'triangle', vol: 0.05 });
          }
          if (p % 2 === 0) mn({ t, dur: 0.035, vol: rnd(0.015, 0.04), type: 'highpass', f: 7500, q: 0.5 });
          if (p % 2 === 0 && Math.random() < 0.2) {
            const pool = [];
            EXT[q].forEach((x) => [60, 72].forEach((o) => { const n = pc + o + x; if (n >= 69 && n <= 86) pool.push(n); }));
            mt({ f: mtof(pick(pool)), t, dur: sec * pick([3, 4, 6]), type: 'triangle', vol: 0.06, lp: 2200, a: 0.008, send: 0.45 });
          }
          if (Math.random() < 0.1) mn({ t: t + rnd(0, sec), dur: 0.004, vol: 0.025, type: 'highpass', f: 3000, q: 0.5 });
        },
      };
    },
    // Neon Synth: arpeggio, bass 8 nốt, trống four-on-floor
    synth() {
      const prog = [[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj']];
      const seq = [0, 1, 2, 1, 0, 2, 1, 2];
      return {
        bpm: 108, swing: 0, echo: 0.417,
        step(s, t, sec) {
          const bar = Math.floor(s / 16) % 4, p = s % 16, pc = prog[bar][0], q = prog[bar][1];
          const tones = QUAL[q], base = pc >= 7 ? 60 + pc : 72 + pc;
          if (p % 2 === 0) mt({ f: mtof(36 + pc + (p === 6 || p === 14 ? 12 : 0)), t, dur: sec * 1.7, type: 'sawtooth', vol: 0.2, lp: 520, lpTo: 200, a: 0.004 });
          const note = base + tones[seq[p % 8]] + (p % 8 >= 4 ? 12 : 0);
          mt({ f: mtof(note), t, dur: sec * 1.6, type: 'sawtooth', vol: 0.04, lp: 2800, lpTo: 900, a: 0.003, send: 0.35 });
          if (p % 4 === 0) mt({ f: 120, to: 42, t, dur: 0.22, vol: 0.4, glide: 0.12 });
          if (p === 4 || p === 12) {
            mn({ t, dur: 0.14, vol: 0.12, type: 'bandpass', f: 1500, q: 0.9 });
            mn({ t: t + 0.012, dur: 0.1, vol: 0.08, type: 'bandpass', f: 1800, q: 0.9 });
          }
          if (p % 4 === 2) mn({ t, dur: 0.045, vol: 0.05, type: 'highpass', f: 7500, q: 0.5 });
          if (p === 0 && bar % 2 === 0) tones.forEach((iv, i) => mt({ f: mtof(base - 12 + iv), t, dur: sec * 31, type: 'sawtooth', vol: 0.022, lp: 900, a: 0.4, detune: i * 5 - 5 }));
        },
      };
    },
    // Hội Xuân: ngũ cung, đàn tranh gảy, trống cơm, mõ
    xuan() {
      const SC = [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
      const drones = [[48, 55], [43, 50], [45, 52], [43, 50]];
      const PAT = [
        [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 0, 1],
        [1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 0],
        [1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0],
      ];
      let motif = [3, 4, 5, 4, 3, 2, 3, 5], mask = PAT[0], count = 0;
      return {
        bpm: 92, swing: 0, echo: 0.326,
        step(s, t) {
          const bar = Math.floor(s / 16) % 4, p = s % 16, ph = s % 32;
          if (p === 0) drones[bar].forEach((n) => mt({ f: mtof(n), t, dur: 2.5, type: 'triangle', vol: 0.07, lp: 650, a: 0.3, send: 0.1 }));
          if (p === 0 || p === 8) { mt({ f: 170, to: 80, t, dur: 0.22, vol: 0.26, glide: 0.1 }); mn({ t, dur: 0.03, vol: 0.06, type: 'bandpass', f: 900, q: 1 }); }
          if (p === 12 && Math.random() < 0.5) mt({ f: 150, to: 85, t, dur: 0.16, vol: 0.12, glide: 0.08 });
          if (p === 6 || p === 14) {
            mt({ f: 1400, t, dur: 0.04, type: 'triangle', vol: 0.05 });
            mt({ f: 2100, t: t + 0.01, dur: 0.03, type: 'triangle', vol: 0.03 });
          }
          if (ph === 0) {
            let i = 3 + Math.floor(Math.random() * 4); motif = [];
            for (let k = 0; k < 8; k++) { motif.push(i); i += pick([-2, -1, -1, 1, 1, 2]); i = Math.max(1, Math.min(9, i)); }
            mask = pick(PAT); count = 0;
          }
          if (p % 2 === 0 && mask[ph / 2]) {
            let idx = motif[count % motif.length]; count++;
            if (ph >= 28) idx = pick([5, 5, 0]);            // về nốt chủ khi hết câu
            const f = mtof(SC[idx]), slide = Math.random() < 0.25 && idx > 0;
            mt({ f: slide ? mtof(SC[idx - 1]) : f, to: slide ? f : null, glide: 0.07, t, dur: 0.95, type: 'triangle', vol: 0.12, lp: 3400, lpTo: 1200, a: 0.004, send: 0.35 });
            mt({ f: f * 2, t, dur: 0.5, vol: 0.035, a: 0.004 });
          }
        },
      };
    },
  };

  function startTrack(name, t0) {
    if (cur) stopTrack(t0);
    const mk = TRACKS[name]; if (!mk) return;
    const T = mk(), bus = ctx.createGain();
    bus.gain.value = 1; bus.connect(musMaster);
    cur = { name, T, bus, echo: makeEcho(bus, T.echo || 0.3, 0.3, 2600), step: 0, t: t0 };
  }
  function stopTrack(t) {
    if (!cur) return;
    const c = cur; cur = null;
    try { c.bus.gain.setTargetAtTime(0, t, 0.08); } catch (e) { }
  }
  function schedule(until) {
    if (!cur) return;
    const c = cur, sec = 60 / c.T.bpm / 4;
    while (c.t < until) {
      const s = c.step, sw = c.T.swing && s % 4 === 2 ? c.T.swing * sec : 0;
      c.T.step(s, c.t + sw, sec);
      c.step++; c.t += sec;
    }
  }
  // nhạc nền từ file mp3: đi qua cùng bộ trộn nên vẫn nghe theo thanh âm lượng và tự nhỏ lại khi có hiệu ứng
  let fileBus = null;
  function attachFile(el) {
    if (fileBus) return;                              // createMediaElementSource chỉ được gọi một lần cho mỗi thẻ audio
    const src = ctx.createMediaElementSource(el);
    fileBus = ctx.createGain(); fileBus.gain.value = FILE_GAIN;
    src.connect(fileBus); fileBus.connect(musMaster);
  }
  function setVol(s, m) {
    musVol = m;
    const t = ctx.currentTime;
    sfxBus.gain.cancelScheduledValues(t); sfxBus.gain.setValueAtTime(curve(s), t);
    musMaster.gain.cancelScheduledValues(t); musMaster.gain.setValueAtTime(curve(m) * 0.8, t);
  }
  return { sfx, startTrack, stopTrack, schedule, setVol, attachFile, sfxNames: Object.keys(SFX), trackNames: Object.keys(TRACKS) };
}

// Bộ phát thật trong trình duyệt: tạo khi người dùng chạm lần đầu, tự tạm dừng khi ẩn app
export const Snd = {
  ctx: null, eng: null, analyser: null, timer: null, cur: null, unlocked: false, log: [], file: null, fileOn: false, fileBad: false,
  ensure() {
    if (this.eng) return this.eng;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try {
      this.ctx = new C();
      this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 1024;
      this.analyser.connect(this.ctx.destination);
      this.eng = makeEngine(this.ctx, this.analyser);
      this.applyVol();
    } catch (e) { this.eng = null; }
    return this.eng;
  },
  applyVol() { if (this.eng) this.eng.setVol(G.set.sfxVol, G.set.musVol); },
  unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }   // iOS 16.4+: phát cả khi gạt chế độ im lặng
    if (!this.ensure()) return;
    this.unlocked = true;
    try {
      if (this.ctx.state !== 'running') this.ctx.resume();
      const b = this.ctx.createBuffer(1, 1, 22050), src = this.ctx.createBufferSource();
      src.buffer = b; src.connect(this.ctx.destination); src.start(0);
    } catch (e) { }
    this.musicSync();
  },
  sfx(name, k) {
    if (!G.set.sfx) return;
    this.log.push(name); if (this.log.length > 300) this.log.shift();
    if (!this.unlocked) return;          // trình duyệt chỉ cho phát sau lần chạm đầu tiên
    const e = this.ensure(); if (!e) return;
    try { if (this.ctx.state === 'suspended') this.ctx.resume(); e.sfx(name, null, k); } catch (er) { }
  },
  musicSync() {
    if (!this.unlocked) return;
    const want = G.set.music && !document.hidden;
    if (!want) { this.stopMusic(); return; }
    const e = this.ensure(); if (!e) return;
    const name = G.set.track === 'auto' ? (THEME_TRACK[document.documentElement.getAttribute('data-theme')] || 'jazz') : G.set.track;
    const useFile = name === FILE_TRACK && !this.fileBad;
    if (this.cur === name && (this.timer || this.fileOn)) return;
    this.stopMusic();
    try { if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (er) { }
    if (useFile) { this.cur = name; this.startFile(e); return; }
    e.startTrack(name, this.ctx.currentTime + 0.15);
    this.cur = name;
    e.schedule(this.ctx.currentTime + 0.8);
    this.timer = setInterval(() => e.schedule(this.ctx.currentTime + 0.8), 150);
  },
  startFile(e) {
    if (!this.file) {
      const a = new Audio(FILE_URL);
      a.loop = true; a.preload = 'auto';
      a.addEventListener('error', () => {            // thiếu file hoặc tải lỗi: quay về nhạc tự sinh
        this.fileBad = true;
        if (this.fileOn) { this.fileOn = false; this.cur = null; this.musicSync(); }
      });
      this.file = a;
    }
    try { e.attachFile(this.file); } catch (er) { this.fileBad = true; this.cur = null; this.musicSync(); return; }
    this.fileOn = true;
    const p = this.file.play(); if (p && p.catch) p.catch(() => { });
  },
  stopFile() {
    if (!this.fileOn) return;
    this.fileOn = false;
    try { this.file.pause(); } catch (er) { }       // giữ nguyên vị trí, bật lại sẽ phát tiếp
  },
  stopMusic() {
    this.stopFile();
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.eng && this.cur) this.eng.stopTrack(this.ctx.currentTime);
    this.cur = null;
  },
  meter() {
    if (!this.analyser) return 0;
    const a = new Float32Array(this.analyser.fftSize); this.analyser.getFloatTimeDomainData(a);
    let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]));
    return m;
  },
};

/* ---- nhận biết sự kiện để phát hiệu ứng ---- */
export function trackPresence(st) {
  const now = new Set(st.players.filter((p) => p.online).map((p) => p.cid));
  if (G.presence) {
    let joined = 0, left = 0;
    now.forEach((c) => { if (!G.presence.has(c)) joined++; });
    G.presence.forEach((c) => { if (!now.has(c)) left++; });
    if (joined) Snd.sfx('join'); else if (left) Snd.sfx('leave');
  }
  G.presence = now;
}
