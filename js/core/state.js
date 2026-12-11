/* Trạng thái toàn cục */
import { LS } from './util.js';

export function freshState() {
  return { phase: 'lobby', round: 0, players: [], called: [], last: null, winner: null, tickets: 1, interval: 6, auto: false, locked: false, game: 'loto', tl: null, tlLast: null, botLevel: 'normal' };
}

/* =====================================================================
   Trạng thái toàn cục
   ===================================================================== */
export const G = {
  cid: LS.get('bc_cid', null) || (() => { const v = Math.random().toString(36).slice(2, 10) + Date.now().toString(36); LS.set('bc_cid', v); return v; })(),
  name: LS.get('bc_name', ''),
  role: null, code: '',
  peer: null, conns: new Map(), hostConn: null,
  st: freshState(), deck: [],
  my: LS.get('bc_my', { round: 0, code: '', tickets: [], marked: [] }),
  prefs: LS.get('bc_prefs', { autoMark: false }),
  set: Object.assign({ sfx: true, music: false, vib: true, sfxVol: 0.7, musVol: 0.5, track: 'auto', say: true, anim: true }, LS.get('bc_set', {})),
  tlPrev: null, presence: null,
  pin: '', banned: new Set(), keys: {}, lastReact: 0,
  game: 'loto', tlHands: {}, tlHand: [], tlSel: [], lastTurn: null, botTimer: null, local: false, xdData: { hands: {}, deck: [] }, xdHand: [], xdPrev: null, pkData: { hole: {}, deck: [] }, pkHand: [], pkPrev: null, pkRaise: 0, pkRaiseKey: null,
  autoTimer: null, retryTimer: null, retryN: 0,
  joined: false, lost: false, leaving: false,
  seen: { round: -1, n: 0 }, dismissed: 0, popNext: false, wake: null,
};
