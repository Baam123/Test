/* Service worker cho Cùng Chơi: chạy được khi mất mạng (trừ phần kết nối nhiều người).
   Mọi file cùng nguồn đều lấy từ mạng trước (có kiểm tra bản mới), rớt mạng mới dùng bản đã lưu,
   để file mới và file cũ không bao giờ bị trộn lẫn sau một lần cập nhật. */
const CACHE = 'banchoi-v58';
const ASSETS = [
  './', 'index.html', 'manifest.json', 'peerjs.min.js', 'icon-192.png', 'icon-512.png',
  'css/base.css', 'css/games.css', 'css/matchuoc.css', 'css/settings.css', 'css/themes.css',
  'js/main.js',
  'js/core/util.js', 'js/core/state.js', 'js/core/ui.js', 'js/core/session.js', 'js/core/host.js', 'js/core/guest.js',
  'js/core/install.js', 'js/core/room.js', 'js/core/audio.js', 'js/core/speech.js', 'js/core/fx.js', 'js/core/settings.js',
  'js/games/registry.js', 'js/games/loto/rules.js', 'js/games/loto/index.js', 'js/games/tienlen/rules.js', 'js/games/tienlen/index.js', 'js/games/tienlen/bot.js', 'js/games/oanquan/rules.js', 'js/games/oanquan/bot.js', 'js/games/oanquan/index.js', 'js/games/xidach/rules.js', 'js/games/xidach/index.js', 'js/games/baicao/rules.js', 'js/games/baicao/index.js', 'js/games/binh/rules.js', 'js/games/binh/index.js', 'js/games/domino/rules.js', 'js/games/domino/index.js', 'js/games/matchuoc/rules.js', 'js/games/matchuoc/engine.js', 'js/games/matchuoc/bot.js', 'js/games/matchuoc/glyphs.js', 'js/games/matchuoc/tiles.js', 'js/games/matchuoc/land.js', 'js/games/matchuoc/motion.js', 'js/games/matchuoc/index.js', 'js/games/poker/rules.js', 'js/games/poker/engine.js', 'js/games/poker/bot.js', 'js/games/poker/index.js', 'js/games/cochat/rules.js', 'js/games/cochat/bot.js', 'js/games/cochat/index.js', 'js/games/caro/rules.js', 'js/games/caro/bot.js', 'js/games/caro/index.js', 'js/games/othello/rules.js', 'js/games/othello/bot.js', 'js/games/othello/index.js', 'js/games/cotuong/rules.js', 'js/games/cotuong/bot.js', 'js/games/cotuong/index.js', 'js/games/cangua/rules.js', 'js/games/cangua/bot.js', 'js/games/cangua/index.js', 'js/games/covua/rules.js', 'js/games/covua/bot.js', 'js/games/covua/pieces.js', 'js/games/covua/index.js', 'js/games/cothu/rules.js', 'js/games/cothu/bot.js', 'js/games/cothu/index.js', 'js/games/bida/physics.js', 'js/games/bida/ball.js', 'js/games/bida/rules.js', 'js/games/bida/bot.js', 'js/games/bida/index.js', 'js/games/baucua/index.js', 'js/games/baucua/rules.js', 'js/games/bantau/rules.js', 'js/games/bantau/bot.js', 'js/games/bantau/index.js', 'js/core/bots.js', 'js/core/chat.js', 'js/core/icons.js', 'js/core/net.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ASSETS.map((a) => c.add(new Request(a, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const key = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); }
        return res;
      })
      .catch(() => caches.match(key).then((hit) => hit || caches.match(req)))
  );
});
