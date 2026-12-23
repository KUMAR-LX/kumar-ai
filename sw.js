const CACHE = "kumar-v3";
const FILES = ["./", "index.html", "app.js", "manifest.json",
  "https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js",
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js"];

self.addEventListener("install", e =>
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));

self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k.startsWith("kumar-") && k !== CACHE).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    // library ki wasm files bhi offline ke liye save karo (bade models library khud save karti hai)
    if (res.ok && new URL(e.request.url).host === "cdn.jsdelivr.net") {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    }
    return res;
  })));
});
