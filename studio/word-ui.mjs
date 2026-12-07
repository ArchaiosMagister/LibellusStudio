// Separate workspace: never mutates the PDF editor or its existing documents.
import {unzipSync,zipSync} from "./vendor/fflate.mjs";
import {inspectWord,prepareWord,actionFor,countWideTables,isA5Points,BOOKLET_OPTIONS} from "./word-core.mjs";
import {generate,geometry,makePlan} from "./pdf.mjs";
const $=id=>document.getElementById(id);
const labels={"a4-portrait":"A4 vertical","a5-portrait":"A5 vertical","a4-landscape":"A4 horizontal","a5-landscape":"A5 horizontal","mixed":"Tamaños u orientaciones mixtos","other":"Otro formato","unknown":"Tamaño no declarado"};
const mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
let info=null,base="",epoch=0,working=false,urls=[];
const engineAvailable=()=>document.documentElement.dataset.wordEngine==="2.7.2"&&globalThis.crossOriginIsolated&&typeof SharedArrayBuffer!=="undefined";
function status(t){$("wordStatus").textContent=t;}
function clearResults(){for(const url of urls)URL.revokeObjectURL(url);urls=[];$("wordResults").replaceChildren();}
function link(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type}));urls.push(url);const a=document.createElement("a");a.href=url;a.download=name;a.textContent=name;const row=document.createElement("div");row.className="download";row.append(a);$("wordResults").append(row);}
function update(){
  const mode=$("wordMode").value,wide=info?countWideTables(info,$("wordMargins").value):0,action=info?actionFor(info.kind,mode,wide):"choose",valid=!!info&&action!=="choose"&&!working;
  $("wordFile").disabled=working;$("wordMode").disabled=!info||working;$("wordMargins").disabled=!info||working||action!=="adapt";$("wordMarginsRow").hidden=action!=="adapt";
  $("wordPrepare").disabled=!valid;$("wordPDF").disabled=!valid;$("wordConvert").disabled=!valid||!engineAvailable();
  $("wordEngineInfo").textContent=engineAvailable()?"Motor local experimental: primera carga grande; comprueba el PDF de lectura.":"Conversión automática no disponible en esta compilación o navegador. Puedes descargar el DOCX preparado, exportarlo a PDF en Word/Pages/LibreOffice e importarlo aquí.";
  $("wordDecision").textContent=!info?"":action==="adapt"?(wide?wide+" tabla(s) anchas: se intentará ajustar las columnas sin reducir el tamaño de letra. Pueden partirse palabras o tablas; revisa el resultado.":"Adaptar a A5 sin reducir tamaños de letra. Revisa saltos de página.") :action==="keep"?"Se conserva el DOCX A5 original, sin modificarlo. La fuente del conversor puede cambiar la paginación.":action==="scale"?"Se conserva el DOCX; el PDF se reduce proporcionalmente a A5.":wide?wide+" tabla(s) pueden desbordar el A5. Elige reducción proporcional para conservar la composición o adaptación para reajustar columnas.":"Elige una adaptación o reducción explícita.";
}
function prepared(){if(!info)throw Error("Selecciona un DOCX.");return prepareWord(info,$("wordMode").value,$("wordMargins").value,zipSync);}
async function finishPdf(bytes,action,token){
  const pdf=window.PDFLib;if(!pdf)throw Error("Motor PDF no disponible.");
  if(bytes.length>100*1024*1024)throw Error("El PDF supera 100 MiB.");
  let reading=bytes,doc=await pdf.PDFDocument.load(bytes);
  if(!doc.getPageCount()||doc.getPageCount()>300)throw Error("El PDF debe contener de 1 a 300 páginas.");
  if(action==="scale"){
    reading=(await generate(pdf,[doc],{...BOOKLET_OPTIONS,mode:"split",paper:"a5"}))[0].bytes;
    doc=await pdf.PDFDocument.load(reading);
  }
  const invalid=doc.getPages().findIndex(p=>{const g=geometry(p),m=p.getMediaBox();return !isA5Points(g.width,g.height)||!isA5Points(g.rotation%180?m.height:m.width,g.rotation%180?m.width:m.height);});
  if(invalid!==-1)throw Error("La página "+(invalid+1)+" del PDF no es A5 vertical. Exporta el DOCX preparado en A5 o selecciona reducción proporcional.");
  const plan=makePlan([doc],BOOKLET_OPTIONS),files=await generate(pdf,[doc],BOOKLET_OPTIONS);
  if(token!==epoch)return;
  link(reading,base+"_lectura_A5.pdf","application/pdf");link(files[0].bytes,base+"_folleto_A4.pdf","application/pdf");
  status(doc.getPageCount()+" páginas de lectura · "+plan.folded.sheets+" hojas A4 · "+plan.folded.padding+" blancos añadidos. Imprime a doble cara por borde corto, tamaño real.");
}
async function run(fn){
  if(working)return;const token=epoch;working=true;clearResults();update();
  try{await fn(token);}catch(e){if(token===epoch)status("No se pudo completar: "+e.message);}
  finally{if(token===epoch){working=false;update();}}
}
export function closeWord(){++epoch;working=false;info=null;base="";clearResults();$("wordFile").value="";$("wordPDF").value="";$("wordMode").value="auto";$("wordMargins").value="adapt";$("wordDetected").textContent="";status("");update();}
export function initWord(){
  $("wordFile").onchange=async e=>{
    const file=e.target.files[0];if(!file)return;++epoch;working=false;info=null;clearResults();$("wordDetected").textContent="";$("wordMode").value="auto";$("wordMargins").value="adapt";$("wordPDF").value="";
    base=(file.name.replace(/\.docx$/i,"").replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").slice(0,100)||"Libellus");
    await run(async token=>{if(file.size>40*1024*1024)throw Error("El DOCX supera 40 MiB.");
      const next=inspectWord(new Uint8Array(await file.arrayBuffer()),unzipSync);
      if(token!==epoch)return;info=next;
      const kinds=[...new Set(next.sections.map(s=>labels[s.kind]))];
      $("wordDetected").textContent="Detectado: "+labels[next.kind]+" · "+next.sections.length+" sección(es)"+(next.kind==="mixed"?" ("+kinds.join(", ")+")":"")+".";
      status("");
    });
  };
  for(const id of ["wordMode","wordMargins"])$(id).onchange=()=>{clearResults();$("wordPDF").value="";status("");update();};
  $("wordPrepare").onclick=()=>void run(async()=>{const p=prepared();link(p.bytes,base+(p.action==="adapt"?"_A5":"_original")+".docx",mime);status("Descarga el DOCX y expórtalo a PDF sin activar el modo folleto. Luego importa el PDF de lectura.");});
  $("wordPDF").onchange=e=>{const file=e.target.files[0];e.target.value="";if(!file)return;void run(async token=>{if(file.size>100*1024*1024)throw Error("El PDF supera 100 MiB.");await finishPdf(new Uint8Array(await file.arrayBuffer()),actionFor(info.kind,$("wordMode").value,countWideTables(info,$("wordMargins").value)),token);});};
  $("wordConvert").onclick=()=>void run(async token=>{
    if(!engineAvailable())throw Error("El motor local no está disponible.");
    const p=prepared(),root=new URL("./vendor/word/",import.meta.url),wasm=new URL("wasm/",root).href;
    status("Cargando motor local de Word…");
    const {WorkerBrowserConverter,createWasmPaths}=await import(new URL("dist/browser.js",root).href);
    if(token!==epoch)return;
    const converter=new WorkerBrowserConverter({...createWasmPaths(wasm),browserWorkerJs:new URL("dist/browser.worker.global.js",root).href,onProgress:i=>{if(token===epoch)status("Motor de Word: "+Math.round(i.percent||0)+" %");}});
    try{await converter.initialize();if(token!==epoch)return;status("Convirtiendo a PDF…");
      const result=await converter.convert(p.bytes,{outputFormat:"pdf"},"documento.docx");
      if(token!==epoch)return;await finishPdf(new Uint8Array(result.data),p.action,token);
    }finally{await converter.destroy();}
  });
  closeWord();
}
