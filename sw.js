// Offline play (Alex, 06.12.2026): a service worker that keeps the last build
// on the device, so the Home Screen app opens with no network.
//
// Not bundled and not type-checked: vite.config.ts copies this file to
// dist/sw.js after each build and fills in VERSION (a hash of the build) and
// FILES (every file in dist/). src/main.ts registers it, in builds only.
//
// - Every *.github.io project page of the account shares one origin, and so one
//   Cache Storage: cache names start "london-season:", like the saves, and only
//   those are ever deleted.
// - Opening the game asks the network first, so a new build shows as soon as
//   the phone is online; with no network, or no answer within NAV_TIMEOUT_MS,
//   it opens the build on the device.
// - Everything else (the hashed scripts and styles, icons, the manifest) comes
//   from the device, else from the network. Nothing is cached at run time: the
//   device holds exactly one whole build, the one this worker installed.

const VERSION = "0e7b27652570";
const FILES = ["apple-touch-icon.png","assets/main-Cg7L_Xxk.js","assets/main-GcQyBclb.css","assets/p2-CRo9eZrm.js","assets/p2-H00_Zc2P.css","assets/rng-D07phy_z.js","icon-192.png","icon-512.png","icon.svg","index.html","manifest.webmanifest","p2/index.html","p2/manifest.webmanifest"];
const PREFIX = 'london-season:';
const CACHE = `${PREFIX}${VERSION}`;
/** How long opening the game waits for the network (Claude's choice, 06.12.2026). */
const NAV_TIMEOUT_MS = 4000;

const scope = self.registration.scope;
const at = (file) => new URL(file, scope).href;
const SHELL = at('index.html');

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' skips the HTTP cache, so index.html matches FILES.
      .then((c) => c.addAll(FILES.map((f) => new Request(at(f), { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(scope)) return;
  event.respondWith(req.mode === 'navigate' ? openGame(req) : fromDevice(req));
});

async function openGame(req) {
  const network = fetch(req);
  network.catch(() => {});
  try {
    const res = await Promise.race([network, new Promise((r) => setTimeout(r, NAV_TIMEOUT_MS, null))]);
    if (res && res.ok) return res;
  } catch {
    // no network: open the build on the device
  }
  // The page asked for (P2 lives at p2/, 111226-10), else the first page.
  const page = new URL(req.url);
  page.search = '';
  page.hash = '';
  if (page.pathname.endsWith('/')) page.pathname += 'index.html';
  const saved =
    (await caches.match(page.href, { cacheName: CACHE, ignoreVary: true })) ??
    (await caches.match(SHELL, { cacheName: CACHE, ignoreVary: true }));
  return saved ?? network; // nothing on the device yet: wait for the network
}

// caches.match, not caches.open: an old worker still answering a request must
// not bring back the cache the new one has just deleted. ignoreVary: the
// server's Vary (Origin on vite preview, Accept-Encoding on GitHub Pages)
// would otherwise miss the module script, which sends an Origin.
async function fromDevice(req) {
  const saved = await caches.match(req, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true });
  return saved ?? fetch(req);
}
