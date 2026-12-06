import {openRendered,disposeCanvas} from "./renderer.mjs";
import {renderDpi} from "./conversion.mjs";
import {geometry} from "./pdf.mjs";
import {rawBoxForVisual} from "./core.mjs";
export const LANGS=Object.freeze(["spa","cat","lat","grc","ell","eng"]);
const base=new URL("./vendor/ocr/",import.meta.url);
let library;
export function loadOCR(){
  if(window.Tesseract)return Promise.resolve(window.Tesseract);
  return library??=(new Promise((resolve,reject)=>{
    const script=document.createElement("script");script.src=new URL("tesseract.min.js",base).href;
    let finished=false;
    const finish=(error)=>{if(finished)return;finished=true;clearTimeout(timer);script.onload=script.onerror=null;script.remove();if(error)reject(error);else resolve(window.Tesseract);};
    const timer=setTimeout(()=>finish(Error("No se pudo cargar el motor OCR local a tiempo.")),40000);
    script.onload=()=>finish(window.Tesseract?null:Error("Motor OCR no disponible."));
    script.onerror=()=>finish(Error("No se pudo cargar el motor OCR local."));
    document.head.append(script);
  })).catch(e=>{library=null;throw e;});
}
function guarded(p,signal,ms,label){
  return new Promise((resolve,reject)=>{
    const abort=()=>finish(reject,Error("OCR cancelado."));
    let done=false;const timer=setTimeout(()=>finish(reject,Error(label+" excedió el límite de tiempo.")),ms);
    function finish(fn,value){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener("abort",abort);fn(value);}
    Promise.resolve(p).then(v=>finish(resolve,v),e=>finish(reject,e));
    if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});
  });
}
export async function recognizeDocument(PDFLib,document,{languages,dpi=200,skipText=true,searchable=true,psm="3",signal,progress=()=>{}}){
  if(!Array.isArray(languages)||!languages.length||languages.length>3||languages.some(l=>!LANGS.includes(l))||new Set(languages).size!==languages.length)throw Error("Selecciona entre uno y tres idiomas.");
  if(![150,200,300].includes(dpi)||!["3","6","11"].includes(psm))throw Error("Ajustes OCR no válidos.");
  if(document.getPageCount()>100)throw Error("Máximo 100 páginas por operación OCR. Trabaja por intervalos.");
  if(signal?.aborted)throw Error("OCR cancelado.");
  const bytes=await document.save(),rendered=await openRendered(bytes),parts=[];
  let worker=null,closed=false,processed=0,skipped=0,empty=0,limited=0,index=0,confidence=0;
  let rejectWorker;const workerError=new Promise((_,reject)=>{rejectWorker=reject;});workerError.catch(()=>{});
  const job=(promise,ms,label)=>guarded(Promise.race([promise,workerError]),signal,ms,label);
  const report=p=>{if(!closed&&!signal?.aborted)progress(p);};
  const checkCancelled=()=>{if(signal?.aborted)throw Error("OCR cancelado.");};
  try{
    async function ensureWorker(){
      if(worker)return worker;
      checkCancelled();report({page:index+1,total:rendered.numPages,status:"Cargando modelos locales",fraction:0});
      const t=await guarded(loadOCR(),signal,45000,"Carga del motor");
      const init=t.createWorker(languages,1,{workerPath:new URL("worker.min.js",base).href,corePath:new URL("core",base).href,langPath:new URL("langs",base).href,gzip:false,cacheMethod:"none",workerBlobURL:false,errorHandler:e=>rejectWorker(Error("Motor OCR: "+(e?.message||String(e)))),logger:m=>report({page:index+1,total:rendered.numPages,status:m.status==="recognizing text"?"Reconociendo texto":"Preparando OCR",fraction:Number(m.progress)||0})});
      // If initialization finishes after a cancellation or timeout, release it.
      init.then(w=>{if(closed)void w.terminate().catch(()=>{});},()=>{});
      worker=await job(init,120000,"Inicialización OCR");
      await job(worker.setParameters({tessedit_pageseg_mode:psm}),30000,"Configuración OCR");
      return worker;
    }
    for(index=0;index<rendered.numPages;index++){
      if(signal?.aborted)throw Error("OCR cancelado.");
      const p=await rendered.getPage(index+1);
      let existing="";
      try{const content=await p.getTextContent({disableNormalization:true});existing=content.items.map(x=>typeof x.str==="string"?x.str+(x.hasEOL?"\n":" "):"").join("").trim();}finally{p.cleanup();}
      checkCancelled();
      // Do not add a duplicate text layer to pages that have native text.
      if(skipText&&/\p{L}|\p{N}/u.test(existing)){skipped++;parts.push("--- Página "+(index+1)+" (texto existente) ---\n"+existing+"\n");continue;}
      const engine=await ensureWorker(),frame=await renderDpi(rendered,index,dpi,false);
      try{
        checkCancelled();if(frame.limited)limited++;
        const realDpi=Math.round(frame.c.width/frame.w*72);
        await job(engine.setParameters({user_defined_dpi:String(realDpi)}),30000,"Resolución OCR");
        const response=await job(engine.recognize(frame.c,{pdfTitle:"OCR Libellus",pdfTextOnly:true},{text:true,pdf:searchable}),180000,"Reconocimiento de página");
        const data=response.data,text=String(data.text||"").trim();
        processed++;confidence+=Number(data.confidence)||0;if(!text)empty++;
        parts.push("--- Página "+(index+1)+" (OCR, confianza "+Math.round(Number(data.confidence)||0)+" %) ---\n"+(text||"[Sin texto reconocido]")+"\n");
        if(searchable&&text){
          if(!data.pdf?.length)throw Error("El motor no devolvió la capa de texto.");
          // Tesseract PDF text-only uses invisible text. Map its full page
          // to the current visual crop and rotation; do not replace original.
          const layer=await PDFLib.PDFDocument.load(data.pdf,{updateMetadata:false});
          if(layer.getPageCount()!==1)throw Error("Capa OCR inesperada.");
          const [embedded]=await document.embedPdf(data.pdf,[0]),target=document.getPage(index),g=geometry(target);
          const origin=rawBoxForVisual(g.box,g.rotation,[0,0,0,0]);
          target.drawPage(embedded,{x:origin.left,y:origin.bottom,xScale:g.width/embedded.width,yScale:g.height/embedded.height,rotate:PDFLib.degrees(g.rotation)});
        }
      }finally{disposeCanvas(frame.c);}
    }
    checkCancelled();return {text:parts.join("\n"),processed,skipped,empty,limited,confidence:processed?confidence/processed:0};
  }finally{closed=true;if(worker)await worker.terminate().catch(()=>{});await rendered.destroy();}
}
