/* Máy chủ trung chuyển (TURN): chỉ dùng tới khi 2 máy không nối thẳng được với nhau.
   Máy trung chuyển có sẵn của thư viện PeerJS được nhiều nơi báo là đã ngừng chạy, nên muốn chơi khác mạng cho chắc thì điền của mình vào:
   vào metered.ca → TURN Server → Add Credential → Instructions, chép các dòng { urls: ... } dán vào giữa 2 dấu [ ] bên dưới.
   Để trống thì app chạy y như cũ. */
const TURN = [
];
export const peerOpts = () => (TURN.length
  ? { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, ...TURN], sdpSemantics: 'unified-plan' } }
  : {});

/* Mã bí mật giữ chỗ ngồi: mỗi máy một mã cho mỗi phòng */
import { LS } from './util.js';

const keys = LS.get('bc_keys', {});
export function roomKey(code) {
  if (!keys[code]) { keys[code] = crypto.getRandomValues(new Uint32Array(4)).join('-'); LS.set('bc_keys', keys); }
  return keys[code];
}
