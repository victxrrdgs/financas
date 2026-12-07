// Service worker: guarda os arquivos do app para abrir rápido e offline.
// Os dados ficam no cache offline do próprio Firestore.
const V = '5.31.1';
const CACHE = 'financas-' + V ;
const ARQUIVOS = ['./', 'index.html', `styles.css?v=${V}`, `app.js?v=${V}`, `store.js?v=${V}`, `calc.js?v=${V}`, `lock.js?v=${V}`, `planos.js?v=${V}`, `planilha.js?v=${V}`, `parser.js?v=${V}`, `icons.js?v=${V}`, `hoje.js?v=${V}`, `folego.js?v=${V}`, `dividas.js?v=${V}`, `ui.js?v=${V}`, `grupos.js?v=${V}`, `caixa.js?v=${V}`, `rede.js?v=${V}`, `turnstile.js?v=${V}`, `ajuda.js?v=${V}`, `caixinhas.js?v=${V}`, `fechamento.js?v=${V}`, `assinaturas.js?v=${V}`, `voltar.js?v=${V}`, 'fonts/geist-latin.woff2', 'fonts/geist-mono-latin.woff2', 'icons/apple-180.png?v=531', 'firebase-config.js', 'manifest.webmanifest', 'icons/icon-192.png?v=531', 'icons/icon-512.png?v=531', 'icons/maskable-192.png?v=531', 'icons/maskable-512.png?v=531'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== FONTES).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Rede primeiro (para receber atualizações), cache se estiver offline.
// cache: 'no-cache' faz o navegador sempre conferir com o servidor se há versão nova,
// evitando misturar arquivos novos com antigos guardados no cache HTTP.
// Fonte Geist (Google Fonts): cache primeiro, num cache próprio que sobrevive às versões do app.
const FONTES = 'financas-fontes';
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && (url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com')) {
    e.respondWith(caches.open(FONTES).then((c) => c.match(e.request).then((salvo) => salvo || fetch(e.request).then((r) => { if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((r) => { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html')))
  );
});
