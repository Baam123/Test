/* Máy (người chơi ảo): nằm trên điện thoại của chủ phòng, đánh bằng đúng các hàm mà người thật dùng.

   Mỗi trò muốn có máy thì khai báo bots: true, botTurn(st) -> cid của máy đang tới lượt (hoặc null) và botAct(cid) trong games/registry.js. */
import { broadcast } from './host.js';
import { G, freshState } from './state.js';
import { keepAwake, show, toast } from './ui.js';
import { gameOf } from '../games/registry.js';

const BOT_NAMES = ['Tuyết', 'Đào', 'Diệp', 'Ly', 'Vy'];

export const isBot = (cid) => G.st.players.some((p) => p.cid === cid && p.bot);
export const botCount = () => G.st.players.filter((p) => p.bot).length;

function pushBot() {
  const st = G.st, used = new Set(st.players.map((p) => p.name));
  const nm = BOT_NAMES.find((n) => !used.has('Máy ' + n)) || ('#' + (botCount() + 1));
  st.players.push({ cid: 'bot-' + Math.random().toString(36).slice(2, 7), name: 'Máy ' + nm, wins: 0, online: true, bot: true });
}
export function hostAddBot() {
  const st = G.st;
  if (G.role !== 'host' || st.phase === 'playing') return;
  if (st.players.length >= gameOf(st).maxPlayers) { toast('Phòng đã đủ người'); return; }
  pushBot(); broadcast();
}
export function hostRemoveBot() {
  const st = G.st;
  if (G.role !== 'host' || st.phase === 'playing') return;
  const i = st.players.map((p) => !!p.bot).lastIndexOf(true);
  if (i < 0) return;
  st.players.splice(i, 1); broadcast();
}
export function hostSetBotLevel(level) {
  if (G.role !== 'host') return;
  G.st.botLevel = level === 'easy' ? 'easy' : 'normal'; broadcast();
}

/* Tới lượt máy thì chờ một chút (như người đang nghĩ) rồi mới đánh. Được gọi sau mỗi lần trạng thái ván đổi. */
export function scheduleBot() {
  if (G.role !== 'host' || G.leaving) { clearTimeout(G.botTimer); G.botKey = null; return; }
  const st = G.st, game = gameOf(st);
  if (st.phase !== 'playing' || !game.botTurn) { clearTimeout(G.botTimer); G.botKey = null; return; }
  const cid = game.botTurn(st);
  if (!cid) { clearTimeout(G.botTimer); G.botKey = null; return; }
  /* Vẫn là máy đó đang chờ tới lúc đánh (vd. Lô tô: số mới được hô trong lúc máy chuẩn bị kinh) thì giữ nguyên bộ đếm giờ,
     nếu reset mỗi lần broadcast thì khi khoảng hô số ngắn hơn thời gian suy nghĩ của máy, máy sẽ không bao giờ kịp đánh. */
  const key = st.game + ':' + st.round + ':' + cid;
  if (G.botKey === key) return;
  clearTimeout(G.botTimer);
  G.botKey = key;
  const extra = game.botDelay ? game.botDelay(st) : 0;     // trò có hoạt ảnh thì chờ xong hoạt ảnh
  G.botTimer = setTimeout(() => {
    G.botKey = null;
    if (G.role !== 'host' || G.leaving || G.st.phase !== 'playing' || game.botTurn(G.st) !== cid) { scheduleBot(); return; }
    game.botAct(cid);
  }, 700 + Math.random() * 800 + extra);
}

/* Chơi một mình với máy: không dùng mạng nên chạy được cả khi mất mạng */
export function hostLocal() {
  G.role = 'host'; G.code = 'MÁY'; G.local = true; G.leaving = false;
  G.st = freshState(); G.st.game = G.game;
  G.st.players.push({ cid: G.cid, name: G.name, wins: 0, online: true, host: true });
  const g = gameOf(G.st), n = Math.min(g.soloBots ?? 3, g.maxPlayers - 1);          // trò nào khai báo soloBots thì dùng số đó, không thì 3 máy
  for (let i = 0; i < n; i++) pushBot();
  show('room'); keepAwake(); broadcast();
}

/* Khung "Chơi với máy" trong phòng chờ (chỉ chủ phòng thấy) */
export function botCardHtml(st, opt = {}) {
  const bots = botCount(), lv = st.botLevel === 'easy' ? 'easy' : 'normal';
  return `
    <div class="card">
      <h3>CHƠI VỚI MÁY</h3>
      <div class="row"><span>Số máy trong phòng</span>
        <div class="stepper"><button data-act="botdel" ${bots ? '' : 'disabled'}>−</button><b>${bots}</b><button data-act="botadd" ${st.players.length >= gameOf(st).maxPlayers ? 'disabled' : ''}>+</button></div></div>
      ${opt.noLevel ? '' : `<div class="row"><span>Độ khó của máy</span>
        <div class="segs"><button class="seg${lv === 'easy' ? ' on' : ''}" data-act="botlvl" data-v="easy">Dễ</button><button class="seg${lv === 'normal' ? ' on' : ''}" data-act="botlvl" data-v="normal">Vừa</button></div></div>`}
    </div>`;
}
