/* Mã bí mật giữ chỗ ngồi: mỗi máy một mã cho mỗi phòng */
import { LS } from './util.js';

const keys = LS.get('bc_keys', {});
export function roomKey(code) {
  if (!keys[code]) { keys[code] = crypto.getRandomValues(new Uint32Array(4)).join('-'); LS.set('bc_keys', keys); }
  return keys[code];
}
