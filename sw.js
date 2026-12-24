/* Zenite Voo · planejador na web: funciona sem internet e se atualiza sozinho.
   Arquivos do planejador: tenta a internet primeiro (sempre a versão mais nova) e usa a cópia guardada sem sinal.
   Imagens de satélite: guarda as que já foram vistas (até ~3000) para abrir o mapa sem internet. */
const VERSAO = "0.1.29";
const APP = 'zv-app-' + VERSAO, MAPA = 'zv-mapa-v1', MAX_MAPA = 3000;
const ARQUIVOS = ["./", "./index.html", "./registrar.js", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png", "./comum.js", "./exportar.js", "./missao.js", "./motion.css", "./motion.js", "./nuvem-config.js", "./nuvem.js", "./planejador.js", "./lib/firebase-app-compat.js", "./lib/firebase-auth-compat.js", "./lib/firebase-firestore-compat.js", "./lib/jszip.min.js", "./lib/leaflet.css", "./lib/leaflet.js"];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('zv-app-') && k !== APP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()).then(aparar));
});

function comPrazo(p, ms) { return Promise.race([p, new Promise((_, n) => setTimeout(() => n(new Error('prazo')), ms))]); }

let novas = 0;
async function aparar() {
  const c = await caches.open(MAPA); const ks = await c.keys();
  for (let i = 0; i < ks.length - MAX_MAPA * 0.8 && ks.length > MAX_MAPA; i++) await c.delete(ks[i]);   // as mais antigas primeiro
}

self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === self.location.origin) {
    e.respondWith((async () => {
      try {
        const resp = await comPrazo(fetch(r, { cache: 'no-cache' }), 5000);   // nunca mistura versões pelo cache do navegador
        if (resp.ok) { const c = await caches.open(APP); c.put(r, resp.clone()); }
        return resp;
      } catch (err) {
        const guardado = await caches.match(r, { ignoreSearch: true });
        return guardado || (r.mode === 'navigate' ? caches.match('./index.html') : Response.error());
      }
    })());
  } else if (u.hostname === 'server.arcgisonline.com' && /\/World_Imagery\/MapServer\/tile\/\d+\/\d+\/\d+$/.test(u.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(MAPA);
      const guardado = await c.match(r.url);
      if (guardado) return guardado;
      try {
        const resp = await fetch(r.url, { mode: 'cors', credentials: 'omit' });
        if (resp.ok) { c.put(r.url, resp.clone()); if (++novas % 50 === 1) aparar(); }   // apara também na 1ª imagem nova cada vez que o service worker acorda
        return resp;
      } catch (err) { return fetch(r).catch(() => Response.error()); }
    })());
  }
});
