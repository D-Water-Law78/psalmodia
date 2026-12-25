// Psalmodia hors connexion. La page est prise sur le réseau d'abord (pour avoir toujours la dernière version),
// le reste en cache. Le cache « psalmodia-audio » (les chants enregistrés) n'est jamais effacé.
const C = 'psalmodia-c14cfa410d';
const KEEP = 'psalmodia-audio';
// 25/12 : paroles en paquets (tools/paroles_site.py), gardés d'une version à l'autre ; seuls ceux qui ont changé sont retéléchargés
const P = C.replace(/-[^-]*$/, '') + '-paroles', PAQ = /paroles\/p\d\d-[0-9a-f]{10}\.js/g, enVol = {};
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];
async function paquet(url) {
  const c = await caches.open(P), h = await c.match(url); if (h) return h;
  const v = enVol[url] = enVol[url] || fetch(url).then(res => res.ok ? res : fetch(url, { cache: 'reload' })).then(async res => { if (res.ok) await c.put(url, res.clone()); return res; }).finally(() => { delete enVol[url]; });
  return (await v).clone();
}
// La page n'est gardée pour le hors connexion qu'une fois toutes ses paroles là ; ensuite les anciens paquets partent
async function garder(res) {
  const l = [...new Set((await res.clone().text()).match(PAQ) || [])].map(x => new URL(x, self.registration.scope).href);
  if (!(await Promise.all(l.map(paquet))).every(r => r.ok)) throw new Error('paroles');
  await (await caches.open(C)).put('./index.html', res);
  const c = await caches.open(P);
  for (const k of await c.keys()) if (!l.includes(k.url)) await c.delete(k);
}
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL).then(() => c.match('./index.html'))).then(garder)); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== KEEP && k !== P).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (r.mode === 'navigate' || (u.origin === location.origin && /\/(index\.html)?$/.test(u.pathname))) {
    const page = fetch(r, { cache: 'no-store' });
    e.waitUntil(page.then(res => res.ok && garder(res.clone())).catch(() => {}));
    e.respondWith(page.catch(() => caches.match('./index.html', { cacheName: C }).then(h => h || caches.match(r))));
    return;
  }
  if (u.origin === location.origin && u.pathname.match(PAQ)) { e.respondWith(paquet(u.origin + u.pathname)); return; }
  // L'audio (même adresse que l'appli) passe directement : Safari exige des réponses par morceaux (206),
  // et l'appli enregistre déjà les chants elle-même ; les mettre ici en ferait un double sur l'iPhone.
  if (r.headers.has('range') || /\/psalmodia-audio\/|\.(m4a|mp3|aac|wav|ogg)$/i.test(u.pathname)) return;
  if (u.origin !== location.origin && !/(^|\.)(gstatic|googleapis)\.com$/.test(u.hostname)) return;
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(r, { ignoreSearch: u.origin === location.origin });
    const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
