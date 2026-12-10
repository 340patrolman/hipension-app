// 오프라인용 서비스 워커. 같은 출처의 앱 파일만 캐시한다(외부 요청 없음).
// 판을 올릴 때 CACHE 이름을 바꾼다. 먼저 캐시로 답하고 뒤에서 새 판을 받아 둔다(stale-while-revalidate).
const CACHE = "hipension-v7-20261205";
const FILES = ["./", "index.html", "app.css", "manifest.json", "icon-192.png", "icon-512.png", "qr.svg",
  "src/app.js", "src/engine.js", "src/household.js", "src/guide.js", "src/plan.js", "rules/rules_2026_2027.json"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.indexOf("hipension-") === 0 && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
