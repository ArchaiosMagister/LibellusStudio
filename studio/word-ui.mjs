// Separate workspace: never mutates the PDF editor or its existing documents.
import {unzipSync,zipSync} from "./vendor/fflate.mjs";
import {inspectWord,prepareWord,actionFor,countWideTables,isA5Points,BOOKLET_OPTIONS,WORD_COMPARISONS,canCompareWord} from "./word-core.mjs";
import {generate,geometry,makePlan} from "./pdf.mjs";
import {sectionSummary,tableSummary,changePageSetup,changeTables,numberingAvailability,addPageNumbers} from "./word-tools.mjs";
import {embeddingFlags} from "./fonts.mjs";
import {hasWordRuntime,clientWordRuntime,isolatedWordRuntime,wordRuntimeStatus,cacheWordRuntime,importWordPackage,convertWordBytes,withWordWorker} from "./word-runtime.mjs";
const $=id=>document.getElementById(id);
const labels={"a4-portrait":"A4 vertical","a5-portrait":"A5 vertical","a4-landscape":"A4 horizontal","a5-landscape":"A5 horizontal","mixed":"Tamaños u orientaciones mixtos","other":"Otro formato","unknown":"Tamaño no declarado"};
const mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
let info=null,base="",epoch=0,working=false,urls=[],fonts=[],runtimeReady=null,runtimeChecking=false,runtimeCheckSerial=0,task=null,pendingReview=null,activate=null,fallbackFaces=null;
let compareEntries=[],archiveURL=null,stagePrefix="";
const palatino=name=>/^palatino(?: linotype)?$/i.test(name);
function fontKey(family,style){return String(family).toLowerCase().trim()+"|"+(style.bold?"b":"")+(style.italic?"i":"");}
function faceStyle(name){return {bold:/bold|negrita/i.test(name),italic:/italic|oblique|cursiva/i.test(name)};}
async function tableMeasure(){
  if(!fallbackFaces){
    fallbackFaces=await Promise.all(["regular","bold","italic","bolditalic"].map(async s=>{
      const r=await fetch(new URL("./vendor/fonts/texgyrepagella-"+s+".otf",import.meta.url));
      if(!r.ok)throw Error("No se pudo cargar la fuente de medición.");
      const face=window.fontkit.create(new Uint8Array(await r.arrayBuffer()));return [s,face];
    })).then(x=>Object.fromEntries(x)).catch(()=>null);
  }
  const exact=new Map(fonts.map(f=>[fontKey(f.family,faceStyle(f.style)),window.fontkit.create(f.data)]));
  const cache=new Map();
  return (char,p)=>{
    const key=fontKey(p.family,p)+"|"+char;let ratio=cache.get(key);
    if(ratio===undefined){
      const precise=exact.get(fontKey(p.family,p)),f=precise||fallbackFaces?.[(p.bold?"bold":"")+(p.italic?"italic":"")||"regular"];
      if(!f||!f.hasGlyphForCodePoint(char.codePointAt(0)))return NaN;
      ratio=f.glyphForCodePoint(char.codePointAt(0)).advanceWidth/f.unitsPerEm*(precise?1:1.04);cache.set(key,ratio);
    }
    return ratio*p.size*10;
  };
}
const engineAvailable=isolatedWordRuntime;
export const isWordBusy=()=>working;
export const hasWordDocument=()=>!!info;
function assertCurrent(token){if(token!==epoch||task?.signal.aborted)throw Error("Operación cancelada.");}
function fontSummary(){
  const declared=info?.fonts||[],usesPalatino=declared.some(palatino),faces=fonts.filter(f=>palatino(f.family));
  const msg=[declared.length?"Fuentes declaradas: "+declared.slice(0,6).join(", ")+(declared.length>6?"…":"")+".":"",fonts.length?fonts.length+" archivo(s) de fuente cargados.":"Sin fuentes locales añadidas."];
  if(usesPalatino&&faces.length<4)msg.push("Para reproducir Palatino Linotype, carga las cuatro variantes (normal, cursiva, negrita y negrita cursiva); si faltan, el motor puede sustituirlas.");
  $("wordFontInfo").textContent=msg.filter(Boolean).join(" ");
}
async function loadFonts(files){
  if(files.length>8||files.reduce((n,f)=>n+f.size,0)>24*1024*1024)throw Error("Máximo 8 fuentes individuales o 24 MiB.");
  const result=[],keys=new Set();
  for(const [i,f] of files.entries()){
    if(!/\.(ttf|otf)$/i.test(f.name))throw Error("Selecciona fuentes individuales TTF u OTF.");
    const data=new Uint8Array(await f.arrayBuffer()),flags=embeddingFlags(data);
    if(flags&0x0002||flags&0x0100||flags&0x0200)throw Error("La licencia de incrustación de "+f.name+" no permite este proceso.");
    const parsed=window.fontkit.create(data),family=String(parsed.familyName||""),style=String(parsed.subfamilyName||"");
    if(!family||!style||typeof parsed.hasGlyphForCodePoint!=="function")throw Error("Fuente no reconocida: "+f.name);
    const key=(family+" "+style).toLowerCase();if(keys.has(key))throw Error("Variante de fuente duplicada: "+family+" "+style);keys.add(key);
    result.push({filename:"font-"+i+(f.name.toLowerCase().endsWith(".otf")?".otf":".ttf"),data,family,style});
  }
  return result;
}
function status(t){$("wordStatus").textContent=t?stagePrefix+t:"";}
function clearResults(){pendingReview=null;stagePrefix="";compareEntries=[];archiveURL=null;$("wordComparisons").replaceChildren();$("wordCompareArchive").replaceChildren();$("wordCompareReview").hidden=true;for(const url of urls)URL.revokeObjectURL(url);urls=[];$("wordResults").replaceChildren();$("wordPreviewLink").hidden=true;$("wordPreviewLink").removeAttribute("href");$("wordReview").hidden=true;$("wordAudit").textContent="";}
function link(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type}));urls.push(url);const a=document.createElement("a");a.href=url;a.download=name;a.textContent=name;const row=document.createElement("div");row.className="download";row.append(a);$("wordResults").append(row);return url;}
function applyRuntimeStatus(state){
  runtimeReady=state?.known===true?state.ready===true:null;
}
export async function refreshWordRuntime(){
  if(working)return;
  const serial=++runtimeCheckSerial;
  runtimeReady=null;runtimeChecking=conversionTool()&&engineAvailable();update();
  if(!runtimeChecking)return;
  const state=await wordRuntimeStatus();
  if(serial!==runtimeCheckSerial)return;
  applyRuntimeStatus(state);runtimeChecking=false;update();
}
const WORD_TOOLS=Object.freeze({word:"Word a folleto",wordpdf:"Word a PDF",wordpage:"Configurar p\u00e1gina",wordtables:"Ajustar tablas",wordnumber:"Numerar DOCX"});
let activeWordTool="word",sectionData=[],tableData=[];
const marginKeys=["top","bottom","left","right","header","footer","gutter"],marginId=k=>"wordMargin"+k[0].toUpperCase()+k.slice(1);
const conversionTool=()=>activeWordTool==="word"||activeWordTool==="wordpdf";
export const getWordTool=()=>activeWordTool;
export function setWordTool(tool){
  if(working)return;activeWordTool=Object.hasOwn(WORD_TOOLS,tool)?tool:"word";
  $("wordWorkspace").dataset.wordTool=activeWordTool;$("wordTitle").textContent=WORD_TOOLS[activeWordTool];clearResults();status("");update();
}
const choice=name=>document.querySelector('[data-word-choice="'+name+'"] button[aria-pressed="true"]')?.dataset.value;
function setChoice(name,value){for(const b of document.querySelectorAll('[data-word-choice="'+name+'"] button'))b.setAttribute("aria-pressed",String(b.dataset.value===value));}
const displayMM=n=>n===null||!Number.isFinite(n)?"":String(Math.round(n*25.4/1440*10)/10);
function replaceChoices(id,items,label){const e=$(id);e.replaceChildren(new Option("Todas","all"),...items.map((item,i)=>new Option(label(item,i),String(i+1))));}
function resetNativeTools(){
  sectionData=info?sectionSummary(info):[];tableData=info?tableSummary(info):[];
  replaceChoices("wordSectionScope",sectionData,(s,i)=>"Secci\u00f3n "+(i+1)+" \u00b7 "+(labels[s.kind]||s.kind));
  replaceChoices("wordTableScope",tableData,(t,i)=>"Tabla "+(i+1)+" \u00b7 "+t.rows+" filas"+(t.caption?" \u00b7 "+t.caption.slice(0,40):""));
  setChoice("format","keep");setChoice("orientation","keep");setChoice("align","center");
  for(const k of marginKeys)$(marginId(k)).value="";
  $("wordFitTable").checked=true;$("wordNoSplit").checked=$("wordRepeatHeader").checked=$("wordSkipFirst").checked=false;
  $("wordNumberFont").value="Palatino Linotype";$("wordNumberSize").value="9";$("wordNumberOffset").value="12.5";$("wordNumberStart").value="1";
}
function renderWordStructure(){
  const root=$("wordStructure");root.replaceChildren();if(!info||conversionTool())return;
  const row=(heading,detail)=>{const div=document.createElement("div"),strong=document.createElement("strong"),span=document.createElement("span");div.className="word-structure-row";strong.textContent=heading;span.textContent=detail;div.append(strong,span);root.appendChild(div);};
  if(activeWordTool==="wordtables"){
    const scope=$("wordTableScope").value,list=scope==="all"?tableData:tableData.filter(t=>String(t.index)===scope);
    if(!list.length)row("Sin tablas","");else for(const t of list.slice(0,50))row("Tabla "+t.index,t.rows+" filas \u00b7 "+t.columns+" columnas"+(t.caption?" \u00b7 "+t.caption:""));
    if(list.length>50)row("+ "+(list.length-50)+" tablas", "");return;
  }
  const scope=activeWordTool==="wordpage"?$("wordSectionScope").value:"all",list=scope==="all"?sectionData:sectionData.filter(s=>String(s.index)===scope);
  for(const s of list.slice(0,50))row("Secci\u00f3n "+s.index,(labels[s.kind]||s.kind)+(s.width&&s.height?" \u00b7 "+displayMM(s.width)+" \u00d7 "+displayMM(s.height)+" mm":"")+" \u00b7 Margen inferior: "+(displayMM(s.margins.bottom)||"impl\u00edcito")+(s.margins.bottom===null?"":" mm"));
  if(list.length>50)row("+ "+(list.length-50)+" secciones", "");
  if(activeWordTool==="wordpage")for(const k of marginKeys){const values=new Set(list.map(s=>s.margins[k]));$(marginId(k)).placeholder=values.size===1?displayMM([...values][0])||"Impl\u00edcito":"Variable";}
}
function updateNativeTools(){
  const native=!conversionTool(),booklet=activeWordTool==="word",page=activeWordTool==="wordpage",table=activeWordTool==="wordtables",number=activeWordTool==="wordnumber";
  $("wordOutputTitle").textContent=native?"Documento y resultado":"Resultado";
  $("wordClear").hidden=!info;$("wordClear").disabled=working;
  $("wordBookletOptions").hidden=!booklet;$("wordDecision").hidden=!booklet;$("wordBookletManual").hidden=!booklet;$("wordBookletOutputHint").hidden=!booklet;
  $("wordManual").hidden=native;$("wordFontPanel").hidden=page||number;$("wordEngineInfo").hidden=native;$("wordBetaLink").hidden=native||hasWordRuntime();$("wordActivate").hidden=native||!hasWordRuntime()||engineAvailable();
  for(const [id,shown] of [["wordPageTools",page],["wordTableTools",table],["wordNumberTools",number]]){
    const panel=$(id);panel.hidden=!shown||!info;for(const e of panel.querySelectorAll("input,select,button"))e.disabled=working||!info;
  }
  const block=number&&info?numberingAvailability(info,$("wordSkipFirst").checked):"";$("wordNumberBlock").hidden=!block;$("wordNumberBlock").textContent=block;
  $("wordEditRun").hidden=!native||!info;$("wordEditRun").disabled=working||!info||(table&&(!tableData.length||![$("wordFitTable"),$("wordNoSplit"),$("wordRepeatHeader")].some(e=>e.checked)))||!!block;
  $("wordConvert").hidden=native||!hasWordRuntime();$("wordCompare").hidden=!booklet||!hasWordRuntime();$("wordCompareHint").hidden=!booklet||$("wordCompareHint").hidden;
  if(activeWordTool==="wordpdf"){
    $("wordConvert").disabled=!info||working||!engineAvailable()||runtimeChecking||!!info?.unsafe.length;
    $("wordConvert").textContent=runtimeChecking?"Comprobando motor\u2026":runtimeReady===false?"Instalar motor y convertir":"Convertir a PDF";
    $("wordBetaLink").querySelector("a").href="./word-beta/?word=1&wordtool=wordpdf";$("wordBetaLink").querySelector("strong").textContent="Abrir conversi\u00f3n directa de DOCX a PDF";
  }else{$("wordBetaLink").querySelector("a").href="./word-beta/?word=1";$("wordBetaLink").querySelector("strong").textContent="Abrir conversi\u00f3n directa de DOCX a folleto";}
  if(native)$("wordFile").disabled=working;
  renderWordStructure();
}
function nativeOptions(){
  if(activeWordTool==="wordpage")return {scope:$("wordSectionScope").value,format:choice("format"),orientation:choice("orientation"),margins:Object.fromEntries(marginKeys.map(k=>[k,$(marginId(k)).value]))};
  if(activeWordTool==="wordtables")return {scope:$("wordTableScope").value,fit:$("wordFitTable").checked,noSplit:$("wordNoSplit").checked,repeat:$("wordRepeatHeader").checked};
  return {font:$("wordNumberFont").value,size:$("wordNumberSize").value,offset:$("wordNumberOffset").value,start:$("wordNumberStart").value,align:choice("align"),skipFirst:$("wordSkipFirst").checked};
}
async function saveNative(token){
  const options=nativeOptions(),tool=activeWordTool,snapshot=info;
  const panel=$(tool==="wordpage"?"wordPageTools":tool==="wordtables"?"wordTableTools":"wordNumberTools");
  for(const e of panel.querySelectorAll('input[type="number"]'))if(e.value!==""&&!e.validity.valid)throw Error("Revisa los valores num\u00e9ricos.");
  const result=tool==="wordpage"?changePageSetup(snapshot,options,zipSync):tool==="wordtables"?changeTables(snapshot,options,zipSync,options.fit?await tableMeasure():undefined):addPageNumbers(snapshot,options,zipSync);assertCurrent(token);
  if(result.changed)link(result.bytes,base+(tool==="wordpage"?"_maquetado":tool==="wordtables"?"_tablas":"_numerado")+".docx",mime);
  $("wordAudit").textContent=result.warnings.join("\n");status(result.changed?result.changed+(tool==="wordtables"?" tabla(s) ajustada(s).":" secci\u00f3n(es) modificada(s)."):"No se han aplicado cambios.");
}
async function originalPDF(token,signal){
  await ensureWordEngine(token,signal);const bytes=await convertPrepared({bytes:info.bytes},token,signal);assertCurrent(token);
  if(bytes.length>100*1024*1024)throw Error("El PDF supera 100 MiB.");
  const doc=await window.PDFLib.PDFDocument.load(bytes);if(!doc.getPageCount()||doc.getPageCount()>300)throw Error("El PDF debe contener de 1 a 300 p\u00e1ginas.");
  const warnings=await readingWarnings({reading:bytes,doc},"keep","keep",token);assertCurrent(token);
  const url=link(bytes,base+".pdf","application/pdf");$("wordPreviewLink").href=url;$("wordPreviewLink").hidden=false;$("wordAudit").textContent=warnings.join(" ");status(doc.getPageCount()+" p\u00e1ginas \u00b7 PDF en formato original.");
}
function update(){
  $("wordWorkspace").dataset.hasDocument=String(!!info);
  $("wordFileLabel").textContent=info?($("wordFile").files[0]?.name||base+".docx"):"Seleccionar DOCX";
  const mode=$("wordMode").value,wide=info&&activeWordTool==="word"?countWideTables(info,$("wordMargins").value):0,action=info&&activeWordTool==="word"?actionFor(info.kind,mode,wide):"choose",valid=!!info&&action!=="choose"&&!working;
  $("wordFile").disabled=working||(conversionTool()&&clientWordRuntime()&&!engineAvailable()&&!$("wordManual").open);$("wordMode").disabled=!info||working;$("wordMargins").disabled=!info||working||action!=="adapt";$("wordMarginsRow").hidden=action!=="adapt";
  $("wordPrepare").disabled=!valid;$("wordPDF").disabled=!valid;$("wordConvert").disabled=!valid||!engineAvailable()||runtimeChecking||!!info?.unsafe?.length;
  $("wordConvert").hidden=!hasWordRuntime();
  $("wordCompare").hidden=!hasWordRuntime();
  $("wordCompare").disabled=!info||working||!engineAvailable()||runtimeChecking||!canCompareWord(info.kind)||!!info.unsafe.length;
  $("wordCompareHint").hidden=!hasWordRuntime()||!info||canCompareWord(info.kind);
  $("wordCompareHint").textContent=info&&canCompareWord(info.kind)?"Compara las tres maquetaciones A5 y descarga sus folletos juntos.":info?.kind==="a5-portrait"?"El DOCX ya es A5: se conserva intacto, sin copias equivalentes.":"La comparación está disponible para documentos A4 verticales.";
  $("wordCompareReview").hidden=!compareEntries.some(x=>x.reading&&!x.booklet&&x.warnings?.length);
  $("wordCompareReview").disabled=working;
  $("wordWorkspace").dataset.wordRuntimeStatus=!engineAvailable()?"inactive":runtimeChecking?"checking":runtimeReady===true?"ready":runtimeReady===false?"missing":"unknown";
  $("wordConvert").textContent=clientWordRuntime()?(runtimeChecking?"Comprobando motor…":runtimeReady===true?"Convertir y generar folleto":runtimeReady===false?"Instalar motor y convertir":"Comprobar motor y convertir"):"Convertir y generar folleto";
  $("wordActivate").hidden=!hasWordRuntime()||engineAvailable();
  $("wordActivate").disabled=working||!!info||!navigator.serviceWorker?.controller;
  $("wordPackagePanel").hidden=!clientWordRuntime()||!engineAvailable()||runtimeChecking||runtimeReady===true;
  $("wordPackage").disabled=working||runtimeChecking;
  $("wordBetaLink").hidden=hasWordRuntime();
  $("wordFonts").disabled=working;
  $("wordCancel").hidden=!working;
  $("wordReview").hidden=!pendingReview;$("wordReview").disabled=working;
  fontSummary();
  $("wordEngineInfo").textContent=engineAvailable()?(runtimeChecking?"Comprobando motor Word…":runtimeReady===true?"Motor Word instalado.":runtimeReady===null?"No se ha podido comprobar el motor local. Se volverá a comprobar antes de convertir.":clientWordRuntime()?"Primera conversión: descarga grande del motor original. Después, sin conexión. No se envían documentos ni fuentes.":"Motor local experimental: primera conversión descarga unos 236 MiB; después puede trabajar sin conexión.") :hasWordRuntime()?"Activa el motor local antes de seleccionar el DOCX. La PWA se recargará una vez.":"La conversión automática no está disponible en esta compilación. Actualiza Libellus Studio o usa el modo manual.";
  if(info?.unsafe?.length)$("wordEngineInfo").textContent+=" Conversión local bloqueada por "+info.unsafe.join(", ")+". Usa una copia sin vínculos externos u objetos incrustados.";
  $("wordDecision").textContent=!info?"":action==="adapt"?(wide?wide+" tabla(s) anchas: se intentará ajustar las columnas sin reducir el tamaño de letra. Pueden partirse palabras o tablas; revisa el resultado.":"Adaptación a A5 sin reducir la letra. Revisa la paginación.") :action==="keep"?"Se conserva el DOCX A5 original, sin modificarlo. La fuente del conversor puede cambiar la paginación.":action==="scale"?"Reducción proporcional del PDF a A5; DOCX intacto.":wide?wide+" tabla(s) pueden desbordar el A5. Elige reducción proporcional para conservar la composición o adaptación para reajustar columnas.":"Elige una adaptación o reducción explícita.";
  updateNativeTools();document.dispatchEvent(new Event("studio:options-changed"));
}
async function prepared(mode=$("wordMode").value,margins=$("wordMargins").value){
  if(!info)throw Error("Selecciona un DOCX.");
  const snapshot=info,wide=countWideTables(snapshot,margins),action=actionFor(snapshot.kind,mode,wide);
  const measure=action==="adapt"&&wide?await tableMeasure():undefined;
  return prepareWord(snapshot,mode,margins,zipSync,globalThis.XMLSerializer,measure);
}
async function buildReading(bytes,action,token){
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
  const plan=makePlan([doc],BOOKLET_OPTIONS);assertCurrent(token);
  return {reading,doc,plan};
}
async function readingWarnings(result,action,margins,token){
    const {reading,doc}=result,pdf=window.PDFLib;
    status("Verificando texto y dimensiones del PDF…");
    const {auditWordPDF}=await import("./word-audit.mjs"),report=await auditWordPDF(reading,info.content,()=>assertCurrent(token));assertCurrent(token);
    const warnings=[...report.warnings];
    if(action==="adapt"&&countWideTables(info,margins))warnings.push("Se ajustaron tablas: comprueba que las formas no se partan entre líneas.");
    if(action==="adapt"&&info.hasTOC)warnings.push("Comprueba que el índice refleja la nueva paginación.");
    if(info.fonts.some(palatino)){
      const names=new Set();
      for(const [,o] of doc.context.enumerateIndirectObjects())if(o instanceof pdf.PDFDict){
        const name=o.get(pdf.PDFName.of("BaseFont"));if(name instanceof pdf.PDFName)names.add(name.decodeText().replace(/^[A-Z]{6}\+/,""));
      }
      if(![...names].some(n=>/palatino/i.test(n)))warnings.push("El PDF no contiene una fuente Palatino identificable; posible sustitución.");
      if(fonts.filter(f=>palatino(f.family)).length<4)warnings.push("No se han cargado las cuatro variantes de Palatino; comprueba cursivas y negritas.");
    }
    return warnings;
}
async function finishPdf(bytes,action,token,automatic=false){
  const result=await buildReading(bytes,action,token),{reading,doc,plan}=result;
  const readingUrl=link(reading,base+"_lectura_A5.pdf","application/pdf");
  $("wordPreviewLink").href=readingUrl;$("wordPreviewLink").hidden=false;
  if(automatic){
    const warnings=await readingWarnings(result,action,$("wordMargins").value,token);
    if(warnings.length){
      $("wordAudit").textContent=warnings.join(" ");
      pendingReview={doc,plan,token};status("Revisa el PDF de lectura. Confirma la imposición solo si la maquetación es correcta.");return;
    }
  }
  await impose(doc,plan,token);
}
async function impose(doc,plan,token){
  const files=await generate(window.PDFLib,[doc],BOOKLET_OPTIONS);assertCurrent(token);
  link(files[0].bytes,base+"_folleto_A4.pdf","application/pdf");
  status(doc.getPageCount()+" páginas de lectura · "+plan.folded.sheets+" hojas A4 · "+plan.folded.padding+" blancos añadidos. Imprime a doble cara por borde corto, tamaño real.");
}
async function ensureWordEngine(token,signal){
  if(!engineAvailable())throw Error("El motor local no está disponible.");
  if(!info||info.unsafe.length)throw Error("Selecciona un DOCX sin vínculos externos ni objetos no admitidos.");
    status("Comprobando los recursos locales de Word…");
    if(clientWordRuntime()){
      let saved=await wordRuntimeStatus(signal);assertCurrent(token);applyRuntimeStatus(saved);
      if(saved.known!==true)throw Error("No se pudo comprobar el almacenamiento del motor. Vuelve a intentarlo; no se ha iniciado ninguna descarga.");
      if(!saved.ready){
        status("Descargando el motor original de Word… Mantén Libellus abierto.");
        saved=await importWordPackage(null,signal,i=>{if(token===epoch)status("Instalando motor local: recurso "+i.step+" de "+i.total+"…");});
      }
      assertCurrent(token);runtimeReady=saved.ready;
    }else{
      const saved=await cacheWordRuntime(signal,i=>{if(token===epoch)status("Guardando motor Word: recurso "+i.step+" de "+i.total+"…");});assertCurrent(token);runtimeReady=saved.ready;
    }

}
function wordWorkerOptions(token,signal){
  return {
    fonts:fonts.map(({filename,data})=>({filename,data})),signal,
    onProgress:i=>{
      if(token!==epoch||!Number.isFinite(i.percent))return;
      status((i.operation==="init"?"Iniciando motor Word: ":"Convirtiendo Word: ")+Math.round(i.percent)+" %");
    },
    onState:({stage,attempt,drained,phase})=>{
      if(token!==epoch)return;
      if(stage==="init")status("Iniciando motor local de Word"+(attempt===2?" (segundo intento)":"")+"…");
      else if(stage==="convert")status("Convirtiendo a PDF…");
      else if(stage==="retry"){
        const exporting=phase==="convert";
        console.info("Libellus Word: "+(exporting?"reintento de exportación tras tiempo agotado":"reintento de inicialización"));
        status(exporting?"Reiniciando el motor tras un bloqueo de exportación…":"Reiniciando el motor tras un bloqueo de arranque…");
      }
      else if(stage==="dispose")status("Finalizando operaciones y liberando memoria…");
      else if(stage==="disposed")console.info("Libellus Word: cierre "+(drained?"cola confirmada":"sin confirmación"));
    }
  };
}
async function convertPrepared(p,token,signal){
  const pdf=await convertWordBytes(p.bytes,wordWorkerOptions(token,signal));
  assertCurrent(token);return pdf;
}
// Use one initialized converter per bounded group of raw PDF blobs.
// Release it before parsing/auditing/imposing. Never keep multiple live PDF
// document trees or start three native engines for a small comparison.
function compareLink(entry,key,bytes,filename){
  const blob=bytes instanceof Blob?bytes:new Blob([bytes],{type:"application/pdf"});
  const url=URL.createObjectURL(blob);urls.push(url);
  const a=document.createElement("a");a.href=url;a.download=filename;a.textContent=key==="reading"?"PDF A5 · lectura":"PDF A4 · folleto";
  const row=document.createElement("div");row.className="download";row.append(a);entry.links.append(row);
  entry[key]={blob,filename};
}
function compareRow(preset){
  const row=document.createElement("div");row.className="panel";row.dataset.wordVariant=preset.id;
  const h=document.createElement("h4");h.textContent=preset.label;
  const note=document.createElement("p");note.className="muted";note.textContent="Preparando…";
  const links=document.createElement("div");row.append(h,note,links);$("wordComparisons").append(row);
  const entry={preset,row,note,links,warnings:[],reading:null,booklet:null,error:null};
  compareEntries.push(entry);return entry;
}
function clearCompareArchive(){
  if(archiveURL){URL.revokeObjectURL(archiveURL);urls=urls.filter(x=>x!==archiveURL);archiveURL=null;}
  $("wordCompareArchive").replaceChildren();
}
async function compareArchive(token){
  clearCompareArchive();
  const reading=compareEntries.filter(e=>e.reading),booklets=compareEntries.filter(e=>e.booklet);
  // Only call it "three" if every layout actually succeeded. If some
  // require review, bundle reading PDFs instead of mixing page formats.
  const key=booklets.length===reading.length&&booklets.length>=2?"booklet":"reading",entries=key==="booklet"?booklets:reading;
  if(entries.length<2)return;
  const target=$("wordCompareArchive"),limit=64*1024*1024;
  if(entries.reduce((n,e)=>n+e[key].blob.size,0)>limit){
    target.textContent="Las versiones superan 64 MiB en conjunto. Descárgalas individualmente para ahorrar memoria.";
    return;
  }
  status("Preparando descarga conjunta…");
  const files=Object.create(null);
  for(const entry of entries){assertCurrent(token);files[entry[key].filename]=new Uint8Array(await entry[key].blob.arrayBuffer());}
  assertCurrent(token);
  const zip=zipSync(files,{level:0});assertCurrent(token);
  archiveURL=URL.createObjectURL(new Blob([zip],{type:"application/zip"}));urls.push(archiveURL);
  const a=document.createElement("a");a.href=archiveURL;a.download=base+"_comparativa_"+(key==="booklet"?"folletos_A4":"lectura_A5")+".zip";
  a.textContent="Descargar "+entries.length+(key==="booklet"?" folletos A4":" PDF de lectura A5")+" juntos (.zip)";
  target.append(a);
}
async function imposeComparison(entry,doc,plan,token){
  const files=await generate(window.PDFLib,[doc],BOOKLET_OPTIONS);assertCurrent(token);
  compareLink(entry,"booklet",files[0].bytes,base+"_"+entry.preset.id+"_folleto_A4.pdf");
  entry.note.textContent=entry.pages+" páginas A5 · "+plan.folded.sheets+" hojas A4"+(entry.warnings.length?" · revisado por el usuario":"");
}
function comparisonStatus(){
  const n=compareEntries.filter(x=>x.reading).length,printed=compareEntries.filter(x=>x.booklet).length,pending=compareEntries.filter(x=>x.reading&&!x.booklet&&x.warnings.length).length,failed=compareEntries.filter(x=>x.error).length;
  status(n+" de 3 versiones de lectura · "+printed+" folletos A4"+(pending?" · "+pending+" por revisar":"")+(failed?" · "+failed+" no disponibles":"")+". Compara las versiones antes de imprimir.");
}
async function runComparison(token,signal){
  if(!info||!canCompareWord(info.kind))throw Error("La comparación requiere un DOCX A4 vertical.");
  await ensureWordEngine(token,signal);assertCurrent(token);
  const entries=WORD_COMPARISONS.map(compareRow),budget=64*1024*1024;
  let next=0;
  function select(entry){
    stagePrefix=(entries.indexOf(entry)+1)+"/3 · "+entry.preset.label+" — ";
  }
  function failed(entry,e){
    entry.error=String(e.message||e);entry.note.textContent="No se pudo completar esta versión: "+entry.error;
  }
  while(next<entries.length){
    const group=[];let size=0;
    try{
      select(entries[next]);
      await withWordWorker(async session=>{
        while(next<entries.length&&size<budget&&session.isReady()){
          assertCurrent(token);
          const entry=entries[next++],preset=entry.preset;select(entry);
          try{
            status("Preparando DOCX…");
            const p=await prepared(preset.mode,preset.margins);assertCurrent(token);
            const bytes=await session.convert(p.bytes);assertCurrent(token);
            if(bytes.byteLength>100*1024*1024)throw Error("El PDF supera 100 MiB.");
            const raw=new Blob([bytes],{type:"application/pdf"});
            group.push({entry,action:p.action,raw});size+=raw.size;
            entry.note.textContent="PDF convertido; pendiente de verificar e imponer.";
          }catch(e){assertCurrent(token);failed(entry,e);}
        }
      },wordWorkerOptions(token,signal));
    }catch(e){
      assertCurrent(token);
      // The bounded initialization retries have failed. Do not retry the
      // same native failure separately for every remaining variant.
      while(next<entries.length)failed(entries[next++],e);
    }
    // The session can recover one timed-out export without repeating any
    // completed layout. A definitive failure ends the current group.
    for(const item of group){
      assertCurrent(token);
      const {entry,action}=item,preset=entry.preset;select(entry);
      try{
        status("Preparando PDF de lectura…");
        const raw=new Uint8Array(await item.raw.arrayBuffer());item.raw=null;
        const result=await buildReading(raw,action,token);
        entry.pages=result.doc.getPageCount();
        compareLink(entry,"reading",result.reading,base+"_"+preset.id+"_lectura_A5.pdf");
        entry.warnings=await readingWarnings(result,action,preset.margins,token);
        if(entry.warnings.length)entry.note.textContent=entry.pages+" páginas A5 · requiere revisión. "+entry.warnings.join(" ");
        else await imposeComparison(entry,result.doc,result.plan,token);
      }catch(e){assertCurrent(token);failed(entry,e);}
    }
  }
  stagePrefix="";
  try{await compareArchive(token);}catch(e){assertCurrent(token);$("wordCompareArchive").textContent="No se pudo preparar el ZIP. Los PDF individuales siguen disponibles.";}
  comparisonStatus();
}
async function reviewComparisons(token){
  for(const entry of compareEntries.filter(e=>e.reading&&!e.booklet&&e.warnings?.length)){
    assertCurrent(token);
    try{
      status("Imponiendo "+entry.preset.label+"…");
      const doc=await window.PDFLib.PDFDocument.load(await entry.reading.blob.arrayBuffer()),plan=makePlan([doc],BOOKLET_OPTIONS);
      await imposeComparison(entry,doc,plan,token);
    }catch(e){assertCurrent(token);entry.error=String(e.message||e);entry.note.textContent="No se pudo generar el folleto: "+entry.error;}
  }
  try{await compareArchive(token);}catch(e){assertCurrent(token);$("wordCompareArchive").textContent="No se pudo preparar el ZIP. Los PDF individuales siguen disponibles.";}
  comparisonStatus();
}
async function run(fn,keepResults=false){
  if(working)return;const token=epoch;working=true;task=new AbortController();if(!keepResults)clearResults();update();
  try{await fn(token,task.signal);}catch(e){if(token===epoch)status("No se pudo completar: "+e.message);}
  finally{if(token===epoch){task=null;working=false;update();}}
}
export function closeWord(){++runtimeCheckSerial;runtimeChecking=false;runtimeReady=null;++epoch;task?.abort();task=null;working=false;info=null;base="";fonts=[];$("wordFonts").value="";$("wordPackage").value="";clearResults();$("wordFile").value="";$("wordPDF").value="";$("wordMode").value="auto";$("wordMargins").value="adapt";$("wordDetected").textContent="";resetNativeTools();status("");update();}
export function initWord(opts={}){
  activate=opts.activate;
  $("wordClear").onclick=()=>{if(!working)closeWord();};
  $("wordEditRun").onclick=()=>void run(saveNative);
  const changeNative=()=>{clearResults();status("");update();};
  for(const b of document.querySelectorAll("[data-word-choice] button"))b.onclick=()=>{setChoice(b.parentElement.dataset.wordChoice,b.dataset.value);changeNative();};
  for(const id of ["wordPageTools","wordTableTools","wordNumberTools"])for(const e of $(id).querySelectorAll("input,select"))e.addEventListener("change",()=>{if(e.id==="wordSectionScope")for(const k of marginKeys)$(marginId(k)).value="";changeNative();});
  $("wordManual").open=!hasWordRuntime();
  $("wordManual").ontoggle=()=>update();
  $("wordActivate").onclick=()=>{try{activate?.();}catch(e){status(e.message);}};
  if(clientWordRuntime()){
    $("wordPackageDownload").href="https://registry.npmjs.org/@matbee/libreoffice-converter/-/libreoffice-converter-2.7.2.tgz";
    $("wordPackage").onchange=e=>{
      const file=e.target.files[0];e.target.value="";if(!file)return;
      void run(async(token,signal)=>{
        status("Verificando paquete original del motor…");
        const saved=await importWordPackage(file,signal,i=>{if(token===epoch)status("Instalando motor local: recurso "+i.step+" de "+i.total+"…");});assertCurrent(token);runtimeReady=saved.ready;status("Motor instalado. Ya puedes seleccionar el DOCX.");
      });
    };
  }
  navigator.serviceWorker?.addEventListener("controllerchange",()=>{if(!$("wordWorkspace").hidden&&!working)void refreshWordRuntime();});
  $("wordCancel").onclick=()=>{++epoch;task?.abort();task=null;working=false;clearResults();status("Operación cancelada.");void refreshWordRuntime();};
  $("wordFonts").onchange=e=>{const files=Array.from(e.target.files);void run(async token=>{try{const next=await loadFonts(files);assertCurrent(token);fonts=next;status("");}catch(e){if(token===epoch){fonts=[];$("wordFonts").value="";}throw e;}});};
  $("wordReview").onclick=()=>{if(!pendingReview||working)return;const {doc,plan}=pendingReview;pendingReview=null;void run(token=>impose(doc,plan,token),true);};
  $("wordFile").onchange=async e=>{
    const file=e.target.files[0];if(!file)return;++epoch;working=false;info=null;resetNativeTools();clearResults();$("wordDetected").textContent="";$("wordMode").value="auto";$("wordMargins").value="adapt";$("wordPDF").value="";
    base=(file.name.replace(/\.docx$/i,"").replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").slice(0,100)||"Libellus");
    await run(async token=>{if(file.size>40*1024*1024)throw Error("El DOCX supera 40 MiB.");
      const next=inspectWord(new Uint8Array(await file.arrayBuffer()),unzipSync);
      if(token!==epoch)return;info=next;resetNativeTools();
      const kinds=[...new Set(next.sections.map(s=>labels[s.kind]))];
      $("wordDetected").textContent="Detectado: "+labels[next.kind]+" · "+next.sections.length+" sección(es)"+(next.kind==="mixed"?" ("+kinds.join(", ")+")":"")+".";
      status("");
    });
  };
  for(const id of ["wordMode","wordMargins"])$(id).onchange=()=>{clearResults();$("wordPDF").value="";status("");update();};
  $("wordPrepare").onclick=()=>void run(async token=>{const p=await prepared();assertCurrent(token);link(p.bytes,base+(p.action==="adapt"?"_A5":"_original")+".docx",mime);status("Descarga el DOCX y expórtalo a PDF sin activar el modo folleto. Luego importa el PDF de lectura.");});
  $("wordPDF").onchange=e=>{const file=e.target.files[0];e.target.value="";if(!file)return;void run(async token=>{if(file.size>100*1024*1024)throw Error("El PDF supera 100 MiB.");await finishPdf(new Uint8Array(await file.arrayBuffer()),actionFor(info.kind,$("wordMode").value,countWideTables(info,$("wordMargins").value)),token);});};
  $("wordCompare").onclick=()=>void run(runComparison);
  $("wordCompareReview").onclick=()=>void run(reviewComparisons,true);
  $("wordConvert").onclick=()=>void run(async(token,signal)=>{
    if(!engineAvailable())throw Error("El motor local no está disponible.");
    if(info.unsafe.length)throw Error("El documento incluye vínculos u objetos no admitidos.");
    if(activeWordTool==="wordpdf"){await originalPDF(token,signal);return;}
    // Prepare before downloading, so ambiguous/oversized tables are
    // resolved without starting a large installation unnecessarily.
    const p=await prepared();assertCurrent(token);
    await ensureWordEngine(token,signal);
    const pdf=await convertPrepared(p,token,signal);
    // Release the heavy LibreOffice worker before loading PDF.js/pdf-lib.
    await finishPdf(pdf,p.action,token,true);
  });
  closeWord();
  void refreshWordRuntime();
}
