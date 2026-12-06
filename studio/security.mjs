import {checkSecurityBytes,passwordOK} from "./security-core.mjs";
export function protectPDF(input,password,confirmation,signal){
  checkSecurityBytes(input);passwordOK(password,confirmation);
  if(signal?.aborted)return Promise.reject(Error("Cifrado cancelado."));
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL("./security-worker.mjs",import.meta.url),{type:"module"});
    let done=false;
    const finish=(fn,v)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener("abort",abort);worker.terminate();fn(v);};
    const abort=()=>finish(reject,Error("Cifrado cancelado."));
    const timer=setTimeout(()=>finish(reject,Error("El cifrado excedió el límite de tiempo.")),120000);
    worker.onerror=()=>finish(reject,Error("Motor de cifrado local no disponible."));
    worker.onmessageerror=()=>finish(reject,Error("Respuesta del motor de cifrado no válida."));
    worker.onmessage=e=>{if(e.data?.ok&&e.data.bytes instanceof ArrayBuffer)finish(resolve,new Uint8Array(e.data.bytes));else finish(reject,Error(e.data?.error||"No se pudo verificar el cifrado."));};
    signal?.addEventListener("abort",abort,{once:true});
    if(signal?.aborted){abort();return;}
    try{const bytes=input.slice();worker.postMessage({kind:"protect",bytes:bytes.buffer,password},[bytes.buffer]);}catch{finish(reject,Error("No se pudo iniciar el cifrado local."));}
  });
}
