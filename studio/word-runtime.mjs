// Pinned upstream classic-worker protocol (2.7.2). No external network or
// dependency on the converter's unbounded/private promise implementation.
const ROOT=new URL("./vendor/word/",import.meta.url);
export function clientWordRuntime(){return document.documentElement.dataset.wordDelivery==="local-package";}
export function hasWordRuntime(){return document.documentElement.dataset.wordEngine==="2.7.2";}
export function isolatedWordRuntime(){return hasWordRuntime()&&globalThis.crossOriginIsolated===true&&typeof SharedArrayBuffer!=="undefined"&&!!navigator.serviceWorker?.controller;}
async function cacheStatus(signal){
  const controller=navigator.serviceWorker?.controller;if(!controller)throw Error("El motor local requiere que la PWA esté instalada y controlada.");
  return new Promise((resolve,reject)=>{
    const channel=new MessageChannel(),done=(err,data)=>{clearTimeout(timer);signal?.removeEventListener("abort",abort);channel.port1.close();err?reject(err):resolve(data);};
    const abort=()=>done(Error("Operación cancelada.")),timer=setTimeout(()=>done(Error("No se pudo comprobar el almacenamiento del motor.")),15000);
    if(signal?.aborted){abort();return;}signal?.addEventListener("abort",abort,{once:true});
    channel.port1.onmessage=e=>done(null,e.data);
    try{controller.postMessage({type:"WORD_RUNTIME_STATUS"},[channel.port2]);}catch(e){done(e);}
  });
}
export async function wordRuntimeStatus(){try{return await cacheStatus();}catch{return {ready:false,known:false};}}
export async function cacheWordRuntime(signal,progress=()=>{}){
  if(!isolatedWordRuntime())throw Error("Activa el motor local antes de convertir.");
  const res=await fetch(new URL("runtime.json",ROOT),{signal});if(!res.ok)throw Error("No se encuentra el inventario del motor Word.");
  const manifest=await res.json();
  if(manifest.version!=="2.7.2"||!Array.isArray(manifest.files)||manifest.files.length!==5)throw Error("Inventario del motor Word no válido.");
  let state=await cacheStatus(signal);if(state.hash!==manifest.hash)throw Error("El motor y la PWA pertenecen a compilaciones distintas. Actualiza la aplicación.");
  if(state.ready)return state;
  if(clientWordRuntime())throw Error("Instala primero el paquete original de Word.");
  for(const [i,file] of manifest.files.entries()){
    if(!/^(?:dist\/browser\.worker\.global\.js|wasm\/soffice(?:\.worker)?\.(?:js|wasm|data))$/.test(file.path))throw Error("Ruta del motor no válida.");
    progress({step:i+1,total:manifest.files.length,path:file.path});
    // The SW commits one complete response to Cache Storage before returning it.
    // Do not materialize the huge binary a second time in the main thread.
    const response=await fetch(new URL(file.path,ROOT),{cache:"no-store",signal});
    if(!response.ok)throw Error("No se pudo guardar "+file.path+" ("+response.status+"). Comprueba el espacio disponible.");
    if(response.body)await response.body.cancel();
  }
  state=await cacheStatus(signal);
  if(!state.ready||state.hash!==manifest.hash)throw Error("La caché del motor está incompleta. No se iniciará la conversión.");
  return state;
}
export async function importWordPackage(file,signal,progress){
  if(!clientWordRuntime()||!isolatedWordRuntime())throw Error("Activa primero el motor local.");
  const manifest=await (await fetch(new URL("runtime.json",ROOT),{signal})).json(),reg=await navigator.serviceWorker.getRegistration();
  if(!reg||new URL(reg.scope).href!==new URL("./",location.href).href)throw Error("La instalación de Word no está controlada por su PWA.");
  const state=await cacheStatus(signal);if(state.hash!==manifest.hash)throw Error("Actualiza la PWA antes de instalar el paquete.");
  if(state.ready)return state;
  const {installWordPackage,downloadWordPackage}=await import("./word-package.mjs");
  if(file)await installWordPackage(file,manifest,reg.scope,signal,progress);
  else await downloadWordPackage(manifest,reg.scope,signal,progress);
  const saved=await cacheStatus(signal);if(!saved.ready||saved.hash!==manifest.hash)throw Error("No se pudo completar el almacenamiento local.");
  return saved;
}
export function createWordWorker(fonts=[],onProgress=()=>{}){
  const worker=new Worker(new URL("dist/browser.worker.global.js",ROOT)),pending=new Map();
  let serial=0,closed=false,loaded=false;
  let loadResolve,loadReject;
  const start=new Promise((resolve,reject)=>{loadResolve=resolve;loadReject=reject;});
  // Attach a handler immediately: a user can cancel before initialize awaits.
  start.catch(()=>{});
  const loadTimer=setTimeout(()=>close(Error("El worker de Word no ha arrancado.")),20000);
  function close(reason=Error("Operación cancelada.")){
    if(closed)return;closed=true;clearTimeout(loadTimer);worker.terminate();
    if(!loaded)loadReject(reason);
    for(const p of pending.values()){clearTimeout(p.timer);p.reject(reason);}pending.clear();
  }
  worker.onerror=e=>close(Error(e.message||"El motor Word ha fallado."));
  worker.onmessageerror=()=>close(Error("Respuesta del motor Word ilegible."));
  worker.onmessage=e=>{
    const m=e.data;if(m?.type==="loaded"){loaded=true;clearTimeout(loadTimer);loadResolve();return;}
    if(m?.type==="progress"){onProgress(m.progress||{});return;}
    const p=pending.get(m?.id);if(!p)return;
    pending.delete(m.id);clearTimeout(p.timer);
    if(m.type==="error")p.reject(Error(String(m.error||"Error de LibreOffice.")));
    else if(m.type==="ready")p.resolve();
    else if(m.type==="result")p.resolve(m.data);
    else p.reject(Error("Respuesta inesperada del motor Word."));
  };
  function request(type,data,ms,transfer=[]){
    if(closed)return Promise.reject(Error("El motor Word está cerrado."));
    return new Promise((resolve,reject)=>{
      const id=++serial,timer=setTimeout(()=>close(Error("El motor Word excedió el límite de tiempo.")),ms);
      pending.set(id,{resolve,reject,timer});
      try{worker.postMessage({type,id,...data},transfer);}catch(e){close(e);}
    });
  }
  return {
    async initialize(){
      await start;
      const path=s=>new URL("wasm/"+s,ROOT).href;
      await request("init",{sofficeJs:path("soffice.js"),sofficeWasm:path("soffice.wasm"),sofficeData:path("soffice.data"),sofficeWorkerJs:path("soffice.worker.js"),enableProgressTracking:false,verbose:false,fonts},180000);
    },
    async convert(bytes){
      // Copy before transfer, so the pristine original can still be downloaded.
      const copy=bytes.slice(),result=await request("convert",{inputData:copy,inputExt:"docx",outputFormat:"pdf",filterOptions:""},180000,[copy.buffer]);
      const pdf=result instanceof Uint8Array?result:new Uint8Array(result);
      if(pdf.length<5||String.fromCharCode(...pdf.subarray(0,5))!=="%PDF-")throw Error("El conversor no devolvió un PDF válido.");
      return pdf;
    },
    close
  };
}
