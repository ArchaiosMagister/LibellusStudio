// Only Studio editions with Word enabled receive these helpers. The separate
// original Libellus app is unaffected. Never redistribute upstream binaries.
const WORD_RUNTIME_PREFIX="archaiosmagister-libellus-word-runtime-"+SCOPE+"-";
const WORD_RUNTIME_CACHE=WORD_RUNTIME_PREFIX+WORD_RUNTIME.hash;
const wordAssets=new Map(WORD_RUNTIME.files.map(f=>[new URL(WORD_RUNTIME.base+f.path,SCOPE).href,f]));
const wordKey=(f,scope=SCOPE)=>new Request(new URL("word-runtime-cache/"+WORD_RUNTIME.hash+"/"+f.path,scope));
// Only the exact former beta scope and identical pinned runtime inventory.
// The beta importer already verified SHA-256 before storing these bytes.
// Do not share unrelated PWA caches, copy 236 MiB, or delete beta data.
const BETA_SCOPE=WORD_RUNTIME.reuseBeta?new URL("word-beta/",SCOPE).href:null;
const BETA_CACHE=BETA_SCOPE?"archaiosmagister-libellus-word-runtime-"+BETA_SCOPE+"-"+WORD_RUNTIME.hash:null;
function usableWordResponse(response,f){return !!response&&response.status===200&&Number(response.headers.get("Content-Length"))===f.bytes;}
// Do not make a status reply depend on cancellation of a large cached body.
// WebKit can resolve the cache match before its stream cancellation settles.
function discardWordResponse(response){if(response?.body)void response.body.cancel().catch(()=>{});}
async function cachedWordResource(cache,f){
  const own=await cache.match(wordKey(f));
  if(usableWordResponse(own,f))return own;
  discardWordResponse(own);
  if(BETA_CACHE){const old=await caches.match(wordKey(f,BETA_SCOPE),{cacheName:BETA_CACHE});if(usableWordResponse(old,f))return old;discardWordResponse(old);}
  return null;
}
const wordInFlight=new Map();
function wordIsolation(response,request){
  if(!response||response.type==="opaque"||response.type==="opaqueredirect"||response.status===0)return response;
  // A binary from the same origin needs no isolation headers of its own.
  // Preserve the original Response for Emscripten instantiateStreaming and
  // its filesystem loader; recreating a Response can lose fetch metadata.
  const word=wordAssets.get(request.url);
  if(word&&/\.(?:wasm|data)$/.test(word.path))return response;
  const headers=new Headers(response.headers);
  headers.set("Cross-Origin-Opener-Policy","same-origin");headers.set("Cross-Origin-Embedder-Policy","require-corp");headers.set("Cross-Origin-Resource-Policy","same-origin");
  // LibreOffice 2.7.2's generated Emscripten/Embind bindings compile JS
  // internally (the browser reports EvalError under wasm-unsafe-eval alone).
  // Permit this ONLY for the pinned Word worker entry points. No arbitrary
  // same-origin JS or network endpoints are whitelisted in these workers.
  if(word&&["dist/browser.worker.global.js","wasm/soffice.js","wasm/soffice.worker.js"].includes(word.path)){
    const resource=path=>new URL(WORD_RUNTIME.base+path,SCOPE).href;
    const scripts=["dist/browser.worker.global.js","wasm/soffice.js","wasm/soffice.worker.js"].map(resource).join(" ");
    const binaries=["wasm/soffice.wasm","wasm/soffice.data"].map(resource).join(" ");
    headers.set("Content-Security-Policy","default-src 'none'; script-src "+scripts+" 'unsafe-eval'; connect-src "+binaries+"; worker-src "+scripts+"; img-src data: blob:; font-src data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'");
  }
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function wordAsset(request,f){
  const cache=await caches.open(WORD_RUNTIME_CACHE),key=wordKey(f),hit=WORD_RUNTIME.delivery==="local-package"?await cachedWordResource(cache,f):await cache.match(key);
  if(hit)return hit;
  if(WORD_RUNTIME.delivery==="local-package")return new Response("Instala el paquete original de Word.",{status:404});
  if(!wordInFlight.has(f.path)){
    const download=(async()=>{
      const res=await fetch(request.url,{cache:"no-cache",credentials:"same-origin",redirect:"error"});
      if(!res.ok||res.status!==200)throw Error("Motor Word: recurso no disponible.");
      // Sequential cache writes, no clone/tee of the 140 MiB response.
      await cache.put(key,res);
    })();
    wordInFlight.set(f.path,download);
    download.finally(()=>wordInFlight.delete(f.path)).catch(()=>{});
  }
  try{await wordInFlight.get(f.path);return (await cache.match(key))||new Response("Motor Word incompleto",{status:507});}
  catch{return new Response("No se pudo guardar el motor Word",{status:507});}
}
self.addEventListener("message",event=>{
  if(event.data?.type!=="WORD_RUNTIME_STATUS"||!event.ports?.[0])return;
  event.waitUntil((async()=>{
    try{
      const cache=await caches.open(WORD_RUNTIME_CACHE),missing=[];
      if(WORD_RUNTIME.delivery==="local-package"){
        for(const f of WORD_RUNTIME.files){const hit=await cachedWordResource(cache,f);if(!hit)missing.push(f);else discardWordResponse(hit);}
      }else{
        const keys=new Set((await cache.keys()).map(x=>x.url));for(const f of WORD_RUNTIME.files)if(!keys.has(wordKey(f).url))missing.push(f);
      }
      event.ports[0].postMessage({known:true,hash:WORD_RUNTIME.hash,ready:missing.length===0,total:WORD_RUNTIME.files.length,missing:missing.length});
      if(!missing.length)for(const key of await caches.keys())if(key.startsWith(WORD_RUNTIME_PREFIX)&&key!==WORD_RUNTIME_CACHE)await caches.delete(key);
    }catch{event.ports[0].postMessage({known:false,hash:WORD_RUNTIME.hash,ready:false});}
  })());
});
