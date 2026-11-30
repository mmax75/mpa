// ============================================================
//  Service Worker — Marina Porto Antico | Turni 2.0
// ============================================================
//  AD OGNI RILASCIO: cambia VERSION qui sotto E in version.json
//  E in APP_VERSION dentro index.html (stesso numero nei tre file).
// ============================================================
const VERSION = '2.0.4';
const CACHE_NAME = 'marina-turni-' + VERSION;

// Installazione: prepara la copia offline e si attiva subito
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.addAll(['./index.html', './manifest.json'])).catch(() => {})
  );
});

// Chiede a una pagina aperta che versione è. La 2.0 risponde; la vecchia app no.
function askVersion(client) {
  return new Promise((resolve) => {
    try {
      const ch = new MessageChannel();
      const t = setTimeout(() => resolve(null), 1500);
      ch.port1.onmessage = (ev) => { clearTimeout(t); resolve(ev.data && ev.data.v || null); };
      client.postMessage({ t: 'mpa-ping' }, [ch.port2]);
    } catch (e) { resolve(null); }
  });
}

// Attivazione: cancella le cache vecchie, prende il controllo e
// RICARICA le pagine ancora aperte con la versione vecchia.
self.addEventListener('activate', (event) => {
  const ready = (async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })();
  event.waitUntil(ready);
  // La ricarica va fatta DOPO l'attivazione (fuori da waitUntil): durante l'attivazione
  // le richieste di pagina restano in attesa e la ricarica si bloccherebbe.
  ready.then(async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await Promise.all(list.map(async (c) => {
      const v = await askVersion(c);
      if (v !== VERSION && c.navigate) { try { await c.navigate(c.url); } catch (e) {} }
    }));
  }).catch(() => {});
});

// Rete prima di tutto (sempre l'ultima versione); se offline, la copia salvata.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, font, ecc. passano diretti
  if (url.pathname.endsWith('/version.json')) return; // sempre dalla rete
  const net = req.mode === 'navigate'
    ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(req, { cache: 'no-cache' });
  event.respondWith(
    net.then((res) => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(req.mode === 'navigate' ? './index.html' : req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});
