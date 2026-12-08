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
export async function wordRuntimeStatus(signal){try{return await cacheStatus(signal);}catch{return {ready:false,known:false};}}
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
  const state=await cacheStatus(signal);if(state.known!==true)throw Error("No se pudo comprobar el motor local; no se iniciará ninguna descarga.");if(state.hash!==manifest.hash)throw Error("Actualiza la PWA antes de instalar el paquete.");
  if(state.ready)return state;
  const {installWordPackage,downloadWordPackage}=await import("./word-package.mjs");
  if(file)await installWordPackage(file,manifest,reg.scope,signal,progress);
  else await downloadWordPackage(manifest,reg.scope,signal,progress);
  const saved=await cacheStatus(signal);if(!saved.ready||saved.hash!==manifest.hash)throw Error("No se pudo completar el almacenamiento local.");
  return saved;
}
// Distinguish an engine startup deadlock from a DOCX conversion failure.
const initTimeout=message=>Object.assign(Error(message),{code:"WORD_INIT_TIMEOUT"});
const cancelled=()=>Object.assign(Error("Operación cancelada."),{code:"WORD_CANCELLED"});
const convertTimeout=()=>Object.assign(Error("La conversión de Word excedió el límite de tiempo."),{code:"WORD_CONVERT_TIMEOUT"});
const DEFAULT_TIMES=Object.freeze({load:20000,init:180000,filesystem:60000,convert:180000,drain:6000,retryDelay:500});

export function createWordWorker(fonts=[],onProgress=()=>{},options={}){
  const times={...DEFAULT_TIMES,...options.times};
  const worker=(options.workerFactory||((url)=>new Worker(url)))(new URL("dist/browser.worker.global.js",ROOT)),pending=new Map();
  let serial=0,closed=false,loaded=false,initialized=false,disposing=null;
  let loadResolve,loadReject;
  const start=new Promise((resolve,reject)=>{loadResolve=resolve;loadReject=reject;});
  start.catch(()=>{});
  const loadTimer=setTimeout(()=>close(initTimeout("El worker de Word no ha arrancado.")),times.load);
  function clearRequest(p){clearTimeout(p.timer);clearTimeout(p.stall);}
  function close(reason=cancelled()){
    if(closed)return;closed=true;initialized=false;clearTimeout(loadTimer);
    worker.terminate();
    if(!loaded)loadReject(reason);
    for(const p of pending.values()){clearRequest(p);p.reject(reason);}pending.clear();
  }
  worker.onerror=e=>close(Error(e.message||"El motor Word ha fallado."));
  worker.onmessageerror=()=>close(Error("Respuesta del motor Word ilegible."));
  worker.onmessage=e=>{
    if(closed)return;
    const m=e.data;if(m?.type==="loaded"){loaded=true;clearTimeout(loadTimer);loadResolve();return;}
    const p=pending.get(m?.id);if(!p)return;
    if(m.type==="progress"){
      const progress=m.progress||{};
      // Once the WASM/filesystem are available, the pinned upstream emits
      // phase=filesystem before injecting fonts and entering LibreOfficeKit.
      // A stalled native initialization cannot be fixed by waiting indefinitely.
      // Do not reset this timer on duplicate phase events.
      if(p.type==="init"&&progress.phase==="filesystem"&&!p.stall){
        p.stall=setTimeout(()=>close(initTimeout("El motor Word se ha bloqueado al inicializar LibreOfficeKit.")),times.filesystem);
      }
      onProgress({...progress,operation:p.type});return;
    }
    pending.delete(m.id);clearRequest(p);
    if(m.type==="error")p.reject(Error(String(m.error||"Error de LibreOffice.")));
    else if(m.type==="ready")p.resolve();
    else if(m.type==="result")p.resolve(m.data);
    else p.reject(Error("Respuesta inesperada del motor Word."));
  };
  function request(type,data,ms,transfer=[],operation=type){
    if(closed)return Promise.reject(Error("El motor Word está cerrado."));
    return new Promise((resolve,reject)=>{
      const id=++serial,timer=setTimeout(()=>close(operation==="init"?initTimeout("El motor Word no ha terminado de arrancar."):(operation==="drain"?Error("El motor no ha confirmado el fin de las operaciones."):convertTimeout())),ms);
      pending.set(id,{type:operation,resolve,reject,timer,stall:null});
      try{worker.postMessage({type,id,...data},transfer);}catch(e){close(e);}
    });
  }
  return {
    async initialize(){
      await start;
      const path=s=>new URL("wasm/"+s,ROOT).href;
      await request("init",{sofficeJs:path("soffice.js"),sofficeWasm:path("soffice.wasm"),sofficeData:path("soffice.data"),sofficeWorkerJs:path("soffice.worker.js"),enableProgressTracking:false,verbose:false,fonts},times.init);
      initialized=true;
    },
    async convert(bytes){
      if(!initialized||disposing)throw Error("El motor Word no está listo.");
      // Keep the source intact: a timed-out conversion may use a fresh worker.
      const copy=bytes.slice(),result=await request("convert",{inputData:copy,inputExt:"docx",outputFormat:"pdf",filterOptions:""},times.convert,[copy.buffer]);
      const pdf=result instanceof Uint8Array?result:new Uint8Array(result);
      if(pdf.length<5||String.fromCharCode(...pdf.subarray(0,5))!=="%PDF-")throw Error("El conversor no devolvió un PDF válido.");
      return pdf;
    },
    async dispose(){
      if(disposing)return disposing;
      if(closed||!initialized){close();return false;}
      // Pinned upstream handleConvert is synchronous, with documentDestroy
      // and temporary file unlinking in its finally block. The next init
      // message can be handled only after that block has returned; when
      // already initialized, handleInit immediately responds "ready" without
      // touching WASM or the input. This is a queue barrier, NOT another init.
      // Do NOT send "destroy": upstream 2.7.2 reads a non-exported PThread
      // property, aborting Emscripten after LOK destruction (run 47838289460).
      // Drain the document operations, then use browser-owned termination.
      disposing=(async()=>{
        try{await request("init",{},times.drain,[],"drain");return true;}
        catch{return false;}
        finally{close();}
      })();
      return disposing;
    },
    isReady:()=>initialized&&!closed&&!disposing,
    close
  };
}

function checkAbort(signal){if(signal?.aborted)throw cancelled();}
function retryPause(ms,signal){
  checkAbort(signal);
  return new Promise((resolve,reject)=>{
    const done=()=>{signal?.removeEventListener("abort",abort);resolve();};
    const abort=()=>{clearTimeout(timer);signal?.removeEventListener("abort",abort);reject(cancelled());};
    const timer=setTimeout(done,ms);signal?.addEventListener("abort",abort,{once:true});
  });
}

// One recovery budget per session, including comparison sessions. A native
// export timeout may be transient even after initialization has completed.
// Terminate the old worker BEFORE opening another; retry only the unfinished
// conversion with the original bytes. Never replay the work callback, retry
// document errors, invalid PDFs or cancellation, or call upstream destroy.
export async function withWordWorker(work,{fonts=[],signal,onProgress=()=>{},onState=()=>{},workerOptions={}}={}){
  let converter=null,attempt=0,initialized=false,converting=false,active=true;
  const abort=()=>converter?.close(cancelled());
  signal?.addEventListener("abort",abort,{once:true});
  async function recover(phase){
    converter?.close();converter=null;initialized=false;
    checkAbort(signal);onState({stage:"retry",attempt,phase});
    await retryPause(workerOptions.times?.retryDelay??DEFAULT_TIMES.retryDelay,signal);
  }
  async function open(){
    for(;;){
      checkAbort(signal);++attempt;onState({stage:"init",attempt});checkAbort(signal);
      converter=createWordWorker(fonts,onProgress,workerOptions);
      try{await converter.initialize();checkAbort(signal);initialized=true;return;}
      catch(e){
        checkAbort(signal);
        if(attempt>=2||e?.code!=="WORD_INIT_TIMEOUT")throw e;
        await recover("init");
      }
    }
  }
  try{
    await open();
    const session={
      isReady:()=>active&&!converting&&!!converter?.isReady(),
      async convert(bytes){
        checkAbort(signal);
        if(!active||converting||!converter?.isReady())throw Error("El motor Word no está listo.");
        converting=true;
        try{
          for(;;){
            checkAbort(signal);onState({stage:"convert",attempt});checkAbort(signal);
            try{const pdf=await converter.convert(bytes);checkAbort(signal);return pdf;}
            catch(e){
              checkAbort(signal);
              if(attempt>=2||e?.code!=="WORD_CONVERT_TIMEOUT")throw e;
              await recover("convert");await open();
            }
          }
        }finally{converting=false;}
      }
    };
    const result=await work(session);checkAbort(signal);return result;
  }finally{
    active=false;
    try{
      if(initialized&&!signal?.aborted){
        onState({stage:"dispose",attempt});
        const drained=await converter.dispose();
        onState({stage:"disposed",attempt,drained});
      }
    }finally{converter?.close();signal?.removeEventListener("abort",abort);}
  }
}

export async function convertWordBytes(bytes,options={}){
  return withWordWorker(session=>session.convert(bytes),options);
}
