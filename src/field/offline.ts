"use client";
/** RF-049: registra o service worker e guarda as telas e arquivos estáticos do app de campo para abrir sem conexão. */

export async function registerSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    return reg;
  } catch { return null; }
}

/** Página atual, lista de campanhas e todos os arquivos estáticos já carregados (scripts, estilos, fontes). */
function shellUrls(extra: string[]) {
  const set = new Set<string>(extra);
  for (const e of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) {
    const u = new URL(e.name);
    if (u.origin === location.origin && u.pathname.startsWith("/_next/static/")) set.add(u.pathname);
  }
  document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => { const u = new URL(s.src); if (u.origin === location.origin) set.add(u.pathname); });
  document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet][href], link[rel=preload][href], link[rel=manifest][href], link[rel=icon][href]").forEach((l) => { const u = new URL(l.href); if (u.origin === location.origin) set.add(u.pathname); });
  set.add("/campo.webmanifest"); set.add("/icons/campo-192.png");
  return [...set];
}

export async function prepareShell(pages: string[]): Promise<{ ok: number; fail: number } | null> {
  const reg = await registerSW();
  const sw = reg?.active ?? navigator.serviceWorker?.controller;
  if (!sw) return null;
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve) => {
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "cached" && e.data.id === id) { navigator.serviceWorker.removeEventListener("message", onMsg); resolve({ ok: e.data.ok, fail: e.data.fail }); }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    sw.postMessage({ type: "cache-urls", id, urls: shellUrls(pages) });
    setTimeout(() => { navigator.serviceWorker.removeEventListener("message", onMsg); resolve(null); }, 60_000);
  });
}

/** Pede ao navegador para não apagar os dados locais quando faltar espaço. */
export async function persistStorage() {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

/** RF-040: coordenadas só quando o aparelho tem GPS e o usuário autoriza (o navegador pergunta). */
export function getPosition(): Promise<{ latitude: number; longitude: number; gpsAccuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("Este aparelho não informa localização."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: Number(p.coords.latitude.toFixed(7)), longitude: Number(p.coords.longitude.toFixed(7)), gpsAccuracyM: Math.round(p.coords.accuracy * 10) / 10 }),
      (e) => reject(new Error(e.code === 1 ? "Localização não autorizada." : "Não foi possível obter a localização.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}
