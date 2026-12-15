/* SIIGP – service worker do app de campo (RF-049).
 * Guarda as telas do app de campo e os arquivos estáticos para abrir sem conexão.
 * Os dados (campanha, registros, fotos) ficam no IndexedDB, não aqui. A API nunca é guardada em cache. */
const CACHE = "siigp-campo-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("siigp-campo-") && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isField = (url) => url.pathname === "/campo" || url.pathname.startsWith("/campo/");
const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname === "/campo.webmanifest" || url.pathname.startsWith("/icons/");

async function cacheUrls(urls) {
  const c = await caches.open(CACHE);
  let ok = 0, fail = 0;
  for (const u of urls) {
    try {
      const res = await fetch(u, { credentials: "same-origin", cache: "no-cache" });
      if (res.ok) { await c.put(new URL(u, self.location.origin).pathname, res); ok++; } else fail++;
    } catch { fail++; }
  }
  return { ok, fail };
}

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "cache-urls") {
    e.waitUntil(cacheUrls(e.data.urls || []).then((r) => e.source && e.source.postMessage({ type: "cached", id: e.data.id, ...r })));
  }
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (isStatic(url)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(url.pathname, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(url.pathname, res.clone());
      return res;
    })());
    return;
  }
  if (req.mode === "navigate" && isField(url)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000))]);
        if (res.ok && !res.redirected) c.put(url.pathname, res.clone());
        return res;
      } catch {
        const hit = (await c.match(url.pathname, { ignoreVary: true, ignoreSearch: true })) || (await c.match("/campo", { ignoreVary: true }));
        return hit || new Response("<!doctype html><meta charset=utf-8><title>Sem conexão</title><p style='font-family:sans-serif;padding:24px'>Sem conexão. Esta campanha ainda não foi preparada para uso sem internet neste aparelho.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
  }
});
