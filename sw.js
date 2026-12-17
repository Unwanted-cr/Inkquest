const CACHE="inkquest-shell-0.4.0",ASSETS=["./","./index.html","./style.css","./app.js","./manifest.json","./icon.svg"];
// Keep CACHE in sync with VERSION in app.js. Network first (3s), cache as the offline fallback.
self.addEventListener("install",e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:"reload"})))))});
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith("inkquest")&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>clients.claim())));
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  const net=fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{})}return r});
  const wait=new Promise((_,no)=>setTimeout(no,3000));
  e.respondWith(Promise.race([net,wait]).catch(()=>caches.match(e.request).then(hit=>hit||net.catch(()=>caches.match("./index.html")))));
});
