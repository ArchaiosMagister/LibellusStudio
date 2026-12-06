// Cada compilacion tiene recursos inmutables y una cache propia de Libellus.
const SCOPE=self.registration.scope;
const PREFIX="archaiosmagister-libellus-"+SCOPE+"-";
const CACHE=PREFIX+"BUILD_HASH";
const ASSETS=BUILD_ASSETS;
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try{await cache.addAll(ASSETS.map(path=>new Request(new URL(path,SCOPE),{cache:"reload"})));}
  catch(e){await caches.delete(CACHE);throw e;}
})()));
self.addEventListener("message",event=>{if(event.data==="SKIP_WAITING")self.skipWaiting();});
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  const previous=(await caches.keys()).filter(k=>k.startsWith(PREFIX)&&k!==CACHE);
  for(const key of previous.slice(0,Math.max(0,previous.length-2)))await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  const u=new URL(event.request.url),scope=new URL(SCOPE);
  if(event.request.method!=="GET"||u.origin!==scope.origin||!u.href.startsWith(SCOPE))return;
  event.respondWith((async()=>{
    const current=await caches.open(CACHE);
    if(event.request.mode==="navigate"&&(u.pathname===scope.pathname||u.pathname===scope.pathname+"index.html")){
      return (await current.match(new URL("./index.html",SCOPE)))||fetch(event.request);
    }
    const hit=await current.match(event.request);
    if(hit)return hit;
    if(u.pathname.startsWith(scope.pathname+"assets/")){
      const old=(await caches.keys()).filter(k=>k.startsWith(PREFIX)&&k!==CACHE).reverse();
      for(const key of old){const match=await (await caches.open(key)).match(event.request);if(match)return match;}
    }
    return fetch(event.request);
  })());
});
