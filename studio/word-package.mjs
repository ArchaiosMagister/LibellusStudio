// Import only exact, verified runtime bytes from the user's local copy of
// the upstream npm .tgz. No documents, fonts or runtime are uploaded.
// Bounded streaming TAR parser: do not expand the entire archive into RAM.
const MAX_PACKAGE=320*1024*1024,MAX_EXPANDED=768*1024*1024,MAX_ENTRIES=20000;
const REQUIRED=["wasm/soffice.wasm","wasm/soffice.data","wasm/soffice.js","wasm/soffice.worker.js","dist/browser.worker.global.js"];
export const WORD_PACKAGE_URL="https://registry.npmjs.org/@matbee/libreoffice-converter/-/libreoffice-converter-2.7.2.tgz";
export function validatePackageManifest(manifest){
  if(manifest.version!=="2.7.2"||manifest.delivery!=="local-package"||!/^[a-f0-9]{24}$/.test(manifest.hash)||!Array.isArray(manifest.files)||manifest.files.length!==REQUIRED.length)throw Error("Inventario del motor Word no válido.");
  const found=new Set();
  for(const f of manifest.files){
    if(!REQUIRED.includes(f.path)||found.has(f.path)||!Number.isSafeInteger(f.bytes)||f.bytes<100||f.bytes>160*1024*1024||!/^[a-f0-9]{64}$/.test(f.sha256))throw Error("Inventario del motor Word no válido.");
    found.add(f.path);
  }
  return manifest;
}
function octal(bytes,label){
  const s=new TextDecoder("ascii").decode(bytes).replace(/\0.*$/s,"").trim();
  if(!/^[0-7]+$/.test(s))throw Error("Cabecera TAR no válida ("+label+").");
  const n=Number.parseInt(s,8);if(!Number.isSafeInteger(n)||n<0)throw Error("Tamaño TAR no válido.");return n;
}
function field(bytes){const i=bytes.indexOf(0);return new TextDecoder("utf-8",{fatal:true}).decode(i<0?bytes:bytes.subarray(0,i));}
export async function readPackage(stream,manifest,onFile,signal,progress=()=>{}){
  validatePackageManifest(manifest);
  const required=new Map(manifest.files.map(f=>["package/"+f.path,f])),seen=new Set(),reader=stream.getReader();
  let chunk=new Uint8Array(0),offset=0,total=0,entries=0;
  const abort=()=>{void reader.cancel().catch(()=>{});};
  function check(){if(signal?.aborted)throw Error("Instalación cancelada.");}
  async function take(length,keep){
    if(!Number.isSafeInteger(length)||length<0||total+length>MAX_EXPANDED)throw Error("El paquete descomprimido excede el límite.");
    const out=keep?new Uint8Array(length):null;let position=0;
    while(position<length){
      check();
      if(offset===chunk.length){
        const next=await reader.read();check();
        if(next.done)throw Error("Paquete incompleto o truncado.");
        chunk=next.value;offset=0;if(!chunk.length)continue;
      }
      const n=Math.min(length-position,chunk.length-offset);
      if(out)out.set(chunk.subarray(offset,offset+n),position);
      offset+=n;position+=n;total+=n;
    }
    return out;
  }
  signal?.addEventListener("abort",abort,{once:true});
  try{
    check();
    while(true){
      const h=await take(512,true);
      if(h.every(x=>x===0)){
        const end=await take(512,true);if(!end.every(x=>x===0))throw Error("Fin de TAR no válido.");
        break;
      }
      if(++entries>MAX_ENTRIES)throw Error("Demasiadas entradas en el paquete.");
      let checksum=0;for(let i=0;i<512;i++)checksum+=i>=148&&i<156?32:h[i];
      if(checksum!==octal(h.subarray(148,156),"checksum"))throw Error("Cabecera TAR dañada.");
      const size=octal(h.subarray(124,136),"size"),name=field(h.subarray(0,100)),prefix=field(h.subarray(345,500)),path=prefix?prefix+"/"+name:name;
      const file=required.get(path);
      if(file){
        if(seen.has(path)||![0,48].includes(h[156])||file.bytes!==size)throw Error("Entrada del motor inválida: "+file.path);
        progress({step:seen.size+1,total:required.size,path:file.path});
        const data=await take(size,true);
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),b=>b.toString(16).padStart(2,"0")).join("");
        check();if(digest!==file.sha256)throw Error("La huella del motor no coincide: "+file.path);
        await onFile(file,data);check();seen.add(path);
      }else await take(size,false);
      await take((512-size%512)%512,false);
    }
    if(seen.size!==required.size)throw Error("El archivo no contiene los cinco recursos exactos del motor 2.7.2.");
    return seen.size;
  }finally{signal?.removeEventListener("abort",abort);await reader.cancel().catch(()=>{});reader.releaseLock();}
}
async function installWordStream(stream,manifest,scope,signal,progress){
  if(typeof DecompressionStream==="undefined"||!crypto.subtle||!globalThis.caches)throw Error("Este navegador no permite instalar el motor local.");
  let compressed=0;
  const bounded=stream.pipeThrough(new TransformStream({transform(chunk,controller){
    compressed+=chunk.byteLength;if(compressed>MAX_PACKAGE)throw Error("El paquete del motor supera 320 MiB.");
    controller.enqueue(chunk);
  }}));
  validatePackageManifest(manifest);
  const prefix="archaiosmagister-libellus-word-runtime-"+scope+"-";
  const cache=await caches.open(prefix+manifest.hash);
  const key=f=>new Request(new URL("word-runtime-cache/"+manifest.hash+"/"+f.path,scope));
  const types={".js":"text/javascript",".wasm":"application/wasm",".data":"application/octet-stream"};
  return readPackage(bounded.pipeThrough(new DecompressionStream("gzip")),manifest,async(f,bytes)=>{
    const ext=f.path.slice(f.path.lastIndexOf(".")),headers={"Content-Type":types[ext],"Content-Length":String(f.bytes),"Cross-Origin-Resource-Policy":"same-origin"};
    // Only bytes which passed the individual SHA-256 are ever exposed to
    // the service worker. Partial installs cannot enable the converter.
    await cache.put(key(f),new Response(new Blob([bytes]),{headers}));
  },signal,progress);
}

export async function installWordPackage(file,manifest,scope,signal,progress){
  if(!(file instanceof Blob)||file.size<100||file.size>MAX_PACKAGE)throw Error("Selecciona el paquete original .tgz (máximo 320 MiB).");
  return installWordStream(file.stream(),manifest,scope,signal,progress);
}
export async function downloadWordPackage(manifest,scope,signal,progress){
  validatePackageManifest(manifest);
  // Only the pinned public upstream tarball. No Word data, credentials,
  // user fonts, or referrer are sent, and redirects are refused.
  if(typeof DecompressionStream==="undefined"||!crypto.subtle||!globalThis.caches)throw Error("Este navegador no permite instalar el motor local.");
  let response;
  try{response=await fetch(WORD_PACKAGE_URL,{mode:"cors",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal});}
  catch(e){if(signal?.aborted)throw e;throw Error("No se pudo descargar el motor original. Comprueba Internet o usa la instalación manual del motor.");}
  if(!response.ok||!response.body)throw Error("El proveedor del motor no está disponible ("+response.status+").");
  const size=Number(response.headers.get("content-length"));
  if(size>MAX_PACKAGE){await response.body.cancel();throw Error("El paquete del motor supera 320 MiB.");}
  return installWordStream(response.body,manifest,scope,signal,progress);
}
