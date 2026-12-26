/* Phía chủ phòng: tạo phòng, nhận tin nhắn, cảm xúc, mời ra */
import { Snd } from './audio.js';
import { chatHistory, hostChat } from './chat.js';
import { isBot, scheduleBot } from './bots.js';
import { peerOpts } from './net.js';
import { onState } from './room.js';
import { refreshResume, saveHost } from './session.js';
import { G, freshState } from './state.js';
import { clearBusy, keepAwake, setBusy, show, toast } from './ui.js';
import { $, ID_PREFIX, cleanName, esc, randomCode } from './util.js';
import { gameOf } from '../games/registry.js';

/* =====================================================================
   CHỦ PHÒNG
   ===================================================================== */
export function hostCreate(code, resume, attempt) {
  G.role = 'host'; G.code = code; G.leaving = false;
  setBusy(resume ? 'Đang mở lại phòng ' + code + '…' : 'Đang tạo phòng…');
  if (typeof Peer === 'undefined') { clearBusy(); toast('Không tải được thư viện kết nối'); G.role = null; return; }
  let peer;
  try { peer = new Peer(ID_PREFIX + code, peerOpts()); } catch (e) { clearBusy(); toast('Không khởi tạo được kết nối'); G.role = null; return; }
  G.peer = peer;
  const alive = () => G.peer === peer && !G.leaving;
  let opened = false;

  peer.on('open', () => {
    if (!alive()) return;
    /* 'open' còn bắn lại mỗi khi peer.reconnect() nối lại máy chủ tín hiệu sau lúc rớt mạng:
       lần đó chỉ cần giữ nguyên phòng, tuyệt đối không dựng lại ván mới. */
    if (opened) return;
    opened = true;
    if (!resume) {
      G.st = freshState();
      G.st.locked = !!G.pin;
      G.st.game = G.game;
      G.st.players.push({ cid: G.cid, name: G.name, wins: 0, online: true, host: true });
    } else {
      G.st.players.forEach((p) => { p.online = p.cid === G.cid || !!p.bot; });
      if (!G.st.players.some((p) => p.cid === G.cid)) G.st.players.unshift({ cid: G.cid, name: G.name, wins: 0, online: true, host: true });
      const game = gameOf(G.st); if (game.onResume) game.onResume();
    }
    clearBusy(); show('room'); keepAwake(); broadcast();
  });
  peer.on('connection', (conn) => {
    if (!alive()) return;
    conn.on('data', (m) => hostOnData(conn, m));
    conn.on('close', () => hostOnClose(conn));
    conn.on('error', () => hostOnClose(conn));
  });
  peer.on('disconnected', () => { if (alive() && !peer.destroyed) { try { peer.reconnect(); } catch (e) {} } });
  peer.on('error', (err) => {
    if (!alive()) return;
    if (err.type === 'unavailable-id') {
      try { peer.destroy(); } catch (e) {}
      G.peer = null;
      if (resume) {
        if (attempt < 6) { setTimeout(() => hostCreate(code, true, attempt + 1), 2500); return; }
        clearBusy(); toast('Phòng cũ vẫn đang được giữ, thử lại sau ít phút.'); G.role = null; refreshResume(); show('home'); return;
      }
      if (attempt < 6) { hostCreate(randomCode(), false, attempt + 1); return; }
      clearBusy(); toast('Không tạo được phòng, thử lại nhé.'); G.role = null; return;
    }
    if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
      if (!G.joined && $('#busy').hidden === false) { clearBusy(); toast('Không kết nối được máy chủ. Kiểm tra mạng.'); G.role = null; show('loto'); }
      return;
    }
    toast('Lỗi kết nối: ' + err.type);
  });
}

export function hostOnData(conn, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    const cid = String(m.cid || '');
    if (!cid) return;
    const game = gameOf(G.st);
    if (G.banned.has(cid)) { refuse(conn, 'kicked'); return; }
    const key = String(m.key || '');
    if (!key) { try { conn.send({ t: 'toast', msg: 'Hãy tải lại trang để cập nhật bản mới' }); } catch (e) {} setTimeout(() => conn.close(), 400); return; }
    // không cho mạo danh chủ phòng, máy, hay người khác (cid ai cũng thấy, còn key chỉ chủ phòng biết)
    if (cid === G.cid || isBot(cid) || (conn._cid && conn._cid !== cid) || (G.keys[cid] && G.keys[cid] !== key)) { refuse(conn, 'denied'); return; }
    let p = G.st.players.find((x) => x.cid === cid);
    if ((!p || !G.keys[cid]) && G.pin && String(m.pin || '') !== G.pin) { refuse(conn, 'badpin'); return; }
    if (!p && !game.joinMidGame && G.st.phase === 'playing') { refuse(conn, 'started'); return; }
    if (!p) {
      if (G.st.players.length >= game.maxPlayers && G.st.phase !== 'playing') {   // phòng chờ/hết ván: máy nhường chỗ cho người thật
        const bi = G.st.players.map((x) => !!x.bot).lastIndexOf(true);
        if (bi >= 0) { const gone = G.st.players.splice(bi, 1)[0]; toast(gone.name + ' nhường chỗ cho người mới'); }
      }
      if (G.st.players.length >= game.maxPlayers) {
        try { conn.send({ t: 'full' }); } catch (e) {}
        setTimeout(() => { try { conn.close(); } catch (e) {} }, 400);
        return;
      }
      const base = cleanName(m.name) || 'Người chơi';
      let nm = base, i = 2;
      while (G.st.players.some((x) => x.name === nm)) nm = base + ' (' + (i++) + ')';
      p = { cid, name: nm, wins: 0, online: true };
      G.st.players.push(p);
    } else {
      p.online = true;
    }
    G.keys[cid] = key;
    const old = G.conns.get(cid);
    G.conns.set(cid, conn);      // ghi nhận kết nối mới TRƯỚC khi đóng kết nối cũ
    conn._cid = cid;
    if (old && old !== conn) { try { old.close(); } catch (e) {} }
    p.online = true;
    broadcast();
    chatHistory(conn);
    if (game.onPlayerJoined) game.onPlayerJoined(cid);
  } else if (m.t === 'chat' && conn._cid) {
    hostChat(conn._cid, m.text);
  } else if (m.t === 'react' && conn._cid) {
    hostReact(conn._cid, m.e);
  } else if (conn._cid) {
    const game = gameOf(G.st);
    if (game.hostMessage) game.hostMessage(conn._cid, m);
  }
}
export function hostOnClose(conn) {
  const cid = conn._cid;
  if (!cid || G.conns.get(cid) !== conn) return;
  G.conns.delete(cid);
  const p = G.st.players.find((x) => x.cid === cid);
  if (p) p.online = false;
  broadcast();
}
/* ---- cảm xúc, mời ra, từ chối ---- */
export const REACTS = ['😂', '👏', '😱', '❤️', '🔥', '😭'];
export function floatReact(name, e) {
  if (!REACTS.includes(e) || !$('#s-room').classList.contains('active')) return;
  Snd.sfx('react');
  const d = document.createElement('div');
  d.className = 'float';
  d.style.left = (8 + Math.random() * 70) + 'vw';
  d.innerHTML = '<span>' + e + '</span><small>' + esc(name) + '</small>';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 2500);
}
export function hostReact(cid, e) {
  if (!REACTS.includes(e)) return;
  const p = G.st.players.find((x) => x.cid === cid);
  if (!p) return;
  const msg = { t: 'react', name: p.name, e };
  G.conns.forEach((c) => { try { if (c.open) c.send(msg); } catch (er) {} });
  floatReact(p.name, e);
}
export function pressReact(e) {
  const now = Date.now();
  if (now - G.lastReact < 700) return;
  G.lastReact = now;
  if (G.role === 'host') hostReact(G.cid, e);
  else if (G.hostConn && G.hostConn.open) { try { G.hostConn.send({ t: 'react', e }); } catch (er) {} }
}
export function refuse(conn, t) {
  try { conn.send({ t }); } catch (e) {}
  setTimeout(() => { try { conn.close(); } catch (e) {} }, 400);
}
export function hostKick(cid) {
  if (!gameOf(G.st).kickMidGame && G.st.phase === 'playing') { toast('Chờ hết ván rồi hãy mời ra nhé'); return; }
  if (cid === G.cid || !G.st.players.some((x) => x.cid === cid)) return;
  G.banned.add(cid);
  const c = G.conns.get(cid);
  try { c && c.open && c.send({ t: 'kicked' }); } catch (e) {}
  G.conns.delete(cid);
  G.st.players = G.st.players.filter((x) => x.cid !== cid);
  setTimeout(() => { try { c && c.close(); } catch (e) {} }, 300);
  broadcast();
}

export function sendTo(cid, msg) {
  if (cid === G.cid) { if (msg.t === 'toast') { toast(msg.msg); Snd.sfx('err'); } return; }
  const c = G.conns.get(cid);
  try { c && c.open && c.send(msg); } catch (e) {}
}
/* ---- Tiến lên: phía chủ phòng (giữ bài của mọi người, kiểm tra nước đi) ---- */
export function pname(cid) { const p = G.st.players.find((x) => x.cid === cid); return p ? p.name : '?'; }
export function toastTo(cid, msg) { sendTo(cid, { t: 'toast', msg }); }
export function broadcast() {
  const msg = { t: 'state', st: G.st };
  G.conns.forEach((c) => { try { if (c.open) c.send(msg); } catch (e) {} });
  saveHost();
  onState();
  scheduleBot();
}
export function startRound() { gameOf(G.st).hostStart(); }
