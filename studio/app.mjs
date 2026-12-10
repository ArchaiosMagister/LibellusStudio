import {Workspace,splitPages,splitIntervals,splitParity,interleavePasses,inferFrontCount,MAX_WORKSPACE_PAGES} from "./model.mjs";
import {compose} from "./compose.mjs";
import {selection,paginate} from "./core.mjs";
import {generate,geometry,makePlan,renderSides,generateProof,calibration} from "./pdf.mjs";
import {MM,editedDimensions,nextDimensions,paperSize,validateEdit} from "./edits.mjs";
import {inspectFont,savedFont,storeFont} from "./fonts.mjs";
import {inspectLogical,summarizeNumbering} from "./number-audit.mjs";
import {accentPalette,normalizeAccent} from "./accent.mjs";
import {makeZip,PRESETS} from "./conversion-core.mjs";
import {createAnnotationEditor} from "./annotation-ui.mjs";
import {inspectMetadata,applyMetadata,normalizeMetadata,bookmarkTitle} from "./document.mjs";
import {passwordOK} from "./security-core.mjs";
import {createStudioGlass} from "./glass/studio.js";
let glass=null;
const $=id=>document.getElementById(id),KEY="libellus-studio:v1:appearance",WINDOW=24;

// Native selects remain the canonical values and event targets. The visible
// radio-style controls only delegate to them; no PDF option logic is duplicated.
const segmentLabels={
  "wordMode": [
    "Automática (A4 → A5; A5 intacto)",
    "Adaptar a A5",
    "Reducción proporcional desde PDF"
  ],
  "wordMargins": [
    "Proporcionales",
    "Folleto (≤ 13,5 mm)",
    "Originales"
  ],
  "imageOrientation": [
    "Automática",
    "Vertical",
    "Horizontal"
  ],
  "editScope": [
    "Todas",
    "Selección"
  ],
  "resizeOrientation": [
    "Conservar",
    "Vertical",
    "Horizontal"
  ],
  "interleaveScope": [
    "Todas",
    "Selección"
  ],
  "splitMode": [
    "N.º de páginas",
    "Intervalos",
    "Pares e impares"
  ],
  "printMode": [
    "Folleto",
    "2 por cara",
    "Separar dobles",
    "Deshacer imposición"
  ],
  "printInput": [
    "1 por cara",
    "2 por cara",
    "Automático"
  ],
  "convertScope": [
    "Todas",
    "Selección"
  ],
  "convertFormat": [
    "PNG",
    "JPG"
  ],
  "compressionMode": [
    "Conservar texto y vectores",
    "Rasterizar (pierde texto)"
  ],
  "compressionLevel": [
    "Alta calidad",
    "Equilibrado",
    "Máxima reducción"
  ],
  "ocrScope": [
    "Todas",
    "Selección"
  ],
  "ocrOutput": [
    "PDF y TXT",
    "Solo TXT"
  ],
  "protectScope": [
    "Todas",
    "Selección"
  ],
  "metaMode": [
    "Predeterminados",
    "Editar",
    "Eliminar"
  ],
  "imagePaper": [
    "A4",
    "A3",
    "A5",
    "Letter",
    "Original"
  ],
  "resizePaper": [
    "A4",
    "A3",
    "A5",
    "Letter",
    "Personalizado"
  ],
  "paper": [
    "A4",
    "A3",
    "A5",
    "Letter",
    "Original"
  ],
  "proofCount": [
    "1 hoja",
    "2 hojas"
  ],
  "thumbSize": [
    "Pequeñas",
    "Medianas",
    "Grandes"
  ],
  "printView": [
    "Impresión",
    "Esquema",
    "Plegado"
  ],
  "ocrDpi": [
    "150",
    "200",
    "300"
  ],
  "ocrPsm": [
    "Automática",
    "Bloque",
    "Disperso"
  ],
  "imageDpi": [
    "72",
    "96",
    "120",
    "150",
    "200",
    "300"
  ],
  "convertDpi": [
    "72",
    "96",
    "120",
    "150",
    "200",
    "300"
  ],
  "editKind": [
    "Recortar",
    "Redimensionar",
    "Marca de agua"
  ],
  "convertKind": [
    "PDF a imágenes",
    "Comprimir",
    "Grises",
    "Extraer TXT",
    "Extraer imágenes"
  ]
};
const segmentGroups=[];
function syncSegments(){
  for(const {select,buttons} of segmentGroups){
    for(const button of buttons){
      const option=Array.from(select.options).find(o=>o.value===button.dataset.value);
      const selected=select.value===button.dataset.value;
      const disabled=select.disabled||!option||option.disabled;
      if(button.disabled!==disabled)button.disabled=disabled;
      const checked=String(selected);if(button.getAttribute("aria-checked")!==checked)button.setAttribute("aria-checked",checked);
      const tabIndex=selected&&!disabled?0:-1;if(button.tabIndex!==tabIndex)button.tabIndex=tabIndex;
    }
    if(!buttons.some(b=>b.tabIndex===0)){
      const first=buttons.find(b=>!b.disabled);
      if(first)first.tabIndex=0;
    }
  }
}
function initSegments(){
  for(const [id,labels] of Object.entries(segmentLabels)){
    const select=$(id),label=select?.parentElement;
    if(!select||label?.tagName!=="LABEL"||select.options.length!==labels.length)continue;
    const field=document.createElement("div");
    for(const attr of label.attributes)field.setAttribute(attr.name,attr.value);
    field.classList.add("segmented-field");
    const caption=document.createElement("span");
    caption.className="segment-label";caption.id=id+"-segment-label";
    caption.textContent=Array.from(label.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();
    const group=document.createElement("div");
    group.className="segments";group.dataset.segments=id;group.setAttribute("role","radiogroup");
    group.setAttribute("aria-labelledby",caption.id);
    if(id==="wordMode")group.classList.add("segments-vertical");
    const choose=button=>{
      if(button.disabled||select.value===button.dataset.value)return;
      select.value=button.dataset.value;
      select.dispatchEvent(new Event("input",{bubbles:true}));
      select.dispatchEvent(new Event("change",{bubbles:true}));
      syncSegments();
    };
    const buttons=Array.from(select.options,(option,i)=>{
      const button=document.createElement("button");
      button.type="button";button.dataset.value=option.value;button.textContent=labels[i];
      button.title=option.textContent;button.setAttribute("aria-label",option.textContent);
      button.setAttribute("role","radio");button.tabIndex=-1;
      button.addEventListener("click",()=>choose(button));
      group.append(button);return button;
    });
    group.addEventListener("keydown",event=>{
      if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))return;
      const available=buttons.filter(b=>!b.disabled);if(!available.length)return;
      const index=available.indexOf(document.activeElement);
      const next=event.key==="Home"?0:event.key==="End"?available.length-1:
        (Math.max(0,index)+(event.key==="ArrowLeft"||event.key==="ArrowUp"?-1:1)+available.length)%available.length;
      event.preventDefault();available[next].focus();choose(available[next]);
    });
    label.replaceWith(field);select.hidden=true;select.tabIndex=-1;select.setAttribute("aria-hidden","true");select.setAttribute("aria-labelledby",caption.id);
    field.append(caption,select,group);
    segmentGroups.push({select,buttons});
    select.addEventListener("change",syncSegments);
  }
  // Existing refresh functions may change disabled states independently.
  const observer=new MutationObserver(syncSegments);
  for(const {select} of segmentGroups)observer.observe(select,{attributes:true,attributeFilter:["disabled"],subtree:true});
  document.addEventListener("studio:options-changed",syncSegments);
  syncSegments();
}

let model=new Workspace(),sources=new Map(),sourceId=0,busy=false,offset=0,renderEpoch=0,renderQueue=Promise.resolve(),rendererPromise,urls=[],drag=null,installPrompt=null,allowUnload=false;
let localFont=null,pagella=null,audit=null,auditEpoch=0,auditQueue=Promise.resolve(),editPreviewPage=null,printState=null;
let annotationEditor=null,annotationImages=new Map(),imageSerial=0;
let ocrController=null,bookmarkId=null,bookmarkLoaded=null,metaSnapshot=null,protectController=null;
let resultSelection=null,updateInFlight=false,cleanupQueue=Promise.resolve();
const qpdfAvailable=document.documentElement.dataset.qpdf==="12.4.3";
const PROFILE_KEY="libellus-studio:v1:printer-profiles";
const PROFILE_FIELDS=["paper","margin","gutter","marks","printManual","printReverse","printCreep"];
let profiles=[];
try{const p=JSON.parse(localStorage.getItem(PROFILE_KEY)||"[]");if(Array.isArray(p))profiles=p.filter(x=>x&&typeof x.name==="string"&&x.name.length<=60&&x.values&&typeof x.values==="object").slice(0,40);}catch{}
let appearance={theme:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light",key:"red",custom:"#bb2835",size:"normal"};
try{const p=JSON.parse(localStorage.getItem(KEY)||"{}");appearance={...appearance,...normalizeAccent(p.key||"red",p.custom),theme:["light","dark"].includes(p.theme)?p.theme:appearance.theme,size:["compact","normal","large"].includes(p.size)?p.size:"normal"};}catch{}
function applyAppearance(){
  const root=document.documentElement;root.dataset.theme=appearance.theme;
  const p=accentPalette(appearance.key,appearance.custom,appearance.theme==="dark");
  for(const [key,value] of [["--accent",p.accent],["--soft",p.soft],["--accent-fg",p.button]])root.style.setProperty(key,value);
  $("accent").value=appearance.key;$("customAccent").value=appearance.custom;$("customAccent").hidden=appearance.key!=="custom";
  $("thumbSize").value=appearance.size;$("pages").dataset.size=appearance.size;syncSegments();
  document.querySelector('meta[name="theme-color"]').content=appearance.theme==="dark"?"#000000":"#f4f4ef";
  try{localStorage.setItem(KEY,JSON.stringify(appearance));}catch{}
  glass?.invalidate();
}
const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
let statusTimer=null;
const workspacePointers=new Set();
document.addEventListener("pointerdown",e=>{if(e.target instanceof Element&&e.target.closest("#workspace"))workspacePointers.add(e.pointerId);},true);
for(const type of ["pointerup","pointercancel"])document.addEventListener(type,e=>workspacePointers.delete(e.pointerId),true);
window.addEventListener("blur",()=>workspacePointers.clear());
// Only explicitly classified, nonessential confirmations expire. Errors and
// warnings remain until dismissed or replaced; a stale timer cannot clear them.
function status(message,kind="notice"){
  clearTimeout(statusTimer);statusTimer=null;
  const bar=$("statusBar"),text=$("status");
  bar.hidden=!message;bar.dataset.kind=kind;
  $("dismissStatus").hidden=kind==="progress"||!message;
  text.textContent=message;
  if(message&&kind==="success"){
    const expire=()=>{if(workspacePointers.size)statusTimer=setTimeout(expire,1200);else status("");};
    statusTimer=setTimeout(expire,5000);
  }
}
$("dismissStatus").onclick=()=>status("");
const renderer=()=>rendererPromise||(rendererPromise=import("./renderer.mjs").catch(e=>{rendererPromise=null;throw e;}));
let conversionPromise;
const conversion=()=>conversionPromise||(conversionPromise=import("./conversion.mjs").catch(e=>{conversionPromise=null;throw e;}));
function selectionKey(){return model.pages.filter(p=>model.selected.has(p.id)).map(p=>p.id).join(",");}
function clearDownloads(){resultSelection=null;for(const url of urls)URL.revokeObjectURL(url);urls=[];$("downloads").replaceChildren();$("resultPlaceholder").hidden=false;$("conversionResult").textContent="";$("conversionResult").removeAttribute("title");delete $("conversionResult").dataset.inputBytes;delete $("conversionResult").dataset.outputBytes;if(!ocrController){$("ocrResult").textContent="";$("ocrProgress").hidden=true;}if(!protectController)$("protectResult").textContent="";}
function download(bytes,name,type="application/pdf"){
  const blob=bytes instanceof Blob?bytes:new Blob([bytes],{type}),url=URL.createObjectURL(blob);
  urls.push(url);const row=element("div",undefined,"download"),a=element("a",name),view=element("a","Abrir");
  a.href=url;a.download=name;row.append(a);if(blob.type!=="application/zip"){view.href=url;view.target="_blank";view.rel="noopener";row.append(view);}
  $("downloads").append(row);$("resultPlaceholder").hidden=true;
}
function setBusy(on){busy=on;glass?.suspend(on);$("homeButton").disabled=on;$("update").disabled=on||updateInFlight;refresh();}
async function getFont(key){
  if(!window.fontkit)throw Error("Motor de fuentes no disponible.");
  if(key==="palatino"){
    if(!localFont)throw Error("Carga Palatino Linotype Regular o elige explícitamente Pagella.");
    return {bytes:localFont.bytes,fontkit:window.fontkit};
  }
  if(key!=="pagella")throw Error("Fuente desconocida.");
  if(!pagella){const response=await fetch(new URL("./vendor/fonts/texgyrepagella-regular.otf",import.meta.url));if(!response.ok)throw Error("No se pudo cargar Pagella.");pagella=new Uint8Array(await response.arrayBuffer());}
  return {bytes:pagella,fontkit:window.fontkit};
}
async function fontsFor(pages,number=false){
  const fonts={};
  const keys=new Set();
  for(const p of pages)for(const o of p.ops||[]){if(o.type==="watermark")keys.add("pagella");if(o.type==="annotation"&&o.kind==="text")keys.add(o.font);}
  for(const key of keys)fonts[key]=await getFont(key);
  if(number){const key=$("footerFont").value;fonts[key]??=await getFont(key);}
  return fonts;
}
function numberSettings(pages){
  const order=new Map(model.pages.map((p,i)=>[p.id,i+1]));
  return {font:$("footerFont").value,skipCover:$("skipCover").checked,total:model.pages.length,numbers:pages.map(p=>order.get(p.id))};
}
async function composed(pages,number=false){
  const fonts=await fontsFor(pages,number);
  return compose(window.PDFLib,sources,pages,{fonts,images:annotationImages,numbering:number?numberSettings(pages):undefined});
}
function clearVisual(id){
  const el=$(id);for(const c of el.querySelectorAll("canvas"))c.width=c.height=1;
  el.replaceChildren();
}
function invalidateVisuals(){
  for(const id of ["editBefore","editAfter","numberVisual","printVisual"])clearVisual(id);
  $("editVisual").hidden=$("numberVisual").hidden=true;editPreviewPage=null;clearPrintPreview();
}
function editTargets(){return $("editScope").value==="selection"?model.chosen():model.pages;}
function num(id){
  const e=$(id);
  // Busy operations disable the real inputs. Disabled form controls are
  // barred from constraint validation; check an enabled copy in that case.
  const field=e.disabled?e.cloneNode(true):e;
  if(field!==e){field.disabled=false;field.value=e.value;}
  if(field.value===""||!field.checkValidity()||!Number.isFinite(field.valueAsNumber))throw Error("Revisa los valores de "+(e.closest("label")?.textContent||id)+".");
  return field.valueAsNumber;
}
function editOperation(p){
  const kind=$("editKind").value;
  if(kind==="crop")return {type:kind,left:num("cropLeft"),right:num("cropRight"),top:num("cropTop"),bottom:num("cropBottom")};
  if(kind==="resize"){
    const [w,h]=dimensions(p),orientation=$("resizeOrientation").value,orient=orientation==="auto"?(w>h?"landscape":"portrait"):orientation;
    const custom=$("resizePaper").value==="custom";
    const [width,height]=paperSize($("resizePaper").value,orient,custom?num("customW"):0,custom?num("customH"):0);
    return {type:kind,width,height,margin:num("resizeMargin")};
  }
  return {type:kind,text:$("watermarkText").value.trim(),size:num("watermarkSize"),opacity:num("watermarkOpacity")/100,angle:num("watermarkAngle"),color:$("watermarkColor").value};
}
function pendingEdits(){
  const pages=editTargets();if(!pages.length)throw Error("No hay páginas en el ámbito elegido.");
  return pages.map(p=>{const op=validateEdit(editOperation(p));nextDimensions(...dimensions(p),op);return [p.id,op];});
}
function refreshEdit(){
  const kind=$("editKind").value,targets=editTargets(),custom=$("resizePaper").value==="custom";
  if(editPreviewPage&&targets[0]?.id!==editPreviewPage.id){clearVisual("editBefore");clearVisual("editAfter");$("editVisual").hidden=true;editPreviewPage=null;}
  // Retain the original canvas for the crop handles, but never show an
  // obsolete result as if it represented the current settings.
  let draft=null;try{if(targets.length)draft=JSON.stringify(editOperation(targets[0]));}catch{}
  if(editPreviewPage&&(editPreviewPage.operation===null||draft!==editPreviewPage.operation)){clearVisual("editAfter");$("editAfterState").textContent="Ajustes modificados. Pulsa Vista previa para actualizar el resultado.";editPreviewPage.operation=null;}
  $("cropOptions").hidden=kind!=="crop";$("resizeOptions").hidden=kind!=="resize";$("watermarkOptions").hidden=kind!=="watermark";
  $("customWRow").hidden=$("customHRow").hidden=!custom;
  for(const e of $("editPanel").querySelectorAll("input,select"))e.disabled=busy||!model.pages.length;
  $("applyEdit").disabled=$("editPreview").disabled=true;
  $("clearEdits").disabled=busy||!targets.some(p=>p.ops?.length);
  try{
    const entries=pendingEdits(),first=targets[0],before=dimensions(first),after=nextDimensions(...before,entries[0][1]),fmt=pair=>pair.map(v=>(v/MM).toFixed(1)).join(" × ")+" mm";
    $("editInfo").textContent=entries.length+" páginas · primera: "+fmt(before)+" → "+fmt(after)+".";
    $("applyEdit").disabled=$("editPreview").disabled=busy;
  }catch(e){$("editInfo").textContent=e.message;}
  updateCropRect();
}
function refreshNumber(){
  const active=$("numberPages").checked,n=model.pages.length,exact=$("footerFont").value==="palatino";
  $("numberPages").disabled=busy||!n;$("skipCover").disabled=busy||!active;
  $("footerFont").disabled=busy;$("localFont").disabled=busy;$("forgetFont").disabled=busy;
  $("localFontPanel").hidden=!exact;$("forgetFont").hidden=!localFont;
  $("fontStatus").textContent=localFont?localFont.name+(localFont.saved?" · guardada localmente":" · solo sesión"):"Sin fuente local";
  $("numberPreview").disabled=busy||!n||!active;
  $("offerNumbers").hidden=active||audit?.status!=="absent";$("offerNumbers").disabled=busy;
  let text="Añade documentos para comprobar los pies de página.";
  if(n)text=!audit||audit.pending?"Comprobando numeración original…":audit.status==="present"?"Posible numeración original en "+audit.present+" páginas. No se elimina.":audit.status==="absent"?"Sin numeración detectable. Puedes añadirla.":"Numeración no verificable en "+audit.unknown+" páginas.";
  if(n&&audit&&!audit.pending)text+=" Comprobación textual orientativa, no OCR.";
  $("numberAudit").textContent=text;
}
function scheduleAudit(){
  const epoch=++auditEpoch,pages=[...model.pages];
  audit=pages.length?{pending:true}:null;refreshNumber();
  if(!pages.length)return;
  auditQueue=auditQueue.catch(()=>{}).then(async()=>{
    if(epoch!==auditEpoch)return;
    const groups=new Map();
    for(const p of pages)if(p.source!==null){if(!groups.has(p.source))groups.set(p.source,new Set());groups.get(p.source).add(p.index);}
    try{
      const r=await renderer();
      for(const [id,indices] of groups){
        if(epoch!==auditEpoch)return;
        const s=sources.get(id);if(!s)return;s.audit??=new Map();
        const missing=[...indices].filter(i=>!s.audit.has(i));if(!missing.length)continue;
        let doc;
        try{
          doc=await r.openRendered(await s.file.arrayBuffer());
          for(const i of missing){if(epoch!==auditEpoch)return;try{s.audit.set(i,inspectLogical(await r.inspectTextPage(doc,i),[0,0,1,1]));}catch{s.audit.set(i,{status:"unknown"});}}
        }catch{for(const i of missing)s.audit.set(i,{status:"unknown"});}
        finally{if(doc)await doc.destroy();}
      }
      if(epoch===auditEpoch){audit=summarizeNumbering(pages.map(p=>p.source===null?{status:"absent"}:sources.get(p.source)?.audit?.get(p.index)||{status:"unknown"}));refreshNumber();}
    }catch{if(epoch===auditEpoch){audit={status:"unknown",unknown:pages.length};refreshNumber();}}
  });
}
function approveNumbering(){
  return !$("numberPages").checked||audit?.status==="absent"||confirm("El original puede contener números de página, o su numeración no se ha podido comprobar. ¿Añadir los nuevos sin borrar los existentes?");
}
async function renderPreviewDoc(doc,index=0,maxSize=850){
  const r=await renderer(),pdf=await r.openRendered(await doc.save());
  try{return await r.renderCanvas(pdf,index,maxSize);}finally{await pdf.destroy();}
}
function updateCropRect(){
  const rect=$("cropRect");
  rect.hidden=!editPreviewPage||$("editKind").value!=="crop";
  if(rect.hidden)return;
  const [w,h]=editPreviewPage.dims,ratio=(id,dimension)=>Math.min(95,Math.max(0,Number($(id).value)||0)*MM/dimension*100);
  rect.style.left=ratio("cropLeft",w)+"%";rect.style.right=ratio("cropRight",w)+"%";rect.style.top=ratio("cropTop",h)+"%";rect.style.bottom=ratio("cropBottom",h)+"%";
}
async function previewEdit(){
  if(busy)return;setBusy(true);
  try{
    const entries=pendingEdits(),p=editTargets()[0],op=entries[0][1],after={...p,ops:[...(p.ops||[]),op]};
    const beforeDoc=await composed([p]),afterDoc=await composed([after]);
    const before=await renderPreviewDoc(beforeDoc),result=await renderPreviewDoc(afterDoc);
    clearVisual("editBefore");clearVisual("editAfter");$("editBefore").append(before);$("editAfter").append(result);
    editPreviewPage={id:p.id,dims:dimensions(p),operation:JSON.stringify(op)};$("editAfterState").textContent="Resultado PDF · primera página del ámbito";$("editVisual").hidden=false;updateCropRect();status("Vista previa del resultado, primera página.","success");
  }catch(e){status(e.message);}finally{setBusy(false);}
}
async function applyEdit(){
  if(busy)return;setBusy(true);
  try{
    const entries=pendingEdits(),mapping=new Map(entries),targets=[...editTargets()];
    // Validate every target, not just the first (a later tiny page or an
    // invalid content stream can fail even when the first one succeeds).
    // Bounded batches avoid constructing a second full workspace in memory.
    for(let i=0;i<targets.length;i+=WINDOW){
      const batch=targets.slice(i,i+WINDOW).map(p=>({...p,ops:[...(p.ops||[]),mapping.get(p.id)]}));
      status("Validando edición: "+Math.min(i+WINDOW,targets.length)+"/"+targets.length+" páginas…","progress");
      await (await composed(batch)).save();
    }
    afterChange(model.applyEdits(entries));status("Edición aplicada a "+entries.length+" páginas. Puedes deshacerla.","success");
  }catch(e){status(e.message);}finally{setBusy(false);}
}
async function previewNumber(){
  if(busy||!model.pages.length)return;setBusy(true);
  try{
    const p=model.pages[$("skipCover").checked&&model.pages.length>1?1:0];
    const c=await renderPreviewDoc(await composed([p],true));
    clearVisual("numberVisual");$("numberVisual").append(c);$("numberVisual").hidden=false;status("Vista previa de la numeración.","success");
  }catch(e){status(e.message);}finally{setBusy(false);}
}
function printOptions(){
  const mode=$("printMode").value,book=mode==="booklet",single=mode==="unbooklet"||mode==="split",input=single?"double":$("printInput").value,manual=book&&$("printManual").checked;
  // Only validate settings that actually affect the selected operation.
  return {mode,input,paper:$("paper").value,range:"",cut:input==="single"?50:num("printCut"),margin:num("margin"),gutter:single?0:num("gutter"),signature:book||mode==="unbooklet"?Number($("signature").value):0,preserveBack:book&&$("back").checked,marks:!single&&$("marks").checked,manual,reverseBacks:manual&&$("printReverse").checked,separateSignatures:book&&$("printSeparate").checked,rtl:$("printRTL").checked,creep:book?num("printCreep"):0,numberPages:$("numberPages").checked,skipCover:$("skipCover").checked,footerFont:$("footerFont").value};
}
async function printInput(){
  const opts=printOptions(),doc=await composed(model.pages),assembled=await window.PDFLib.PDFDocument.load(await doc.save());
  if(opts.numberPages){const f=await getFont(opts.footerFont);opts.fontBytes=f.bytes;opts.fontkit=f.fontkit;}
  return {opts,assembled};
}
function refreshPrinting(){
  const mode=$("printMode").value,n=model.pages.length,book=mode==="booklet",undo=mode==="unbooklet",active=!busy&&n>0;
  for(const id of ["printMode","printInput","paper","printCut","margin","gutter","signature","back","marks","printRTL","printManual","printReverse","printSeparate","printCreep","proofCount","printPreview","printProof","bookletExport"])$(id).disabled=!active;
  $("printInput").disabled=!active||undo||mode==="split";
  $("printCut").disabled=!active||(!undo&&mode!=="split"&&$("printInput").value==="single");
  $("signature").disabled=!active||!(book||undo);
  for(const id of ["back","printManual","printSeparate","printCreep","proofCount","printProof"])$(id).disabled=!active||!book;
  $("printReverse").disabled=!active||!book||!$("printManual").checked;
  $("gutter").disabled=!active||undo||mode==="split";$("marks").disabled=!active||undo||mode==="split";$("calibrate").disabled=busy;
  $("printInputRow").hidden=!combined&&(undo||mode==="split");
  $("printCutRow").hidden=!combined&&!undo&&mode!=="split"&&$("printInput").value==="single";
  $("signatureRow").hidden=!combined&&!(book||undo);$("gutterRow").hidden=$("marksRow").hidden=!combined&&(undo||mode==="split");
  for(const id of ["backRow","printManualRow","printSeparateRow","printCreepRow","proofCountRow","printProof"])$(id).hidden=!combined&&!book;
  $("printReverseRow").hidden=!combined&&(!book||!$("printManual").checked);
  const p=printState?.plan;
  $("bookletInfo").textContent=p?p.items.length+" páginas lógicas · "+p.sides.length+" caras"+(p.folded?" · "+p.folded.sheets+" hojas · "+p.folded.padding+" blancos · orden verificado":"")+" · página final "+(p.w/p.sides[0].slots.length/MM).toFixed(1)+" × "+(p.h/MM).toFixed(1)+" mm.":n?n+" páginas · la vista previa verifica la imposición.":"Añade páginas para preparar la impresión.";
  refreshPrintNav();refreshProfiles();
}
function setPrintExpanded(on){
  $("printPreviewPanel").classList.toggle("expanded",on);document.body.classList.toggle("print-expanded",on);$("printExpand").textContent=on?"Salir":"Pantalla completa";
}
function clearPrintPreview(){
  printState=null;clearVisual("printVisual");$("printPreviewPanel").hidden=true;setPrintExpanded(false);
}
function printLength(){return printState?.view==="read"?printState.reading.length:printState?.plan.sides.length||0;}
function refreshPrintNav(){
  const s=printState,n=printLength();
  $("printPreviewPanel").hidden=!s;
  $("printView").querySelector('[value="read"]').disabled=!s?.reading.length;
  for(const id of ["printView","printJump","printExpand","printZoomReset"])$(id).disabled=busy||!s;
  $("printPrev").disabled=busy||!s||s.index===0;$("printNext").disabled=busy||!s||s.index>=n-1;
  $("printZoomOut").disabled=busy||!s||s.zoom<=1;$("printZoomIn").disabled=busy||!s||s.zoom>=2;
  if(s){$("printView").value=s.view;$("printJump").max=n;$("printJump").value=s.index+1;$("printTotal").textContent=n;$("printZoomReset").textContent=Math.round(s.zoom*100)+" %";}
  syncSegments();
}
function leafLabel(ref){return !ref?"Exterior":!ref.item?"Blanco añadido":"Página "+ref.item.label;}
async function paintPrint(){
  const s=printState;if(!s||busy)return;setBusy(true);
  const root=$("printVisual");clearVisual("printVisual");root.style.width=Math.round(s.zoom*100)+"%";root.style.maxWidth=Math.round(850*s.zoom)+"px";root.dataset.view=s.view;
  try{
    if(s.view==="read"){
      const {group,spread,index}=s.reading[s.index],heading=element("p","Cuadernillo "+group.group+" · "+(index===0?"Portada":index===group.spreads.length-1?"Contraportada":"Apertura "+index),"print-heading");
      root.append(heading);const row=element("div",undefined,"fold-spread");root.append(row);
      const faces=[...new Set(spread.filter(Boolean).map(r=>r.face))],r=await renderer(),bytes=await renderSides(window.PDFLib,s.plan,s.opts,faces),doc=await r.openRendered(bytes),canvases=[];
      try{
        for(let i=0;i<faces.length;i++)canvases.push(await r.renderCanvas(doc,i,Math.min(2400,Math.round(1440*s.zoom))));
        for(const ref of spread){
          const leaf=element("div",undefined,"print-leaf"),paper=element("div",undefined,"print-paper");paper.style.aspectRatio=String(s.plan.w/2/s.plan.h);
          if(ref)paper.append(r.cropPhysicalHalf(canvases[faces.indexOf(ref.face)],ref.slot));
          else paper.classList.add("outside");
          leaf.append(paper,element("small",leafLabel(ref)));row.append(leaf);
        }
      }finally{for(const canvas of canvases)r.disposeCanvas(canvas);await doc.destroy();}
      $("printNote").textContent="Lectura reconstruida a partir de las mitades físicas del PDF. El exterior no se imprime.";
    }else{
      const side=s.plan.sides[s.index],heading=element("p",side.side?"Cuadernillo "+side.group+" · Hoja "+side.sheet+" · "+side.side:"Página "+(s.index+1),"print-heading");
      const paper=element("div",undefined,"print-paper");paper.style.aspectRatio=String(s.plan.w/s.plan.h);
      root.append(heading,paper,element("small",side.slots.map(p=>p?"Página "+p.label:"Blanco añadido").join(" | ")));
      if(s.view==="scheme"){
        paper.classList.add("print-scheme");
        for(const p of side.slots)paper.append(element("span",p?String(p.label):"—"));
      }else{
        const r=await renderer(),doc=await r.openRendered(await renderSides(window.PDFLib,s.plan,s.opts,[side]));
        try{paper.append(await r.renderCanvas(doc,0,Math.min(2200,Math.round(1100*s.zoom))));}finally{await doc.destroy();}
      }
      $("printNote").textContent=s.view==="scheme"?"Numeración lógica; el guion representa un blanco añadido.":"Vista del PDF de impresión; los números de abajo identifican páginas originales.";
    }
    if(s.opts.manual&&s.opts.mode==="booklet")$("printNote").textContent+=" En doble cara manual, comprueba la reinserción del papel.";
  }catch(e){clearVisual("printVisual");$("printNote").textContent="No se pudo mostrar esta cara: "+e.message;status("No se pudo mostrar la vista previa: "+e.message);}
  finally{setBusy(false);}
}
async function previewPrint(){
  if(busy||!model.pages.length)return;setBusy(true);
  try{
    const {opts,assembled}=await printInput(),plan=makePlan([assembled],opts),reading=[];
    for(const group of plan.folded?.groups||[])for(const [index,spread] of group.spreads.entries())reading.push({group,index,spread});
    printState={plan,opts,reading,view:"print",index:0,zoom:1};status("Imposición calculada. Comprueba las caras o la lectura.","success");
  }catch(e){clearPrintPreview();status(e.message);}
  finally{setBusy(false);}
  if(printState)await paintPrint();
}
function navigatePrint(index){
  if(busy||!printState)return;
  printState.index=Math.max(0,Math.min(printLength()-1,index));void paintPrint();
}
function changePrintZoom(delta){
  if(busy||!printState)return;printState.zoom=delta===0?1:Math.max(1,Math.min(2,printState.zoom+delta));void paintPrint();
}
function profileValue(id){const e=$(id);return e.type==="checkbox"?e.checked:e.value;}
function refreshProfiles(){
  const e=$("printProfile"),value=e.value,options=[new Option("Elegir perfil",""),...profiles.map(p=>new Option(p.name,p.name))];
  if(e.options.length!==options.length||options.some((o,i)=>o.value!==e.options[i]?.value)){e.replaceChildren(...options);if(profiles.some(p=>p.name===value))e.value=value;}
  for(const id of ["printProfile","profileName","profileSave"])$(id).disabled=busy;
  $("profileApply").disabled=$("profileDelete").disabled=busy||!e.value;
}
function saveProfiles(next,name=""){
  localStorage.setItem(PROFILE_KEY,JSON.stringify(next));profiles=next;refreshProfiles();$("printProfile").value=name;refreshProfiles();
}
async function scanBlankPages(){
  if(busy||!model.pages.length)return;setBusy(true);
  const found=[];let unknown=0;
  try{
    await renderQueue.catch(()=>{});const r=await renderer();
    for(const [i,p] of model.pages.entries()){
      status("Comprobando blancos "+(i+1)+"/"+model.pages.length+"…","progress");
      if(p.source===null&&!p.ops?.some(o=>o.type==="watermark"||o.type==="annotation")){found.push(p.id);continue;}
      let canvas;
      try{
        if(p.ops?.length||p.source===null)canvas=await renderPreviewDoc(await composed([p]),0,1200);
        else{const d=await renderSource(sources.get(p.source));canvas=await r.renderCanvas(d,p.index,1200);}
        if(r.isNearlyBlank(canvas,[0,0,1,1]))found.push(p.id);
      }catch{unknown++;}
      finally{if(canvas)r.disposeCanvas(canvas);}
    }
    if(found.length&&confirm("Se han encontrado "+found.length+" páginas aparentemente en blanco. ¿Seleccionarlas para revisarlas? No se eliminará ninguna.")){
      model.select(found);offset=Math.floor(model.pages.findIndex(p=>model.selected.has(p.id))/WINDOW)*WINDOW;paintPages();
    }
    status(found.length+" páginas aparentemente en blanco"+(unknown?" · "+unknown+" no verificables":"")+". Comprueba las miniaturas antes de borrar.");
  }catch(e){status(e.message);}finally{setBusy(false);}
}
async function specialPrint(kind){
  if(busy)return;if(kind==="proof"&&!approveNumbering())return;setBusy(true);clearDownloads();
  try{
    let files;
    if(kind==="calibration"){const manual=$("printMode").value==="booklet"&&$("printManual").checked;files=await calibration(window.PDFLib,{paper:$("paper").value,cut:50,rtl:$("printRTL").checked,manual,reverseBacks:manual&&$("printReverse").checked});}
    else{const {opts,assembled}=await printInput();files=await generateProof(window.PDFLib,[assembled],opts,Number($("proofCount").value));}
    for(const f of files)download(f.bytes,"Libellus_"+(kind==="calibration"?"calibracion_":"")+f.suffix+".pdf");
    status("PDF de "+(kind==="calibration"?"calibración":"prueba parcial")+" preparado.","success");
  }catch(e){status(e.message);}finally{setBusy(false);}
}
function scopedPages(){return $("interleaveScope").value==="selection"?model.chosen():model.pages;}
function interleaveSettings(){
  const pages=scopedPages(),field=$("frontCount").value,frontCount=field===""?inferFrontCount(pages):Number(field);
  const options={scope:$("interleaveScope").value,reverseBacks:$("reverseBacks").checked,rotateBacks:$("rotateBacks").checked};
  return {pages,frontCount,options};
}
function refreshInterleave(){
  const {pages,frontCount,options}=interleaveSettings(),n=pages.length;
  $("frontCount").max=Math.max(1,n-1);$("frontCount").placeholder=n>=2?"Automático: "+inferFrontCount(pages):"Automático";
  for(const id of ["interleaveScope","frontCount","reverseBacks","rotateBacks"])$(id).disabled=busy||model.pages.length<2;
  $("applyInterleave").disabled=true;$("interleavePreview").replaceChildren();
  if(n<2){$("interleaveInfo").textContent="Añade o selecciona al menos dos páginas.";return;}
  try{
    const ordered=interleavePasses(pages,frontCount,options);
    const before=new Map(model.pages.map((p,i)=>[p.id,i+1]));
    $("interleaveInfo").textContent=frontCount+" anversos · "+(n-frontCount)+" reversos · "+n+" páginas finales"+(frontCount!==n-frontCount?" · último anverso sin reverso":"")+".";
    for(const [i,p] of ordered.slice(0,8).entries()){
      const card=element("span",undefined,"interleave-leaf"),face=element("strong",i%2===0?"A":"R"),num=element("span","p. "+before.get(p.id));
      card.title=sourceName(p);card.append(face,num);$("interleavePreview").append(card);
    }
    if(n>8)$("interleavePreview").append(element("span","…","muted"));
    $("applyInterleave").disabled=busy;
  }catch(e){$("interleaveInfo").textContent=e.message;}
}
function splitSettings(pages=model.pages){
  if($("splitMode").value==="intervals"){
    const {parts,omitted}=splitIntervals(pages,$("splitIntervals").value);
    return {parts,omitted,names:parts.map((_,i)=>"Libellus_parte_"+String(i+1).padStart(3,"0")+".pdf")};
  }
  if($("splitMode").value==="parity"){
    const parts=splitParity(pages);
    return {parts,omitted:0,names:["Libellus_impares.pdf","Libellus_pares.pdf"].slice(0,parts.length)};
  }
  const parts=splitPages(pages,Number($("splitSize").value));
  return {parts,omitted:0,names:parts.map((_,i)=>"Libellus_parte_"+String(i+1).padStart(3,"0")+".pdf")};
}
function refreshSplit(){
  const mode=$("splitMode").value,n=model.pages.length;
  $("splitSizeRow").hidden=mode!=="size";$("splitIntervalsRow").hidden=mode!=="intervals";
  for(const id of ["splitMode","splitSize","splitIntervals"])$(id).disabled=busy||!n;
  $("splitExport").disabled=true;
  if(!n){$("splitInfo").textContent="Añade páginas para dividir el documento.";return;}
  try{
    const {parts,omitted}=splitSettings();
    if(parts.length>100)throw Error("Máximo 100 archivos por operación. Aumenta el tamaño de cada parte.");
    const sizes=parts.slice(0,8).map(p=>p.length).join(", ");
    $("splitInfo").textContent=parts.length+" PDF · páginas por archivo: "+sizes+(parts.length>8?", …":"")+(omitted?" · "+omitted+(omitted===1?" página no incluida":" páginas no incluidas"):"")+".";
    $("splitExport").disabled=busy;
  }catch(e){$("splitInfo").textContent=e.message;}
}
function refreshSourceSelect(){
  const control=$("selectSource"),used=new Set(model.pages.map(p=>p.source));
  const options=[new Option("Elegir documento","")],names=new Map();
  for(const [id,s] of sources)if(used.has(id))names.set(s.name,(names.get(s.name)||0)+1);
  for(const [id,s] of sources)if(used.has(id))options.push(new Option(s.name+(names.get(s.name)>1?" · documento "+id.slice(1):""),id));
  if(used.has(null))options.push(new Option("Páginas en blanco","@blank"));
  control.replaceChildren(...options);
  control.disabled=busy||options.length<2;
}
function conversionPages(){return $("convertScope").value==="selection"?model.chosen():model.pages;}
function refreshConversion(){
  const kind=$("convertKind").value,format=$("convertFormat").value,mode=$("compressionMode").value,n=conversionPages().length;
  $("imageOutputFields").hidden=kind!=="images";$("compressionFields").hidden=kind!=="compress";
  $("resolutionFields").hidden=!(kind==="images"||kind==="gray");$("convertQualityRow").hidden=kind==="images"&&format!=="jpeg";
  for(const id of ["imagePaper","imageOrientation","imageDpi","imageMargin"])$(id).disabled=busy;
  $("imageDpi").disabled=busy||$("imagePaper").value!=="original";$("imageOrientation").disabled=busy||$("imagePaper").value==="original";
  for(const e of $("conversionPanel").querySelectorAll("input,select"))e.disabled=busy;
  $("convertRun").disabled=busy||!n;
  const descriptions={
    images:"Una imagen por página; ZIP si hay varias. Resolución limitada según memoria.",
    compress:mode==="vector"?"Recomprime JPEG RGB compatibles; conserva dimensiones, fuentes y vectores. Puede no reducir el peso.":"Rasteriza: pierde texto seleccionable, enlaces y estructura. Puede no reducir el peso.",
    gray:"PDF rasterizado en gris: pierde texto seleccionable, conserva el tamaño.",
    text:"Orden de lectura aproximado, sin reconstrucción garantizada de columnas. Para escaneos, usa OCR.",
    embedded:"PNG raster, no originales ni vectores. Puede omitir máscaras o imágenes complejas y mostrar zonas fuera del recorte."
  };
  $("conversionInfo").textContent=n+" página"+(n===1?"":"s")+" · "+descriptions[kind];
  $("convertRun").textContent={images:"Exportar imágenes",compress:"Comprimir PDF",gray:"Convertir a grises",text:"Extraer TXT",embedded:"Extraer imágenes"}[kind];
}
function imageImportOptions(){return {paper:$("imagePaper").value,orientation:$("imageOrientation").value,dpi:Number($("imageDpi").value),margin:num("imageMargin")};}
function sizeLabel(n){return n>=1024*1024?(n/(1024*1024)).toFixed(2)+" MiB":(n/1024).toFixed(1)+" KiB";}
function reportCompressionSize(result,input,output){
  if(output>input)throw Error("La compresión no puede aumentar el tamaño del documento.");
  result.dataset.inputBytes=String(input);result.dataset.outputBytes=String(output);
  result.title=input.toLocaleString("es-ES")+" bytes → "+output.toLocaleString("es-ES")+" bytes";
}
function rasterWarning(){return confirm("Esta operación convierte el PDF en imágenes. El texto dejará de ser seleccionable y se perderán enlaces, formularios y estructura. Los documentos abiertos no se modificarán. ¿Continuar?");}
async function convertDocument(){
  if(busy)return;const pages=[...conversionPages()],kind=$("convertKind").value,mode=$("compressionMode").value;
  if(!pages.length)return;
  if((kind==="gray"||kind==="compress"&&mode==="raster")&&!rasterWarning())return;
  if(!approveNumbering())return;
  setBusy(true);clearDownloads();if($("convertScope").value==="selection")resultSelection=selectionKey();
  const result=$("conversionResult"),progress=(i,n)=>{const s="Procesando "+i+"/"+n+"…";status(s,"progress");result.textContent=s;};
  try{
    const c=await conversion(),doc=await composed(pages,$("numberPages").checked),bytes=await doc.save();
    if(kind==="images"){
      const format=$("convertFormat").value,quality=format==="jpeg"?num("convertQuality")/100:.9,dpi=Number($("convertDpi").value);
      const {entries,limited}=await c.pagesToImages(bytes,{format,quality,dpi,gray:$("convertGray").checked},progress);
      if(entries.length===1)download(entries[0].data,entries[0].name);else download(await makeZip(entries),"Libellus_paginas.zip");
      result.textContent=entries.length+" imágenes preparadas"+(limited?" · "+limited+" páginas con resolución reducida por seguridad":"")+".";
    }else if(kind==="text"){
      const {data,empty,total}=await c.extractText(bytes,progress);download(data,"Libellus_texto.txt","text/plain;charset=utf-8");result.textContent="Texto extraído de "+(total-empty)+" de "+total+" páginas"+(empty?" · "+empty+" sin texto extraíble":"")+".";
    }else if(kind==="embedded"){
      const {entries,unsupported}=await c.extractImages(bytes,progress);
      if(entries.length===1)download(entries[0].data,entries[0].name);else if(entries.length>1)download(await makeZip(entries),"Libellus_imagenes.zip");
      result.textContent=entries.length+" imágenes recuperadas"+(unsupported?" · "+unsupported+" objetos de imagen omitidos o incompatibles":"")+".";
    }else if(kind==="compress"&&mode==="vector"){
      const {bytes:output,changed,skipped}=await c.optimizePDF(window.PDFLib,bytes,$("compressionLevel").value,progress);
      reportCompressionSize(result,bytes.length,output.length);download(output,"Libellus_optimizado.pdf");
      result.textContent=sizeLabel(bytes.length)+" → "+sizeLabel(output.length)+" · "+changed+" JPEG recomprimidos · "+skipped+" no modificados."+(changed?"":" No se ha obtenido reducción adicional; se conserva el PDF organizado.");
    }else{
      const options=kind==="gray"?{dpi:Number($("convertDpi").value),quality:num("convertQuality")/100,gray:true}:{...PRESETS[$("compressionLevel").value],gray:false};
      const {bytes:output,limited}=await c.rasterPDF(window.PDFLib,bytes,options,progress);
      if(kind==="compress")reportCompressionSize(result,bytes.length,Math.min(bytes.length,output.length));
      if(kind==="compress"&&output.length>=bytes.length){download(bytes,"Libellus_sin_rasterizar.pdf");result.textContent="La rasterización no reduce el peso ("+sizeLabel(bytes.length)+" → "+sizeLabel(output.length)+"). Se conserva el PDF organizado sin rasterizar.";}
      else{download(output,kind==="gray"?"Libellus_grises.pdf":"Libellus_comprimido.pdf");result.textContent=sizeLabel(bytes.length)+" → "+sizeLabel(output.length)+" · PDF rasterizado"+(limited?" · resolución limitada en "+limited+" páginas":"")+". El texto ya no es seleccionable.";}
    }
    status("Conversión terminada.","success");
  }catch(e){result.textContent="No se pudo completar: "+e.message;status(result.textContent);}
  finally{setBusy(false);}
}
const metaLabels={Title:"Título",Author:"Autor",Subject:"Asunto",Keywords:"Palabras clave",Creator:"Creador",Producer:"Productor",CreationDate:"Creación",ModificationDate:"Modificación"};
function metadataValues(){return Object.fromEntries(["Title","Author","Subject","Keywords"].map(k=>[k,$("meta"+k).value]));}
function metadataForExport(doc){
  const mode=$("metaMode").value;
  applyMetadata(window.PDFLib,doc,mode,mode==="edit"?normalizeMetadata(metadataValues()):{});
  return doc;
}
function resetMetadata(){
  $("metaMode").value="default";for(const k of ["Title","Author","Subject","Keywords"])$("meta"+k).value="";
  metaSnapshot=null;$("metaSource").value="";
}
function refreshMetadata(){
  const control=$("metaSource"),value=control.value,names=new Map();for(const s of sources.values())names.set(s.name,(names.get(s.name)||0)+1);
  const opts=[new Option("Elegir documento",""),...[...sources].map(([id,s])=>new Option(s.name+(names.get(s.name)>1?" · documento "+id.slice(1):""),id))];
  if(opts.length!==control.options.length||opts.some((o,i)=>o.value!==control.options[i]?.value)){control.replaceChildren(...opts);if(sources.has(value))control.value=value;}
  if(metaSnapshot?.id!==control.value)metaSnapshot=null;
  const root=$("metaOriginal");root.replaceChildren();
  if(metaSnapshot){for(const [k,v] of Object.entries(metaSnapshot.values))if(v){root.append(element("dt",metaLabels[k]),element("dd",v));}if(!root.children.length)root.append(element("dd","Sin metadatos documentales legibles."));}
  $("metaSource").disabled=busy||!sources.size;$("metaCopy").disabled=busy||!metaSnapshot;$("metaMode").disabled=busy;
  $("metaEditFields").hidden=$("metaMode").value!=="edit";
  for(const k of ["Title","Author","Subject","Keywords"])$("meta"+k).disabled=busy;
}
async function loadMetadata(){
  const id=$("metaSource").value,s=sources.get(id);metaSnapshot=null;
  if(!s){refreshMetadata();return;}
  setBusy(true);
  try{
    // Do not let pdf-lib update the original Info dictionary on load.
    const doc=await window.PDFLib.PDFDocument.load(await s.file.arrayBuffer(),{updateMetadata:false});
    metaSnapshot={id,values:inspectMetadata(doc)};
  }catch(e){status(e.message);}finally{setBusy(false);}
}
function bookmarkTarget(){return model.pages.find(p=>p.id===bookmarkId);}
function refreshBookmarks(){
  const pages=model.pages;
  if(!bookmarkTarget())bookmarkId=model.chosen()[0]?.id||pages[0]?.id||null;
  const p=bookmarkTarget(),i=pages.indexOf(p),current=p?{id:p.id,title:p.bookmark||""}:null;
  if(current?.id!==bookmarkLoaded?.id||current?.title!==bookmarkLoaded?.title){$("bookmarkTitle").value=current?.title||"";bookmarkLoaded=current;}
  $("bookmarkPage").max=Math.max(1,pages.length);$("bookmarkPage").value=i>=0?i+1:1;
  for(const id of ["bookmarkPage","bookmarkTitle","bookmarkSave"])$(id).disabled=busy||!p;
  $("bookmarkSelected").disabled=busy||!model.selected.size;$("bookmarkRemove").disabled=busy||!p?.bookmark;
  const marks=pages.map((p,i)=>({p,i})).filter(x=>x.p.bookmark);
  $("bookmarkInfo").textContent=marks.length+" marcadores · "+(p?"página "+(i+1)+" de "+pages.length:"sin páginas");
  const list=$("bookmarkList");list.replaceChildren();
  for(const {p,i} of marks){
    const row=element("div",undefined,"bookmark-row"),go=element("button",(i+1)+" · "+p.bookmark),remove=element("button","Quitar");
    go.type=remove.type="button";go.disabled=remove.disabled=busy;
    go.onclick=()=>{bookmarkId=p.id;bookmarkLoaded=null;refreshBookmarks();model.select([p.id]);offset=Math.floor(i/WINDOW)*WINDOW;paintPages();status("Marcador: "+p.bookmark);};
    remove.setAttribute("aria-label","Quitar marcador "+p.bookmark);remove.onclick=()=>edit(()=>model.setBookmark(p.id,""));row.append(go,remove);list.append(row);
  }
}
function refreshOCR(){
  const running=!!ocrController,n=$("ocrScope").value==="selection"?model.selected.size:model.pages.length,k=document.querySelectorAll('input[name="ocrLang"]:checked').length;
  for(const el of $("ocrPanel").querySelectorAll("select,input"))el.disabled=busy;
  $("ocrRun").disabled=busy||!n||n>100||k<1||k>3;$("ocrCancel").disabled=!running||ocrController.signal.aborted;
  $("ocrAvailability").textContent=running?"":!n?"Añade o selecciona las páginas que quieres reconocer.":n>100?"Selecciona como máximo 100 páginas.":k<1||k>3?"Elige entre uno y tres idiomas.":"";
  $("ocrAvailability").hidden=!$("ocrAvailability").textContent;
}
async function runOCR(){
  if(busy)return;
  const pages=$("ocrScope").value==="selection"?model.chosen():[...model.pages],languages=[...document.querySelectorAll('input[name="ocrLang"]:checked')].map(e=>e.value),searchable=$("ocrOutput").value==="both",skipText=$("ocrSkip").checked;
  if(!pages.length||pages.length>100||languages.length<1||languages.length>3)return;
  if(!skipText&&searchable&&!confirm("Forzar OCR en páginas con texto puede duplicar la capa de texto seleccionable. ¿Continuar?"))return;
  ocrController=new AbortController();setBusy(true);clearDownloads();if($("ocrScope").value==="selection")resultSelection=selectionKey();
  const result=$("ocrResult"),bar=$("ocrProgress"),signal=ocrController.signal;
  bar.hidden=false;bar.value=0;result.textContent="Preparando páginas…";
  try{
    const doc=await composed(pages,false);if(signal.aborted)throw Error("OCR cancelado.");const module=await import("./ocr.mjs");if(signal.aborted)throw Error("OCR cancelado.");
    const report=await module.recognizeDocument(window.PDFLib,doc,{languages,dpi:Number($("ocrDpi").value),skipText,searchable,psm:$("ocrPsm").value,signal,progress:p=>{if(signal.aborted)return;result.textContent=p.status+" · página "+p.page+"/"+p.total;bar.value=Math.min(.99,(p.page-1+Math.max(0,Math.min(1,p.fraction)))/p.total);}});
    if(signal.aborted)throw Error("OCR cancelado.");
    let output=null;if(searchable)output=await metadataForExport(doc).save();
    if(signal.aborted)throw Error("OCR cancelado.");
    download(new TextEncoder().encode(report.text),"Libellus_OCR.txt","text/plain;charset=utf-8");
    if(output)download(output,"Libellus_OCR.pdf");
    bar.value=1;result.textContent=report.processed+" páginas reconocidas · "+report.skipped+" con texto existente"+(report.processed?" · confianza media "+Math.round(report.confidence)+" %":"")+(report.empty?" · "+report.empty+" sin texto reconocido":"")+(report.limited?" · resolución limitada en "+report.limited+" páginas":"")+".";
    status("OCR terminado. Revisa el texto reconocido.");
  }catch(e){result.textContent=e.message;status(e.message);bar.hidden=true;}
  finally{ocrController=null;setBusy(false);}
}
function protectionPages(){return $("protectScope").value==="selection"?model.chosen():model.pages;}
function clearPasswords(){$("protectPassword").value=$("protectConfirm").value="";}
function refreshProtection(){
  $("securityPanel").hidden=!qpdfAvailable;
  const n=protectionPages().length;
  for(const id of ["protectScope","protectPassword","protectConfirm"])$(id).disabled=busy||!qpdfAvailable;
  $("protectRun").disabled=busy||!qpdfAvailable||!n||!$("protectPassword").value||!$("protectConfirm").value;
  $("protectCancel").disabled=!protectController||protectController.signal.aborted;
}
async function runProtection(){
  if(!qpdfAvailable||busy||!protectionPages().length)return;
  let password;
  try{password=passwordOK($("protectPassword").value,$("protectConfirm").value);}
  catch(e){$("protectResult").textContent=e.message;return;}
  if(!approveNumbering()){clearPasswords();refreshProtection();return;}
  const pages=[...protectionPages()];
  protectController=new AbortController();setBusy(true);clearDownloads();if($("protectScope").value==="selection")resultSelection=selectionKey();clearPasswords();
  const result=$("protectResult"),signal=protectController.signal;
  let bytes;
  try{
    result.textContent="Preparando PDF para cifrar…";
    const doc=await composed(pages,$("numberPages").checked);bytes=await metadataForExport(doc).save();
    if(signal.aborted)throw Error("Cifrado cancelado.");
    result.textContent="Cifrando y verificando AES-256…";
    const {protectPDF}=await import("./security.mjs"),output=await protectPDF(bytes,password,password,signal);
    if(signal.aborted)throw Error("Cifrado cancelado.");
    download(output,"Libellus_protegido.pdf");result.textContent="PDF cifrado AES-256 verificado. La contraseña no se guarda.";
    status("PDF protegido preparado.","success");
  }catch(e){result.textContent=e.message;status(e.message);}
  finally{if(bytes)bytes.fill(0);password="";clearPasswords();protectController=null;setBusy(false);}
}
function refresh(){
  if(resultSelection!==null&&resultSelection!==selectionKey()){const hadOutput=!!urls.length;clearDownloads();if(hadOutput)status("La selección ha cambiado. Genera de nuevo el resultado.");}
  const n=model.pages.length,k=model.selected.size;
  $("counts").textContent=n+" páginas · "+sources.size+" documento(s) de origen";
  $("selectionCount").textContent=k+" seleccionadas";
  $("sourceDetails").hidden=!sources.size;$("sourceSummary").textContent="Documentos de origen ("+sources.size+")";
  const used=new Map();for(const p of model.pages)used.set(p.source,(used.get(p.source)||0)+1);
  $("sources").replaceChildren(...[...sources].map(([id,s])=>element("div",s.name+" · "+s.doc.getPageCount()+" originales · "+(used.get(id)||0)+" en el documento","source")));
  for(const id of ["all","none","invert","selectOdd","selectEven","selectRange","range","reverse","blank","exportAll","bookletExport","paper","signature","margin","gutter","back","marks","thumbSize","scanBlanks"])$(id).disabled=busy||!n;
  for(const id of ["left","right","halfTurn","duplicate","delete","up","down","position","move","exportSelected","keepSelected","reverseSelected"])$(id).disabled=busy||!k;
  $("keepSelected").disabled=busy||!k||k===n;$("reverseSelected").disabled=busy||k<2;
  refreshSourceSelect();refreshSplit();refreshInterleave();refreshEdit();refreshNumber();refreshPrinting();refreshConversion();annotationEditor?.refresh();refreshBookmarks();refreshMetadata();refreshOCR();refreshProtection();
  $("undo").disabled=busy||!model.past.length;$("redo").disabled=busy||!model.future.length;
  $("editor").hidden=!n&&!model.past.length&&!model.future.length;
  $("files").disabled=busy;$("insertAfter").disabled=busy;$("reset").disabled=busy||(!sources.size&&!n&&!model.past.length&&!model.future.length);
  const max=Math.max(1,Math.ceil(n/WINDOW));offset=Math.min(offset,(max-1)*WINDOW);
  $("window").max=max;$("window").value=Math.floor(offset/WINDOW)+1;$("windows").textContent=max;
  $("prev").disabled=busy||offset===0;$("next").disabled=busy||offset+WINDOW>=n;$("window").disabled=busy||max===1;$("navigation").hidden=max===1;
  $("position").max=Math.max(1,n-k+1);
  for(const card of $("pages").querySelectorAll(".page-card")){const chosen=model.selected.has(card.dataset.id);card.classList.toggle("selected",chosen);card.querySelector("input").checked=chosen;card.querySelector("input").disabled=busy;card.querySelector(".handle").disabled=busy;card.querySelector(".thumbnail").disabled=busy;}
  syncWorkspaceLayout();syncSegments();
}
function pruneResources(){
  const usage=model.resourceUsage(),retired=[];
  for(const [id,source] of sources)if(!usage.sources.has(id)){sources.delete(id);retired.push(source);}
  const draft=annotationEditor?.assetId();
  for(const id of annotationImages.keys())if(id!==draft&&!usage.images.has(id))annotationImages.delete(id);
  if(retired.length){
    // Cancelled render/audit jobs may still hold a PDF.js document. Destroy
    // it after those jobs have finished, not while their canvas is active.
    const queued=[renderQueue.catch(()=>{}),auditQueue.catch(()=>{})];
    cleanupQueue=cleanupQueue.catch(()=>{}).then(async()=>{
      await Promise.all(queued);
      for(const s of retired)if(s.render){try{await (await s.render).destroy();}catch{}}
    });
  }
}
function afterChange(changed,focus=false){if(!changed){refresh();return;}clearDownloads();invalidateVisuals();pruneResources();$("frontCount").value="";if(focus&&model.selected.size){const i=model.pages.findIndex(p=>model.selected.has(p.id));if(i>=0)offset=Math.floor(i/WINDOW)*WINDOW;}paintPages();scheduleAudit();}
function choose(id){if(busy)return;model.toggle(id);refresh();}
function sourceName(p){return p.source===null?"Página en blanco":sources.get(p.source)?.name+" · p. "+(p.index+1);}
function dimensions(p){const g=p.source===null?{width:p.width,height:p.height}:geometry(sources.get(p.source).doc.getPage(p.index)),base=p.turn%180?[g.height,g.width]:[g.width,g.height];return editedDimensions(...base,p.ops); }
async function renderSource(s){if(!s.render)s.render=(async()=>{const r=await renderer();return r.openRendered(await s.file.arrayBuffer());})().catch(e=>{s.render=null;throw e;});return s.render;}
function rotateCanvas(original,turn){if(!turn)return original;const c=document.createElement("canvas"),swap=turn%180!==0;c.width=swap?original.height:original.width;c.height=swap?original.width:original.height;const ctx=c.getContext("2d");ctx.translate(c.width/2,c.height/2);ctx.rotate(turn*Math.PI/180);ctx.drawImage(original,-original.width/2,-original.height/2);original.width=original.height=1;return c;}
function disposeCards(){for(const c of $("pages").querySelectorAll("canvas"))c.width=c.height=1;$("pages").replaceChildren();}
function paintPages(){
  const epoch=++renderEpoch;disposeCards();refresh();
  const targets=[];
  for(const [i,p] of model.pages.slice(offset,offset+WINDOW).entries()){
    const card=element("article",undefined,"page-card");card.dataset.id=p.id;
    const top=element("div",undefined,"page-top"),lab=element("label"),check=element("input");check.type="checkbox";check.setAttribute("aria-label","Seleccionar página "+(offset+i+1));check.onchange=()=>choose(p.id);lab.append(check,document.createTextNode(String(offset+i+1)));const handle=element("button","⠿","handle");handle.type="button";handle.setAttribute("aria-label","Arrastrar página "+(offset+i+1));handle.onpointerdown=e=>startDrag(e,p.id,handle);top.append(lab,handle);
    const thumb=element("button",p.source===null?"Blanco":"…","thumbnail");thumb.type="button";thumb.setAttribute("aria-label","Seleccionar página "+(offset+i+1)+" (miniatura)");let w=3,h=4;try{[w,h]=dimensions(p);}catch{}thumb.style.aspectRatio=String(w/h);thumb.onclick=()=>choose(p.id);
    const caption=element("div",sourceName(p)+(p.ops?.length?" · editada":""),"page-source");caption.title=caption.textContent;card.append(top,thumb,caption);$("pages").append(card);if(p.source!==null||p.ops?.length)targets.push({p,thumb});
  }
  refresh();
  renderQueue=renderQueue.catch(()=>{}).then(async()=>{
    if(epoch!==renderEpoch)return;
    for(const {p,thumb} of targets){
      if(epoch!==renderEpoch)return;
      try{const r=await renderer();let canvas;
        if(p.ops?.length)canvas=await renderPreviewDoc(await composed([p]),0,320);
        else{const doc=await renderSource(sources.get(p.source)),original=await r.renderCanvas(doc,p.index,320);canvas=rotateCanvas(original,p.turn);}
        if(epoch!==renderEpoch){r.disposeCanvas(canvas);return;}
        thumb.replaceChildren(canvas);thumb.dataset.rendered="true";
      }catch{if(epoch===renderEpoch)thumb.textContent="Sin vista previa";}
    }
  });
}
function clearDrop(){for(const c of $("pages").querySelectorAll(".drop-before,.drop-after"))c.classList.remove("drop-before","drop-after");}
function startDrag(e,id,handle){
  if(busy||e.button!==0||drag)return;e.preventDefault();
  const ids=model.selected.has(id)?new Set(model.selected):new Set([id]);
  drag={id,ids,pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false,target:null,after:false,handle};
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove=ev=>{
    if(!drag||ev.pointerId!==drag.pointer)return;
    if(Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<6&&!drag.moved)return;drag.moved=true;
    clearDrop();const card=document.elementFromPoint(ev.clientX,ev.clientY)?.closest(".page-card");
    drag.target=card&&!drag.ids.has(card.dataset.id)?card.dataset.id:null;
    if(drag.target){const b=card.getBoundingClientRect();drag.after=ev.clientX>b.left+b.width/2;card.classList.add(drag.after?"drop-after":"drop-before");}
  };
  const finish=ev=>{if(!drag||ev.pointerId!==drag.pointer)return;const d=drag;drag=null;clearDrop();handle.onpointermove=handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=null;
    if(ev.type==="pointerup"&&d.moved&&d.target&&!busy)afterChange(model.moveBefore(d.target,d.after,d.ids),true);
  };
  handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=finish;
}
// An encrypted object stream can fail strict pdf-lib parsing before the
// trailer's Encrypt entry is inspected. On rejection only, ask the
// independent renderer whether it requires a password. Never accept a file
// rejected by the strict parser, even if the renderer can recover it.
async function rejectedImportMessage(source,error){
  const encrypted="PDF cifrado: abre una copia autorizada sin contraseña antes de importarla.";
  if(error?.name==="EncryptedPDFError"||/encrypted/i.test(String(error?.message)))return encrypted;
  let probe;
  try{
    const r=await renderer();
    probe=await r.openRendered(await source.arrayBuffer());
  }catch(e){
    if(e?.name==="PasswordException")return encrypted;
  }finally{
    if(probe)try{await probe.destroy();}catch{}
  }
  return "PDF ilegible o con estructura dañada: "+(error?.message||"No se pudo analizar el archivo.");
}
async function add(files){
  if(busy||!files.length)return;setBusy(true);const added=[],errors=[];let limited=0,pending=0,totalBytes=[...sources.values()].reduce((sum,s)=>sum+s.file.size,0);
  const maxFile=100*1024*1024,maxTotal=200*1024*1024;
  try{
    for(const [i,file] of files.entries()){
      status("Importando "+(i+1)+"/"+files.length+"…","progress");
      try{
        if(file.size>maxFile)throw Error("El archivo supera 100 MiB.");
        if(sources.size>=100)throw Error("Máximo 100 documentos de origen por sesión.");
        if(totalBytes+file.size>maxTotal)throw Error("Límite de 200 MiB de documentos abiertos, incluido el historial. Cierra los documentos para liberar memoria.");
        let source=file;
        if(/\.(?:jpg|jpeg|png|webp)$/i.test(file.name)||["image/jpeg","image/png","image/webp"].includes(file.type)){
          const c=await conversion(),r=await c.imageToPDF(window.PDFLib,file,imageImportOptions());
          if(r.limited)limited++;source=new File([r.bytes],file.name+".pdf",{type:"application/pdf"});
        }
        if(source.size>maxFile||totalBytes+source.size>maxTotal)throw Error("El documento convertido supera el límite de importación.");
        let doc;try{
          // Avoid silently discarding malformed objects or changing Info
          // while reading an original. A rejected file does not enter history.
          doc=await window.PDFLib.PDFDocument.load(await source.arrayBuffer(),{throwOnInvalidObject:true,updateMetadata:false});
        }catch(e){throw Error(await rejectedImportMessage(source,e));}
        if(!doc.getPageCount())throw Error("PDF vacío.");
        if(model.pages.length+pending+doc.getPageCount()>MAX_WORKSPACE_PAGES)throw Error("Máximo "+MAX_WORKSPACE_PAGES+" páginas abiertas.");
        // Reject malformed page geometry at import, not after changing the workspace.
        for(const p of doc.getPages())geometry(p);
        const id="s"+(++sourceId);sources.set(id,{doc,file:source,name:file.name,render:null});added.push({source:id,count:doc.getPageCount()});pending+=doc.getPageCount();totalBytes+=source.size;
      }catch(e){errors.push(file.name+": "+e.message);}
    }
    if(added.length)afterChange(model.insert(added,$("insertAfter").checked),true);
    status((added.length?added.length+" documentos o imágenes añadidos. ":"")+(limited?limited+" imágenes reducidas para limitar memoria. ":"")+errors.join(" · "),errors.length||limited?"notice":"success");
  }finally{setBusy(false);}
  if(added.length&&$("annotationPanel").open&&!$("workspace").hidden&&!$("annotationPanel").classList.contains("inactive-tool"))void annotationEditor?.openSelected();
}
async function reset(){
  if(busy)return;if((sources.size||model.pages.length||model.past.length||model.future.length)&&!confirm("¿Cerrar todos los documentos y descartar el historial?"))return;
  setBusy(true);++renderEpoch;++auditEpoch;invalidateVisuals();disposeCards();await Promise.all([renderQueue.catch(()=>{}),auditQueue.catch(()=>{}),cleanupQueue.catch(()=>{})]);
  for(const s of sources.values())if(s.render){try{await (await s.render).destroy();}catch{}}
  annotationEditor?.reset();annotationImages=new Map();sources=new Map();model=new Workspace();offset=0;audit=null;bookmarkId=null;bookmarkLoaded=null;resetMetadata();clearPasswords();$("ocrResult").textContent="";$("ocrProgress").hidden=true;$("numberPages").checked=false;$("frontCount").value="";$("splitIntervals").value="";clearDownloads();status("Espacio de trabajo vacío.","success");setBusy(false);paintPages();
}
function edit(fn,focus=false){if(busy)return;try{afterChange(fn(),focus);}catch(e){status(e.message);}}
const TOOLS=Object.freeze({
  organize:{title:"Organizar y unir PDF",hint:"",pages:true,organizer:true},
  extract:{title:"Extraer páginas",hint:"",pages:true},
  split:{title:"Dividir PDF",hint:"",panel:"splitPanel",direct:true},
  interleave:{title:"Intercalar escaneos",hint:"",panel:"interleavePanel",pages:true},
  booklet:{title:"Imposición e impresión",hint:"",panel:"bookletPanel",direct:true},
  crop:{title:"Recortar márgenes",hint:"",panel:"editPanel",edit:"crop"},
  resize:{title:"Redimensionar páginas",hint:"",panel:"editPanel",edit:"resize"},
  watermark:{title:"Marca de agua",hint:"",panel:"editPanel",edit:"watermark"},
  number:{title:"Numerar páginas",hint:"",panel:"numberPanel"},
  annotate:{title:"Editor visual",hint:"",panel:"annotationPanel"},
  ocr:{title:"OCR local",hint:"",panel:"ocrPanel",direct:true},
  metadata:{title:"Metadatos",hint:"",panel:"metadataPanel"},
  bookmarks:{title:"Marcadores",hint:"",panel:"bookmarkPanel"},
  protect:{title:"Proteger PDF",hint:"",panel:"securityPanel",direct:true},
  imagepdf:{title:"Imágenes a PDF",hint:"Elige el papel antes de añadir imágenes.",pages:true,organizer:true},
  pdfimages:{title:"PDF a imágenes",hint:"",panel:"conversionPanel",kind:"images",direct:true},
  compress:{title:"Comprimir PDF",hint:"",panel:"conversionPanel",kind:"compress",direct:true},
  grayscale:{title:"Escala de grises",hint:"",panel:"conversionPanel",kind:"gray",direct:true},
  extracttext:{title:"Extraer texto",hint:"",panel:"conversionPanel",kind:"text",direct:true},
  extractimages:{title:"Extraer imágenes",hint:"",panel:"conversionPanel",kind:"embedded",direct:true}
});
let activeTool="organize",combined=false;
const toolPanels=["bookmarkPanel","annotationPanel","editPanel","numberPanel","interleavePanel","splitPanel","bookletPanel","conversionPanel","ocrPanel","metadataPanel","securityPanel"];
const scopedControls={editPanel:"editScope",conversionPanel:"convertScope",ocrPanel:"ocrScope",securityPanel:"protectScope",interleavePanel:"interleaveScope"};
function syncWorkspaceLayout(resetPanels=false){
  const t=TOOLS[activeTool],workspace=$("workspace"),organizing=combined||t.organizer;
  workspace.dataset.layout=combined?"complete":"focused";workspace.dataset.activeTool=activeTool;workspace.dataset.hasDocuments=String(model.pages.length>0);
  $("workspaceTitle").textContent=t.title;$("workspaceHint").textContent=combined?"":t.hint;$("workspaceHint").hidden=!$("workspaceHint").textContent;
  $("layoutToggle").textContent=combined?"Vista simplificada":"Vista completa";$("layoutToggle").setAttribute("aria-pressed",String(combined));$("layoutToggle").disabled=busy;
  for(const id of toolPanels){
    const panel=$(id);panel.classList.add("tool-panel");panel.classList.toggle("current-tool",id===t.panel);
    // Keep unavailable encryption hidden even in the full workspace.
    const visible=(combined||id===t.panel)&&(id!=="securityPanel"||qpdfAvailable);
    panel.classList.toggle("inactive-tool",!visible);
    if(resetPanels)panel.open=id===t.panel&&visible;
  }
  $("toolSettings").hidden=!combined&&!t.panel;
  $("organizerActions").hidden=!organizing;$("goOrganizer").hidden=organizing;$("goOrganizer").disabled=busy;
  $("normalExport").hidden=activeTool==="protect"||!combined&&t.direct===true;
  $("exportAll").hidden=!combined&&(t.direct||activeTool==="extract");
  $("exportSelected").hidden=!combined&&activeTool!=="organize"&&activeTool!=="extract";
  $("exportSelected").classList.toggle("primary",!combined&&activeTool==="extract");
  $("saveHeading").textContent=activeTool==="extract"&&!combined?"Guardar selección":"Guardar resultado";
  $("exportAll").textContent=!combined&&activeTool==="number"?"Guardar PDF numerado":"Guardar PDF";
  if(!combined&&activeTool==="number"&&!$("numberPages").checked)$("exportAll").disabled=true;
  $("saveHint").textContent=t.edit&&!combined?"Se guardan los cambios que hayas aplicado; la vista previa no modifica el documento.":!combined&&activeTool==="interleave"?"Aplica el intercalado antes de guardar.":"";
  $("saveHint").hidden=!$("saveHint").textContent;
  $("dropTitle").textContent=activeTool==="imagepdf"?"Añadir imágenes":activeTool==="interleave"?"Añadir anversos y reversos":"Añadir PDF o imágenes";
  $("dropHint").textContent=sources.size?"Añadir más archivos":"Selecciona o arrastra archivos";
  if(resetPanels){
    $("pageSelectionPanel").open=combined||!!t.pages;
    $("selectionAdvanced").open=combined;$("organizerAdvanced").open=combined;
    $("printAdvanced").open=combined;$("ocrAdvanced").open=combined;
    $("imageImportPanel").open=activeTool==="imagepdf";
  }
  $("pageSelectionPanel").hidden=$("editor").hidden;
  $("pageSelectionSummary").textContent=(organizing?"Organizar páginas":"Ver y seleccionar páginas")+" · "+model.pages.length+" páginas · "+model.selected.size+" seleccionadas";
  $("workspaceHistory").hidden=(!model.past.length&&!model.future.length)||!combined&&activeTool==="annotate";
  const scope=scopedControls[t.panel];if(resetPanels&&!combined&&scope&&$(scope).value==="selection")$("pageSelectionPanel").open=true;
  const normal=combined||!t.direct,numberApplies=normal||["split","booklet","protect","pdfimages","compress","grayscale","extracttext","extractimages"].includes(activeTool),
    metaApplies=normal||["split","ocr","protect"].includes(activeTool);
  const number=numberApplies&&$("numberPages").checked,meta=metaApplies&&$("metaMode").value!=="default";
  $("exportSettings").hidden=!model.pages.length||(!numberApplies&&!metaApplies);
  $("goNumber").hidden=!numberApplies||activeTool==="number";$("goMetadata").hidden=!metaApplies||activeTool==="metadata";
  $("goNumber").disabled=$("goMetadata").disabled=busy;
  const settings=[];if(number)settings.push("Numeración activada");if(meta)settings.push($("metaMode").value==="strip"?"Metadatos: eliminar":"Metadatos: personalizados");
  $("exportSettingsText").textContent=settings.join(" · ");
  $("resultPlaceholder").hidden=!!$("downloads").children.length;
  $("openWorkspaceNote").hidden=!model.pages.length;
  $("openWorkspaceNote").textContent=model.pages.length+" páginas abiertas. Se conservan las ediciones; las descargas cambian con la herramienta.";
}
let wordModule=null,wordOpening=0;
async function openWord(tool="word"){
  const token=++wordOpening;
  status("");$("home").hidden=true;$("workspace").hidden=true;$("wordWorkspace").hidden=false;$("homeButton").hidden=false;window.scrollTo(0,0);
  try{
    if(!wordModule){const m=await import("./word-ui.mjs");if(token!==wordOpening)return;wordModule=m;m.initWord({activate:()=>{if(busy||model.pages.length||sources.size||model.past.length||model.future.length)throw Error("Cierra los documentos PDF antes de activar el motor Word.");if(!navigator.serviceWorker?.controller)throw Error("La PWA aún no está controlada por su service worker.");const url=new URL(location.href);url.searchParams.set("word","1");url.searchParams.set("wordtool",wordModule.getWordTool());allowUnload=true;location.replace(url);}});}
    wordModule.setWordTool(tool);void wordModule.refreshWordRuntime();
  }catch(e){if(token===wordOpening)$("wordStatus").textContent="No se pudo abrir la herramienta: "+e.message;}
}
function openTool(tool){
  if(["word","wordpdf","wordpage","wordtables","wordnumber"].includes(tool)){if(!busy)void openWord(tool);return;}
  if(busy||!Object.hasOwn(TOOLS,tool)||tool==="protect"&&!qpdfAvailable)return;
  clearPasswords();annotationEditor?.exitExpanded();setPrintExpanded(false);
  // Result links belong to the tool that generated them. In particular, never
  // present a previous plaintext export as the result of the protection tool.
  if(activeTool!==tool){clearDownloads();status("");}
  activeTool=tool;const t=TOOLS[tool];
  $("home").hidden=true;$("workspace").hidden=false;$("homeButton").hidden=false;
  if(t.edit)$("editKind").value=t.edit;if(t.kind)$("convertKind").value=t.kind;
  syncWorkspaceLayout(true);refresh();window.scrollTo(0,0);
  if(tool==="annotate"&&model.pages.length&&!busy)void annotationEditor?.openSelected();
}
async function exportFiles(kind){
  if(busy)return;const pages=kind==="selected"?model.chosen():[...model.pages];if(!pages.length){status("Selecciona páginas primero.");return;}
  if(!approveNumbering())return;
  setBusy(true);clearDownloads();if(kind==="selected")resultSelection=selectionKey();
  try{
    if(kind==="split"){
      const {parts,omitted,names}=splitSettings(pages);if(parts.length>100)throw Error("Máximo 100 archivos por operación. Aumenta el tamaño de cada parte.");
      if(omitted&&!confirm("Los intervalos excluyen "+omitted+(omitted===1?" página":" páginas")+" del documento. ¿Exportar solo los intervalos indicados?")){status("División cancelada.");return;}
      for(const [i,part] of parts.entries()){status("Preparando "+(i+1)+"/"+parts.length+"…","progress");const doc=await composed(part,$("numberPages").checked);download(await metadataForExport(doc).save(),names[i]);}
    }else{
      if(kind==="booklet"){
        const {opts,assembled}=await printInput();
        for(const f of await generate(window.PDFLib,[assembled],opts))download(f.bytes,"Libellus_"+f.suffix+".pdf");
      }else{const doc=await composed(pages,$("numberPages").checked);download(await metadataForExport(doc).save(),kind==="selected"?"Libellus_seleccion.pdf":"Libellus_organizado.pdf");}
    }
    status("PDF preparados.","success");
  }catch(e){status((urls.length?"Exportación parcial: ":"No se pudo exportar: ")+e.message);}finally{setBusy(false);}
}
for(const button of document.querySelectorAll("[data-tool]"))button.onclick=()=>openTool(button.dataset.tool);
$("homeButton").onclick=()=>{if(busy)return;status("");++wordOpening;wordModule?.closeWord();$("wordWorkspace").hidden=true;clearPasswords();annotationEditor?.exitExpanded();setPrintExpanded(false);$("workspace").hidden=true;$("home").hidden=false;$("homeButton").hidden=true;};
$("layoutToggle").onclick=()=>{if(busy)return;annotationEditor?.exitExpanded();setPrintExpanded(false);combined=!combined;if(!combined){const t=TOOLS[activeTool];if(t.edit)$("editKind").value=t.edit;if(t.kind)$("convertKind").value=t.kind;clearPasswords();invalidateVisuals();}syncWorkspaceLayout(true);refresh();};
$("goOrganizer").onclick=()=>openTool("organize");
$("goNumber").onclick=()=>openTool("number");$("goMetadata").onclick=()=>openTool("metadata");
for(const id of Object.values(scopedControls))$(id).addEventListener("change",()=>{if($(id).value==="selection")$("pageSelectionPanel").open=true;else if(!combined&&!TOOLS[activeTool].pages&&scopedControls[TOOLS[activeTool].panel]===id)$("pageSelectionPanel").open=false;});
$("search").oninput=()=>{const q=$("search").value.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").trim();let count=0;for(const b of document.querySelectorAll("[data-tool]")){b.hidden=!b.dataset.search.includes(q);if(b.dataset.tool==="protect"&&!qpdfAvailable)b.hidden=true;if(!b.hidden)count++;}$("noTools").hidden=!!count;};
$("files").onchange=e=>{const files=Array.from(e.target.files);e.target.value="";void add(files);};$("drop").ondragover=e=>e.preventDefault();$("drop").ondrop=e=>{e.preventDefault();void add(Array.from(e.dataTransfer.files));};
$("reset").onclick=()=>void reset();
$("all").onclick=()=>{model.all();refresh();};$("none").onclick=()=>{model.none();refresh();};$("invert").onclick=()=>{model.select(model.pages.filter(p=>!model.selected.has(p.id)).map(p=>p.id));refresh();};
$("selectOdd").onclick=()=>{model.selectParity("odd");refresh();};
$("selectEven").onclick=()=>{model.selectParity("even");refresh();};
$("selectSource").onchange=()=>{const value=$("selectSource").value;if(value)model.selectSource(value==="@blank"?null:value);refresh();};
$("keepSelected").onclick=()=>edit(()=>model.keepSelected(),true);
$("reverseSelected").onclick=()=>edit(()=>model.reverseSelected(),true);
$("halfTurn").onclick=()=>edit(()=>model.rotate(180));
$("interleaveScope").onchange=()=>{$("frontCount").value="";refreshInterleave();};
$("frontCount").oninput=()=>refreshInterleave();
for(const id of ["reverseBacks","rotateBacks"])$(id).onchange=()=>refreshInterleave();
$("applyInterleave").onclick=()=>{if(busy)return;try{const {frontCount,options}=interleaveSettings(),changed=model.interleave(frontCount,options);afterChange(changed,true);status(changed?"Intercalado aplicado. Comprueba las miniaturas; puedes deshacerlo.":"Las páginas ya están en ese orden.","success");}catch(e){status(e.message);}};
$("selectRange").onclick=()=>{try{model.select(selection($("range").value,model.pages.length).map(i=>model.pages[i].id));refresh();}catch(e){status(e.message);}};
$("undo").onclick=()=>edit(()=>model.undo(),true);$("redo").onclick=()=>edit(()=>model.redo(),true);
$("left").onclick=()=>edit(()=>model.rotate(-90));$("right").onclick=()=>edit(()=>model.rotate(90));$("duplicate").onclick=()=>edit(()=>model.duplicate(),true);$("delete").onclick=()=>edit(()=>model.remove());$("reverse").onclick=()=>edit(()=>model.reverse(),true);
$("blank").onclick=()=>edit(()=>{const last=model.chosen().at(-1)||model.pages.at(-1),d=last?dimensions(last):[595.28,841.89];return model.blank(...d);},true);
$("up").onclick=()=>edit(()=>model.step(-1),true);$("down").onclick=()=>edit(()=>model.step(1),true);$("move").onclick=()=>edit(()=>model.moveTo(Number($("position").value)),true);
$("prev").onclick=()=>{offset=Math.max(0,offset-WINDOW);paintPages();};$("next").onclick=()=>{offset+=WINDOW;paintPages();};$("window").onchange=()=>{offset=(Math.max(1,Math.min(Number($("window").max),Math.floor(Number($("window").value)||1)))-1)*WINDOW;paintPages();};
$("thumbSize").onchange=()=>{appearance.size=$("thumbSize").value;applyAppearance();};
$("exportAll").onclick=()=>void exportFiles("all");$("exportSelected").onclick=()=>void exportFiles("selected");$("splitExport").onclick=()=>void exportFiles("split");$("bookletExport").onclick=()=>void exportFiles("booklet");for(const id of ["paper","signature","margin","gutter","back","marks","splitSize","splitMode","printMode","printInput","printCut","printRTL","printManual","printReverse","printSeparate","printCreep","proofCount"])$(id).onchange=()=>{clearDownloads();clearPrintPreview();refresh();};$("splitIntervals").oninput=()=>{clearDownloads();refreshSplit();};
$("bookmarkPage").onchange=()=>{const p=model.pages[Number($("bookmarkPage").value)-1];if(p){bookmarkId=p.id;bookmarkLoaded=null;}refreshBookmarks();};
$("bookmarkSelected").onclick=()=>{const p=model.chosen()[0];if(p){bookmarkId=p.id;bookmarkLoaded=null;refreshBookmarks();}};
$("bookmarkSave").onclick=()=>edit(()=>model.setBookmark(bookmarkId,bookmarkTitle($("bookmarkTitle").value)));
$("bookmarkRemove").onclick=()=>edit(()=>model.setBookmark(bookmarkId,""));
$("metaSource").onchange=()=>void loadMetadata();
$("metaCopy").onclick=()=>{if(!metaSnapshot)return;for(const k of ["Title","Author","Subject","Keywords"])$("meta"+k).value=(metaSnapshot.values[k]||"").slice(0,1000);$("metaMode").value="edit";clearDownloads();refresh();};
$("metaMode").onchange=()=>{clearDownloads();refresh();};
for(const k of ["Title","Author","Subject","Keywords"])$("meta"+k).oninput=clearDownloads;
for(const id of ["protectPassword","protectConfirm"])$(id).oninput=()=>{clearDownloads();refreshProtection();};
$("protectScope").onchange=()=>{clearDownloads();refreshProtection();};
$("protectRun").onclick=()=>void runProtection();
$("protectCancel").onclick=()=>{protectController?.abort();refreshProtection();};
$("securityPanel").addEventListener("toggle",()=>{if(!$("securityPanel").open){clearPasswords();refreshProtection();}});
$("ocrRun").onclick=()=>void runOCR();$("ocrCancel").onclick=()=>{ocrController?.abort();refreshOCR();};
for(const el of $("ocrPanel").querySelectorAll("select,input"))el.onchange=()=>{clearDownloads();$("ocrResult").textContent="";$("ocrProgress").hidden=true;refreshOCR();};
$("convertRun").onclick=()=>void convertDocument();
for(const e of $("conversionPanel").querySelectorAll("input,select"))e.addEventListener("change",()=>{clearDownloads();refreshConversion();});
$("imagePaper").onchange=refreshConversion;
$("editPreview").onclick=()=>void previewEdit();$("applyEdit").onclick=()=>void applyEdit();
$("clearEdits").onclick=()=>{if(busy)return;const targets=editTargets().filter(p=>p.ops?.length);if(targets.length&&confirm("¿Restaurar todas las ediciones registradas de "+targets.length+" páginas, incluidas las anotaciones y los giros posteriores a una edición? Puedes deshacer esta acción."))edit(()=>model.clearEdits(new Set(targets.map(p=>p.id))));};
$("editKind").onchange=$("editScope").onchange=()=>{invalidateVisuals();refreshEdit();};
for(const el of $("editPanel").querySelectorAll("input,select"))if(!["editKind","editScope"].includes(el.id))el.addEventListener("input",refreshEdit);
for(const handle of $("cropRect").querySelectorAll(".crop-handle")){
  handle.onpointerdown=e=>{
    if(busy||!editPreviewPage||e.button!==0)return;e.preventDefault();handle.setPointerCapture(e.pointerId);
    const edge=handle.dataset.edge,id="crop"+edge[0].toUpperCase()+edge.slice(1),other={left:"cropRight",right:"cropLeft",top:"cropBottom",bottom:"cropTop"}[edge],vertical=edge==="top"||edge==="bottom",dim=editPreviewPage.dims[vertical?1:0];
    handle.onpointermove=ev=>{
      if(!handle.hasPointerCapture(ev.pointerId))return;const b=$("editBefore").getBoundingClientRect();
      let fraction=vertical?(ev.clientY-b.top)/b.height:(ev.clientX-b.left)/b.width;if(edge==="right"||edge==="bottom")fraction=1-fraction;
      const max=Math.max(0,dim/MM-5-Number($(other).value||0));$(id).value=String(Math.min(Math.floor(max*2)/2,Math.max(0,Math.round(fraction*dim/MM*2)/2)));refreshEdit();
    };
    const stop=()=>{handle.onpointermove=null;};handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=stop;
  };
}
$("numberPreview").onclick=()=>void previewNumber();
$("offerNumbers").onclick=()=>{$("numberPages").checked=true;clearDownloads();clearPrintPreview();refresh();};
for(const id of ["numberPages","skipCover","footerFont"])$(id).onchange=()=>{clearDownloads();clearVisual("numberVisual");$("numberVisual").hidden=true;clearPrintPreview();refresh();};
function usesLocalAnnotationFont(){return [model.pages,...model.past.map(s=>s.pages),...model.future.map(s=>s.pages)].some(pages=>pages.some(p=>p.ops?.some(o=>o.type==="annotation"&&o.kind==="text"&&o.font==="palatino")));}
$("localFont").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file||busy)return;if(usesLocalAnnotationFont()&&localFont){status("La fuente se usa en anotaciones o en su historial. Cierra los documentos para sustituirla.");return;}setBusy(true);
  try{if(file.size>20*1024*1024)throw Error("Fuente demasiado grande.");
    const bytes=new Uint8Array(await file.arrayBuffer()),info=inspectFont(bytes,window.fontkit,true);
    const entry={bytes,name:info.name};let saved=false;try{await storeFont(entry);saved=true;}catch{}
    localFont={...entry,saved};clearDownloads();clearVisual("numberVisual");$("numberVisual").hidden=true;clearPrintPreview();status(saved?"Fuente guardada en este dispositivo.":"Fuente disponible solo durante esta sesión.",saved?"success":"notice");
  }catch(e){status(e.message);}finally{setBusy(false);}
};
$("forgetFont").onclick=async()=>{if(busy)return;if(usesLocalAnnotationFont()){status("La fuente se usa en anotaciones o en su historial. Cierra los documentos antes de eliminarla.");return;}setBusy(true);try{await storeFont(null);localFont=null;clearDownloads();clearVisual("numberVisual");$("numberVisual").hidden=true;clearPrintPreview();status("Fuente eliminada.","success");}catch(e){status(e.message);}finally{setBusy(false);}};
$("printPreview").onclick=()=>void previewPrint();$("printProof").onclick=()=>void specialPrint("proof");$("calibrate").onclick=()=>void specialPrint("calibration");
$("printView").onchange=()=>{if(!busy&&printState){printState.view=$("printView").value;printState.index=0;void paintPrint();}};
$("printPrev").onclick=()=>navigatePrint(printState.index-1);$("printNext").onclick=()=>navigatePrint(printState.index+1);$("printJump").onchange=()=>navigatePrint(Math.floor(Number($("printJump").value)||1)-1);
$("printZoomIn").onclick=()=>changePrintZoom(.25);$("printZoomOut").onclick=()=>changePrintZoom(-.25);$("printZoomReset").onclick=()=>changePrintZoom(0);
$("printExpand").onclick=()=>setPrintExpanded(!$("printPreviewPanel").classList.contains("expanded"));
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&$("printPreviewPanel").classList.contains("expanded"))setPrintExpanded(false);});
let swipeStart=null;
$("printViewport").addEventListener("touchstart",e=>{swipeStart=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});
$("printViewport").addEventListener("touchend",e=>{const start=swipeStart;swipeStart=null;if(!start||!printState||printState.zoom!==1||e.changedTouches.length!==1)return;const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;if(Math.abs(dx)>65&&Math.abs(dx)>1.5*Math.abs(dy))navigatePrint(printState.index+(dx<0?1:-1)*(printState.view==="read"&&printState.opts.rtl?-1:1));},{passive:true});
$("scanBlanks").onclick=()=>void scanBlankPages();
$("printProfile").onchange=()=>{if($("printProfile").value)$("profileName").value=$("printProfile").value;refreshProfiles();};
$("profileSave").onclick=()=>{
  if(busy)return;try{const name=$("profileName").value.trim();if(!name||name.length>60)throw Error("Escribe un nombre de perfil.");
    for(const id of ["margin","gutter","printCreep"])num(id);
    const old=profiles.find(p=>p.name===name);if(old&&!confirm("¿Sustituir el perfil "+name+"?"))return;
    if(!old&&profiles.length>=40)throw Error("Máximo 40 perfiles.");
    saveProfiles([...profiles.filter(p=>p.name!==name),{name,values:Object.fromEntries(PROFILE_FIELDS.map(id=>[id,profileValue(id)]))}],name);status("Perfil guardado.","success");
  }catch(e){status(e.message);}
};
$("profileApply").onclick=()=>{
  if(busy)return;const profile=profiles.find(p=>p.name===$("printProfile").value);if(!profile)return;
  const before=Object.fromEntries(PROFILE_FIELDS.map(id=>[id,profileValue(id)])),set=values=>{for(const id of PROFILE_FIELDS)if(id in values){const e=$(id);if(e.type==="checkbox")e.checked=values[id]===true;else e.value=String(values[id]);}};
  try{set(profile.values);for(const id of ["margin","gutter","printCreep"])num(id);if(!$("paper").value)throw Error("Formato de perfil no válido.");clearDownloads();clearPrintPreview();refresh();status("Perfil aplicado: "+profile.name,"success");}
  catch(e){set(before);refresh();status(e.message);}
};
$("profileDelete").onclick=()=>{if(busy)return;const name=$("printProfile").value;if(name&&confirm("¿Eliminar el perfil "+name+"?"))try{saveProfiles(profiles.filter(p=>p.name!==name));$("profileName").value="";status("Perfil eliminado.","success");}catch(e){status(e.message);}};
$("theme").onclick=()=>{appearance.theme=appearance.theme==="dark"?"light":"dark";applyAppearance();};$("accent").onchange=()=>{Object.assign(appearance,normalizeAccent($("accent").value,appearance.custom));applyAppearance();};$("customAccent").oninput=()=>{Object.assign(appearance,normalizeAccent("custom",$("customAccent").value));applyAppearance();};
document.addEventListener("keydown",e=>{if(busy||$("workspace").hidden||["INPUT","SELECT","TEXTAREA"].includes(e.target?.tagName)||!(e.ctrlKey||e.metaKey))return;if(e.key.toLowerCase()==="z"){e.preventDefault();edit(()=>e.shiftKey?model.redo():model.undo(),true);}});
window.addEventListener("beforeunload",e=>{if(!allowUnload&&(model.pages.length||sources.size||wordModule?.hasWordDocument()||wordModule?.isWordBusy())){e.preventDefault();e.returnValue="";}});
function standalone(){return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;}
$("install").hidden=standalone();window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;});window.addEventListener("appinstalled",()=>{$("install").hidden=true;});
$("install").onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;}else status("En iOS: Compartir → Añadir a pantalla de inicio. En escritorio: menú del navegador.");};
let offlineEpoch=0;
async function checkOffline(){
  const epoch=++offlineEpoch,controller=navigator.serviceWorker?.controller;
  if(!controller){$("offlineStatus").textContent="Preparando recursos sin conexión…";return;}
  const channel=new MessageChannel();
  try{
    const reply=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error("timeout")),6000);
      channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data);};
      controller.postMessage({type:"STUDIO_OFFLINE_STATUS"},[channel.port2]);
    });
    if(epoch!==offlineEpoch)return;
    const match=import.meta.url.includes("/assets/"+reply?.build+"/");
    $("offlineStatus").textContent=reply?.ready&&match?"Sin conexión: todos los recursos guardados":"Sin conexión: recursos incompletos o actualización pendiente";
  }catch{if(epoch===offlineEpoch)$("offlineStatus").textContent="Sin conexión: estado no comprobado";}
  finally{channel.port1.close();}
}
async function storageState(){
  if(!navigator.storage?.persisted||!navigator.storage?.persist)return;
  $("persistStorage").hidden=false;
  try{
    const saved=await navigator.storage.persisted();
    $("persistStorage").disabled=saved;$("persistStorage").textContent=saved?"Almacenamiento persistente":"Conservar almacenamiento";
    $("storageStatus").textContent=saved?"El navegador ha concedido almacenamiento persistente.":"El sistema puede liberar la caché si necesita espacio.";
  }catch{$("storageStatus").textContent="No se pudo comprobar el permiso de almacenamiento.";}
}
$("persistStorage").onclick=async()=>{
  $("persistStorage").disabled=true;
  try{const saved=await navigator.storage.persist();await storageState();if(!saved)$("storageStatus").textContent="El navegador no ha concedido almacenamiento persistente.";}
  catch{$("persistStorage").disabled=false;$("storageStatus").textContent="La persistencia no está disponible en este dispositivo.";}
};
void storageState();
if("serviceWorker"in navigator){
  let reg,reload=false,reloadTimer=null,updated=false,controlled=!!navigator.serviceWorker.controller;
  void checkOffline();
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(reload){clearTimeout(reloadTimer);allowUnload=true;location.reload();return;}if(!controlled){controlled=true;void checkOffline();return;}void checkOffline();updated=true;$("update").textContent="Recargar";status("Nueva versión disponible.","success");});
  navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"}).then(r=>{reg=r;void checkOffline();}).catch(()=>{$("offlineStatus").textContent="No se pudo guardar la PWA sin conexión.";status("No se pudo activar el modo offline.");});
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void checkOffline();});
  $("update").onclick=async()=>{
    if(busy||wordModule?.isWordBusy()||updateInFlight||reload)return;
    updateInFlight=true;$("update").disabled=true;
    try{
      if(!reg)throw Error("Actualización no disponible.");
      if(!updated&&!reg.waiting)await reg.update();
      if(reg.installing)await new Promise((resolve,reject)=>{
        const w=reg.installing;
        const timer=setTimeout(()=>{w.removeEventListener("statechange",done);reject(Error("La instalación sigue en curso. Puedes volver a comprobarla."));},120000);
        function done(){if(["installed","activated","redundant"].includes(w.state)){clearTimeout(timer);w.removeEventListener("statechange",done);resolve();}}
        w.addEventListener("statechange",done);done();
      });
      // A PDF operation may have started while downloading the update.
      if(busy||wordModule?.isWordBusy()){status("Termina la operación actual antes de actualizar.");return;}
      if(updated||reg.waiting){
        if((sources.size||model.pages.length||wordModule?.hasWordDocument())&&!confirm("Actualizar cerrará los documentos abiertos. ¿Continuar?"))return;
        // Freeze editing only after explicit confirmation; don't accept new
        // changes between activation and reload.
        if(updated){setBusy(true);allowUnload=true;location.reload();}
        else{
          const waiting=reg.waiting;if(!waiting){status("La actualización ha cambiado de estado. Comprueba de nuevo.");return;}
          reload=true;setBusy(true);
          reloadTimer=setTimeout(()=>{reload=false;setBusy(false);status("No se pudo completar la actualización. Vuelve a pulsar Actualizar.");},30000);
          try{waiting.postMessage("SKIP_WAITING");}catch(e){clearTimeout(reloadTimer);reload=false;setBusy(false);throw e;}
        }
      }else status("No hay una actualización lista.","success");
    }catch(e){status(e.message);}
    finally{updateInFlight=false;$("update").disabled=busy||reload;}
  };
}else{$("update").hidden=true;$("offlineStatus").textContent="El navegador no admite instalación sin conexión.";} 
annotationEditor=createAnnotationEditor({
  $,
  model:()=>model,
  busy:()=>busy,
  setBusy,
  dimensions,
  composePage:async p=>composed([p]),
  render:async doc=>renderPreviewDoc(doc,0,1250),
  changed:changed=>afterChange(changed),
  status,
  element,
  hasLocalFont:()=>!!localFont,
  releaseUnusedImages:pruneResources,
  async importImage(file){
    const c=await conversion(),asset=await c.loadOverlayImage(file);
    const total=[...annotationImages.values()].reduce((sum,a)=>sum+a.bytes.length,0);
    if(annotationImages.size>=50||total+asset.bytes.length>32*1024*1024)throw Error("Límite de imágenes de anotación: 50 archivos o 32 MiB por sesión. Cierra los documentos para liberar memoria.");
    const id="i"+(++imageSerial);annotationImages.set(id,asset);
    return {id,name:asset.name,limited:asset.limited};
  }
});
document.querySelector('[data-tool="protect"]').hidden=!qpdfAvailable;
initSegments();applyAppearance();refresh();
glass=createStudioGlass($("glassStyle"),{key:KEY+":glass-style"});
void savedFont().then(value=>{if(value&&!localFont){const bytes=new Uint8Array(value.bytes),info=inspectFont(bytes,window.fontkit,true);localFont={bytes,name:info.name,saved:true};refreshNumber();annotationEditor?.refresh();}}).catch(()=>{});

// One-time return to Word after explicitly activating cross-origin isolation.
if(new URLSearchParams(location.search).get("word")==="1"){const url=new URL(location.href);const tool=url.searchParams.get("wordtool")||"word";url.searchParams.delete("word");url.searchParams.delete("wordtool");history.replaceState(null,"",url);void openWord(tool);}
