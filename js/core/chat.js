/* Khung chat dùng chung cho mọi trò. Chủ phòng nhận tin, gắn tên rồi phát cho cả phòng, giữ vài tin gần nhất cho người vào sau.
   PeerJS (kiểu json) chỉ gửi được gói dưới ~16KB nên KEEP × MAX_LEN phải nhỏ. */
import { Snd } from './audio.js';
import { G } from './state.js';
import { toast } from './ui.js';
import { $ } from './util.js';

const MAX_LEN = 150, KEEP = 20, SEND_GAP = 700, HOST_GAP = 300;
let log = [], unread = 0, room = null, lastSent = 0, peekTimer = null;
const lastAt = new Map();

document.head.insertAdjacentHTML('beforeend', `<style>
#s-room::after{height:calc(var(--barh,0px) + 64px)}
.chatfab,.chatpeek{position:fixed;bottom:calc(max(var(--barh,0px), env(safe-area-inset-bottom)) + 12px);z-index:52;background:var(--modal-bg)}
.chatfab{right:12px;width:50px;height:50px;border-radius:50%;border:1px solid var(--gold);font-size:22px;padding:0;box-shadow:0 4px 14px var(--shadow2)}
.chatfab i{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:var(--red);color:#fff;font:700 11px/20px var(--display)}
.chatpeek{right:70px;max-width:70vw;padding:8px 12px;border:1px solid var(--line);border-radius:14px;font-size:14px;line-height:34px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;pointer-events:none}
.chatbox{position:fixed;top:0;left:0;right:0;max-width:520px;margin:0 auto;height:min(46dvh,400px);z-index:53;display:flex;flex-direction:column;gap:8px;padding:calc(8px + env(safe-area-inset-top)) 10px 10px;background:var(--modal-bg);border:1px solid var(--line);border-radius:0 0 18px 18px;box-shadow:0 8px 30px var(--shadow2)}
.chathead,.chatbox form{display:flex;gap:8px;align-items:center;justify-content:space-between}
.chatlist{flex:1;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:6px;font-size:14px;color:var(--txt)}
.chatmsg{align-self:flex-start;max-width:85%;padding:6px 10px;border-radius:12px;background:var(--surface2);overflow-wrap:anywhere}
.chatmsg.me{align-self:flex-end;border:1px solid var(--gold)}
.chatmsg b{display:block;font-size:11px;color:var(--gold)}
.chatbox input{flex:1;min-width:0;font-size:16px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--surface2);color:var(--txt)}
</style>`);
$('#s-room').insertAdjacentHTML('beforeend', `
<button type="button" id="chatFab" class="chatfab" aria-label="Mở khung chat">💬<i id="chatBadge" hidden></i></button>
<div id="chatPeek" class="chatpeek" hidden></div>
<div id="chatBox" class="chatbox" hidden>
  <div class="chathead"><b>Chat trong phòng</b><button type="button" class="ghost" id="chatX">Đóng ✕</button></div>
  <div class="chatlist" id="chatList" aria-live="polite"></div>
  <form id="chatForm"><input id="chatInput" maxlength="${MAX_LEN}" placeholder="Nhắn gì đó…" autocomplete="off" enterkeyhint="send"><button class="seg on">Gửi</button></form>
</div>`);

function draw() {
  const list = $('#chatList');
  list.replaceChildren(...log.map((m) => {
    const d = document.createElement('div'), b = document.createElement('b');
    d.className = 'chatmsg' + (m.cid === G.cid ? ' me' : '');
    b.textContent = m.cid === G.cid ? 'Bạn' : m.name;
    d.append(b, document.createTextNode(m.text));          // chỉ chèn dạng chữ, không bao giờ là HTML
    return d;
  }));
  if (!log.length) list.textContent = 'Chưa có tin nhắn nào.';
  list.scrollTop = list.scrollHeight;
}
function badge() { const n = $('#chatBadge'); n.textContent = unread > 9 ? '9+' : unread; n.hidden = !unread; }
function push(m) {
  log.push(m); if (log.length > KEEP) log.shift();
  draw();
  if (m.cid === G.cid) return;
  Snd.sfx('react');
  if (!$('#chatBox').hidden) return;
  unread++; badge();
  const peek = $('#chatPeek');
  peek.textContent = m.name + ': ' + m.text; peek.hidden = false;
  clearTimeout(peekTimer); peekTimer = setTimeout(() => { peek.hidden = true; }, 4000);
}

/* đóng khung chat; trả về true nếu nó đang mở (cho nút Back) */
export function closeChat() {
  const box = $('#chatBox'), was = !box.hidden && !!G.role;
  box.hidden = true;
  return was;
}
/* ---- chủ phòng ---- */
export function hostChat(cid, text) {
  const p = G.st.players.find((x) => x.cid === cid);
  const t = String(text ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, MAX_LEN);
  if (!p || !t || Date.now() - (lastAt.get(cid) || 0) < HOST_GAP) return false;
  lastAt.set(cid, Date.now());
  const m = { cid, name: p.name, text: t };
  G.conns.forEach((c) => { try { if (c.open) c.send({ t: 'chat', m }); } catch (e) {} });
  push(m);
  return true;
}
export function chatHistory(conn) { try { conn.send({ t: 'chatlog', log }); } catch (e) {} }
/* ---- người chơi ---- */
export function chatGuest(msg) {
  if (msg.t === 'chat') push(msg.m); else { log = msg.log || []; draw(); }
}
/* gọi mỗi lần vẽ lại phòng: sang phòng khác thì xoá chat cũ, chơi một mình với máy thì ẩn nút */
export function syncChat() {
  if (room !== G.code) { room = G.code; log = []; unread = 0; badge(); draw(); closeChat(); $('#chatPeek').hidden = true; }
  $('#chatFab').hidden = !!G.local;
}

$('#chatFab').addEventListener('click', () => {
  const box = $('#chatBox');
  box.hidden = !box.hidden;
  if (!box.hidden) { unread = 0; badge(); $('#chatPeek').hidden = true; draw(); }
});
$('#chatX').addEventListener('click', closeChat);
$('#chatForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#chatInput'), text = input.value.trim();
  if (!text || Date.now() - lastSent < SEND_GAP) return;     // gửi quá nhanh thì giữ nguyên chữ trong ô
  if (G.role === 'host') hostChat(G.cid, text);
  else if (G.hostConn && G.hostConn.open) { try { G.hostConn.send({ t: 'chat', text }); } catch (er) { return; } }
  else { toast('Đang mất kết nối, thử lại sau giây lát'); return; }
  lastSent = Date.now(); input.value = '';
});
