import {describe,makePlan,generate,renderSides,generateProof,calibration} from "./pdf.mjs";
import {inspectFont,savedFont,storeFont} from "./fonts.mjs";
import {inspectLogical,summarizeNumbering} from "./number-audit.mjs";
import {normalizeAccent,accentPalette} from "./accent.mjs";
const $=id=>document.getElementById(id);
const ids=["mode","input","paper","batch","range","cut","margin","gutter","signature","marks","manual","reverseBacks","rtl","preserveBack","separateSignatures","numberPages","footerFont","skipCover","rotatePages","rotateAngle","creep"];
const state={files:[],urls:[],busy:false,install:null,preview:null,candidates:[],renderer:null,localFont:null,pagella:null,audit:null,auditEpoch:0};
const KEY="libellus:v1:preferences",WINDOW=6,PROFILE_KEY="libellus:v1:print-profiles";
const profileIds=["paper","margin","gutter","marks","manual","reverseBacks","creep"];
const persistentIds=ids.filter(id=>!["rotatePages","rotateAngle","numberPages","range"].includes(id));
let profiles=[];
let accentChoice=normalizeAccent();
function applyAccent(){
  const root=document.documentElement,p=accentPalette(accentChoice.key,accentChoice.custom,root.dataset.theme==="dark");
  root.style.setProperty("--accent",p.accent);root.style.setProperty("--soft",p.soft);root.style.setProperty("--accent-fg",p.button);
  document.querySelector('meta[name="theme-color"]').content=root.dataset.theme==="dark"?"#000000":"#f4f4ef";
  $("accentSelect").value=accentChoice.key;$("accentCustom").value=accentChoice.custom;$("accentCustomRow").hidden=accentChoice.key!=="custom";
  $("accentDot").style.background=p.base;
}
const previewEntries=v=>v.view==="read"?v.reading:v.entries;
const previewWindow=v=>v.view==="read"?1:WINDOW;
function restore(){try{const p=JSON.parse(localStorage.getItem(KEY)||"{}");accentChoice=normalizeAccent(p.accent,p.accentCustom);for(const id of persistentIds){const el=$(id);if(id in p){if(el.type==="checkbox")el.checked=!!p[id];else{const old=el.value;el.value=p[id];if(el.tagName==="SELECT"&&!el.value)el.value=old;}}}document.documentElement.dataset.theme=p.theme==="dark"||p.theme==="light"?p.theme:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");}catch{document.documentElement.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}}
function save(){try{localStorage.setItem(KEY,JSON.stringify({...Object.fromEntries(persistentIds.map(id=>[id,$(id).type==="checkbox"?$(id).checked:$(id).value])),theme:document.documentElement.dataset.theme,accent:accentChoice.key,accentCustom:accentChoice.custom}));}catch{}}
function opts(){for(const id of ["cut","margin","gutter","creep"])if($(id).value===""||!Number.isFinite(Number($(id).value))||Number($(id).value)<Number($(id).min)||Number($(id).value)>Number($(id).max))throw Error("Revisa los valores numéricos de las opciones avanzadas.");return {...Object.fromEntries(ids.map(id=>[id,$(id).type==="checkbox"?$(id).checked:$(id).value])),cut:+$("cut").value,margin:+$("margin").value,gutter:+$("gutter").value,signature:+$("signature").value,creep:+$("creep").value,rotateAngle:+$("rotateAngle").value};}
async function withFont(o){
  if(!o.numberPages)return o;
  if(!window.fontkit)throw Error("No se pudo cargar el motor de fuentes.");
  let bytes;
  if(o.footerFont==="palatino"){
    if(!state.localFont)throw Error("Carga Palatino Linotype Regular o selecciona explícitamente TeX Gyre Pagella.");
    bytes=state.localFont.bytes;
  }else if(o.footerFont==="pagella"){
    if(!state.pagella){const response=await fetch(new URL("./vendor/fonts/texgyrepagella-regular.otf",import.meta.url));if(!response.ok)throw Error("No se pudo cargar TeX Gyre Pagella.");state.pagella=new Uint8Array(await response.arrayBuffer());}
    bytes=state.pagella;
  }else throw Error("Tipografía desconocida.");
  inspectFont(bytes,window.fontkit,o.footerFont==="palatino");
  return {...o,fontBytes:bytes,fontkit:window.fontkit};
}
function status(s){$("info").textContent=s;}
function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
function clearPreview(){setExpanded(false);for(const c of $("previewList").querySelectorAll("canvas"))c.width=c.height=1;state.preview=null;$("previewPanel").hidden=true;$("previewList").replaceChildren();}
function clearDownloads(){for(const u of state.urls)URL.revokeObjectURL(u);state.urls=[];$("result").hidden=true;$("downloads").replaceChildren();}
function clearOutput(){clearDownloads();clearPreview();}
function clearCandidates(){state.candidates=[];$("blankPanel").hidden=true;$("blankList").replaceChildren();}
function clearExclusions(){for(const f of state.files)f.excluded.clear();clearCandidates();}
function infoFor(f){try{const items=describe([f.doc],{...opts(),range:"",rotatePages:"",excluded:[Array.from(f.excluded)]});return f.file.name+" · "+f.doc.getPageCount()+" caras · "+items.length+" págs."+(f.excluded.size?" · "+f.excluded.size+" excluidas":"");}catch{return f.file.name+" · "+f.doc.getPageCount()+" caras";}}
function refresh(){
  const list=$("fileList");list.replaceChildren();
  for(const [i,f] of state.files.entries()){
    const row=el("div",undefined,"file-row");row.append(el("span",infoFor(f)));
    for(const [symbol,delta] of [["↑",-1],["↓",1]]){const b=el("button",symbol);b.type="button";b.setAttribute("aria-label",delta<0?"Subir documento":"Bajar documento");b.disabled=state.busy||i+delta<0||i+delta>=state.files.length;b.onclick=()=>{[state.files[i],state.files[i+delta]]=[state.files[i+delta],state.files[i]];clearCandidates();clearOutput();refresh();void auditNumbering();};row.append(b);}
    const remove=el("button","Quitar");remove.disabled=state.busy;remove.onclick=()=>{const [removed]=state.files.splice(i,1);removed.removed=true;clearCandidates();clearOutput();refresh();void auditNumbering();};row.append(remove);list.append(row);
  }
  for(const id of ["preview","generate","scan"])$(id).disabled=state.busy||!state.files.length;
  $("files").disabled=state.busy;for(const id of ids)$(id).disabled=state.busy;
  const mode=$("mode").value,booklet=mode==="booklet",undo=mode==="unbooklet";
  $("undoHint").hidden=!undo;
  $("numberOptions").hidden=!$("numberPages").checked;
  $("localFontPanel").hidden=$("footerFont").value!=="palatino";
  $("localFontFile").disabled=state.busy;
  $("forgetFont").disabled=state.busy;
  $("forgetFont").hidden=!state.localFont;
  $("fontStatus").textContent=state.localFont?state.localFont.name+(state.localFont.saved?" · guardada en este dispositivo":" · solo en esta sesión"):"No se ha cargado Palatino Linotype.";
  $("input").disabled=state.busy||undo;
  $("signature").disabled=state.busy||(!booklet&&!undo);
  for(const id of ["preserveBack","separateSignatures","manual"])$(id).disabled=state.busy||!booklet;
  $("marks").disabled=state.busy||(!booklet&&mode!=="two");
  $("reverseBacks").disabled=state.busy||!booklet||!$("manual").checked;
  $("gutter").disabled=state.busy||mode==="split"||undo;
  $("creep").disabled=state.busy||!booklet;
  $("rotateAngle").disabled=state.busy||!$("rotatePages").value.trim();
  $("proof").disabled=state.busy||!booklet||!state.files.length;
  for(const id of ["profile","profileName","saveProfile","proofCount","calibrate"])$(id).disabled=state.busy;
  for(const id of ["applyProfile","deleteProfile"])$(id).disabled=state.busy||!$("profile").value;
  $("rtl").disabled=state.busy||mode==="split";

  const excluded=state.files.reduce((n,f)=>n+f.excluded.size,0);
  $("blankSummary").hidden=!excluded;$("blankSummary").textContent=excluded+" página(s) excluida(s) de los originales.";
  $("restoreBlanks").hidden=!excluded;$("restoreBlanks").disabled=state.busy;
  for(const id of ["applyBlanks","cancelBlanks","previewMode","printView","readMode"])$(id).disabled=state.busy;
  const v=state.preview;
  $("readMode").hidden=!v||!v.reading.length;
  $("prev").disabled=state.busy||!v||v.offset===0;
  $("next").disabled=state.busy||!v||v.offset+previewWindow(v)>=previewEntries(v).length;
  if($("previewJump"))$("previewJump").disabled=state.busy;
  $("zoomIn").disabled=state.busy||!v||v.zoom>=2;
  $("zoomOut").disabled=state.busy||!v||v.zoom<=1;
  $("zoomReset").disabled=state.busy||!v||v.zoom===1;
  $("expandPreview").disabled=!v;
  paintNumberAudit();
}
async function add(files){
  if(state.busy||!files.length)return;state.busy=true;state.auditEpoch++;state.audit=null;clearOutput();clearCandidates();refresh();const errors=[];
  try{for(const file of files){try{const bytes=await file.arrayBuffer(),doc=await window.PDFLib.PDFDocument.load(bytes);if(!doc.getPageCount())throw Error("PDF vacío");state.files.push({file,doc,excluded:new Set(),textCache:null});$("numberPages").checked=false;}catch(e){errors.push(file.name+": "+e.message);}}}
  finally{state.busy=false;refresh();status(errors.length?errors.join(" · "):state.files.length+" archivo(s) listos. Comprueba el número de páginas lógicas.");void auditNumbering();}
}
function jobs(o){
  const groups=o.batch==="merge"?[state.files]:state.files.map(f=>[f]);
  const names=new Set();
  return groups.map(files=>{const base=o.batch==="merge"?"Libellus_unido":files[0].file.name.replace(/\.pdf$/i,"")||"Libellus";let name=base,n=2;while(names.has(name.toLocaleLowerCase("es")))name=base+"_"+n++;names.add(name.toLocaleLowerCase("es"));return {name,docs:files.map(f=>f.doc),options:{...o,excluded:files.map(f=>Array.from(f.excluded))}};});
}
function label(p,job){return p?(job.docs.length>1?(p.docIndex+1)+":"+p.label:String(p.label)):"—";}
async function renderer(){if(!state.renderer)state.renderer=import("./renderer.mjs").catch(e=>{state.renderer=null;throw e;});return state.renderer;}
function setPreviewCount(v){
  const length=previewEntries(v).length,step=previewWindow(v),total=Math.ceil(length/step);
  const input=el("input");input.type="number";input.id="previewJump";input.min="1";input.max=String(total);input.value=String(Math.floor(v.offset/step)+1);input.setAttribute("aria-label",v.view==="read"?"Apertura del folleto":"Grupo de caras");
  input.disabled=state.busy;
  input.onchange=()=>{if(state.busy||state.preview!==v)return;const page=Math.max(1,Math.min(total,Math.floor(Number(input.value)||1)));v.offset=(page-1)*step;void paintPreview();};
  $("previewCount").replaceChildren(input,document.createTextNode(" / "+total));
}
function leafLabel(ref,job){return ref===null?"Exterior":ref.item===null?"Blanco añadido":label(ref.item,job);}
async function paintReading(v,root){
  const {job,plan,group,spread,spreadIndex}=v.reading[v.offset];
  const heading=el("div",job.name+" · Cuadernillo "+group.group+" · "+(spreadIndex===0?"Portada":spreadIndex===group.spreads.length-1?"Contraportada":"Apertura "+spreadIndex),"fold-heading");
  const book=el("div",undefined,"fold-spread");root.append(heading,book);
  const targets=[];
  for(const ref of spread){
    const leaf=el("div",undefined,"fold-leaf"),paper=el("div",undefined,"paper");
    leaf.dataset.outside=String(ref===null);paper.style.aspectRatio=String(plan.w/2/plan.h);
    const caption=leafLabel(ref,job);paper.append(el("span",caption,ref?.item?"":"blank"));
    leaf.append(paper,el("small",caption,"page-label"));book.append(leaf);targets.push(paper);
  }
  const faces=[...new Set(spread.filter(Boolean).map(r=>r.face))];
  const r=await renderer(),bytes=await renderSides(window.PDFLib,plan,job.options,faces),doc=await r.openRendered(bytes);
  const rendered=[];
  try{
    for(let i=0;i<faces.length;i++)rendered.push(await r.renderCanvas(doc,i,Math.min(2400,Math.round(1440*v.zoom))));
    for(const [i,ref] of spread.entries()){
      if(ref===null)continue;
      const leaf=r.cropPhysicalHalf(rendered[faces.indexOf(ref.face)],ref.slot);
      targets[i].append(leaf);targets[i].dataset.rendered="true";
    }
  }finally{for(const canvas of rendered)r.disposeCanvas(canvas);await doc.destroy();}
}
async function paintPreview(){
  const v=state.preview;if(!v||state.busy)return;state.busy=true;refresh();
  const root=$("previewList");for(const c of root.querySelectorAll("canvas"))c.width=c.height=1;root.replaceChildren();
  root.classList.toggle("reading",v.view==="read");
  root.style.setProperty("--preview-width",Math.round(v.zoom*100)+"%");
  $("zoomReset").textContent=Math.round(v.zoom*100)+" %";
  setPreviewCount(v);
  for(const [id,type] of [["printView","print"],["previewMode","scheme"],["readMode","read"]])$(id).setAttribute("aria-pressed",String(v.view===type));
  $("previewNote").textContent=v.view==="read"?"Reconstrucción de las mitades de las caras impresas, en orden de lectura. El exterior no se imprime.":v.view==="print"?"Representación del PDF de salida. Los números inferiores identifican las páginas originales.":"Los guiones representan páginas de relleno.";
  if(v.options.manual&&v.options.mode==="booklet")$("previewNote").textContent+=" Se presupone la reinserción correcta del papel; el orden del archivo de reversos puede estar invertido.";
  try{
    if(v.view==="read"){await paintReading(v,root);}
    else{
      const entries=v.entries.slice(v.offset,v.offset+WINDOW),targets=[];
      for(const {job,plan,side} of entries){
        const item=el("div",undefined,"preview-side"),paper=el("div",undefined,"paper");paper.style.aspectRatio=String(plan.w/plan.h);
        for(const p of side.slots)paper.append(el("span",label(p,job),p?"":"blank"));
        item.append(paper,el("small",side.slots.map(p=>label(p,job)).join(" | "),"page-label"),el("small",job.name+" · "+(side.side?"Cuad. "+side.group+" · Hoja "+side.sheet+" · "+side.side:"Página "+side.sheet)));
        root.append(item);targets.push(paper);
      }
      if(v.view==="print"){
        const r=await renderer();
        for(let i=0;i<entries.length;){
          const {job,plan}=entries[i];let end=i+1;while(end<entries.length&&entries[end].job===job)end++;
          const bytes=await renderSides(window.PDFLib,plan,job.options,entries.slice(i,end).map(e=>e.side));
          const doc=await r.openRendered(bytes);
          try{for(let k=i;k<end;k++){const canvas=await r.renderCanvas(doc,k-i,Math.round(720*v.zoom));targets[k].append(canvas);targets[k].dataset.rendered="true";}}
          finally{await doc.destroy();}
          i=end;
        }
      }
    }
    status(v.entries.length+" caras de salida. "+(v.options.input==="auto"?"Verifica la detección del formato de entrada.":""));
  }catch(e){status("No se pudo completar la vista real: "+e.message+". El esquema sigue disponible.");}
  finally{state.busy=false;refresh();}
}
async function showPlan(){
  if(state.busy)return;
  state.busy=true;refresh();
  try{
    const o=await withFont(opts()),entries=[],reading=[],dimensions=new Set(),summary={pages:0,padding:0,sheets:0,groups:0};
    for(const job of jobs(o)){
      const plan=makePlan(job.docs,job.options);
      const fmt=n=>new Intl.NumberFormat("es-ES",{maximumFractionDigits:1}).format(n*25.4/72);
      dimensions.add(fmt(plan.w/plan.sides[0].slots.length)+" × "+fmt(plan.h)+" mm");
      for(const side of plan.sides)entries.push({job,plan,side});
      if(plan.folded){
        summary.pages+=plan.folded.pages;summary.padding+=plan.folded.padding;summary.sheets+=plan.folded.sheets;summary.groups+=plan.folded.groups.length;
        for(const group of plan.folded.groups)for(const [spreadIndex,spread] of group.spreads.entries())reading.push({job,plan,group,spreadIndex,spread});
      }
    }
    state.preview={entries,reading,offset:0,view:"print",options:o,zoom:1};$("previewPanel").hidden=false;
    $("verification").hidden=!reading.length;
    $("verification").textContent="Imposición verificada: "+summary.pages+" páginas en orden · "+summary.padding+" blancos añadidos · "+summary.sheets+" hojas · "+summary.groups+" cuadernillo(s).";
    $("physicalSize").textContent="Tamaño de página final: "+[...dimensions].join(" · ");
    state.busy=false;await paintPreview();
  }catch(e){clearPreview();status(e.message);}
  finally{state.busy=false;refresh();}
}
function setExpanded(on){
  $("previewPanel").classList.toggle("expanded",on);document.body.classList.toggle("preview-expanded",on);
  $("expandPreview").setAttribute("aria-pressed",String(on));$("expandPreview").textContent=on?"Salir":"Pantalla completa";
}
function changeZoom(delta){
  const v=state.preview;if(!v||state.busy)return;const next=delta===0?1:Math.max(1,Math.min(2,v.zoom+delta));
  if(v.zoom===next)return;v.zoom=next;void paintPreview();
}
function navigatePreview(direction){
  const v=state.preview;if(!v||state.busy)return;
  const target=v.offset+direction*previewWindow(v);
  if(target<0||target>=previewEntries(v).length)return;
  v.offset=target;void paintPreview();
}
$("zoomIn").onclick=()=>changeZoom(.25);
$("zoomOut").onclick=()=>changeZoom(-.25);
$("zoomReset").onclick=()=>changeZoom(0);
$("expandPreview").onclick=()=>setExpanded(!$("previewPanel").classList.contains("expanded"));
document.addEventListener("keydown",e=>{
  if(!$("previewPanel").classList.contains("expanded"))return;
  if(e.key==="Escape"){setExpanded(false);e.preventDefault();}
  if(!["INPUT","SELECT","TEXTAREA"].includes(e.target?.tagName)&&["ArrowLeft","ArrowRight"].includes(e.key)){const rtl=state.preview?.view==="read"&&state.preview.options.rtl;navigatePreview((e.key==="ArrowLeft"?-1:1)*(rtl?-1:1));e.preventDefault();}
});
let touch=null;
$("previewViewport").addEventListener("touchstart",e=>{touch=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;},{passive:true});
$("previewViewport").addEventListener("touchend",e=>{
  const start=touch;touch=null;if(!start||state.preview?.zoom!==1||e.changedTouches.length!==1)return;
  const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
  if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.5)navigatePreview((dx<0?1:-1)*(state.preview.options.rtl&&state.preview.view==="read"?-1:1));
},{passive:true});
$("previewViewport").addEventListener("touchcancel",()=>touch=null,{passive:true});
function changeView(view){
  const v=state.preview;if(!v||state.busy||v.view===view||(view==="read"&&!v.reading.length))return;
  v.view=view;v.offset=0;void paintPreview();
}
function paintNumberAudit(){
  const audit=state.audit,box=$("numberAudit"),text=$("numberAuditText");
  box.hidden=!state.files.length||!audit;
  if(!audit)return;
  $("rescanNumbers").disabled=state.busy||audit.pending;
  $("offerNumbers").hidden=audit.pending||audit.status!=="absent"||$("numberPages").checked;
  $("offerNumbers").disabled=state.busy;
  if(audit.pending){text.textContent="Comprobando numeración de páginas…"+(audit.progress?" "+audit.progress:"");return;}
  if(audit.error){text.textContent="No se ha podido comprobar la numeración: "+audit.error;return;}
  const parts=[];
  for(const f of audit.files){
    const s=f.summary,counts=s.present+" con indicios · "+s.absent+" sin indicios · "+s.unknown+" no verificables";
    let label=s.status==="present"?(s.sequential?"Numeración detectada":"Posibles números de página"):s.status==="absent"?"Sin numeración detectable":"Numeración no verificable";
    parts.push((audit.files.length>1?f.name+": ":"")+label+" ("+counts+").");
  }
  if(audit.status==="absent")parts.push("Puedes añadir tu formato 9 | 12.");
  else if(audit.status==="present")parts.push("Se conservan los números originales. Revisa antes de añadir otros.");
  if(audit.status==="unknown"||audit.files.some(f=>f.summary.unknown))parts.push("Los escaneos y números convertidos en imágenes o trazados requieren revisión visual.");
  else if(audit.status==="absent")parts.push("Comprueba los pies en la vista previa; la detección de texto no es OCR.");
  if($("numberPages").checked&&audit.status!=="absent")parts.push("Atención: la numeración nueva puede duplicar un pie existente.");
  text.textContent=parts.join(" ");
}
async function sourceText(f){
  if(!f.textCache)f.textCache=(async()=>{
    const r=await renderer(),doc=await r.openRendered(await f.file.arrayBuffer()),pages=[];
    try{for(let i=0;i<doc.numPages;i++){if(f.removed)break;try{pages.push(await r.inspectTextPage(doc,i));}catch{pages.push(null);}if(state.audit?.pending&&state.files.includes(f)&&(i===0||(i+1)%10===0||i+1===doc.numPages)){state.audit.progress=f.file.name+" · "+(i+1)+"/"+doc.numPages;paintNumberAudit();}}return pages;}
    finally{await doc.destroy();}
  })().catch(e=>{f.textCache=null;throw e;});
  return f.textCache;
}
async function auditNumbering(reload=false){
  const epoch=++state.auditEpoch;
  if(!state.files.length){state.audit=null;paintNumberAudit();return;}
  const files=[...state.files];
  state.audit={pending:true};paintNumberAudit();
  try{
    // Page rotations requested for export do not change whether a source folio exists.
    const options={...opts(),rotatePages:""},reports=[];
    for(const f of files){
      if(epoch!==state.auditEpoch)return;
      if(reload)f.textCache=null;
      try{
        const items=describe([f.doc],{...options,excluded:[Array.from(f.excluded)]});
        const text=await sourceText(f);
        if(epoch!==state.auditEpoch)return;
        reports.push({name:f.file.name,summary:summarizeNumbering(items.map(p=>inspectLogical(text[p.index],p.visual)))});
      }catch{reports.push({name:f.file.name,summary:summarizeNumbering([{status:"unknown"}])});}
    }
    if(epoch!==state.auditEpoch)return;
    const status=reports.some(f=>f.summary.status==="present")?"present":reports.every(f=>f.summary.status==="absent")?"absent":"unknown";
    state.audit={pending:false,status,files:reports};paintNumberAudit();
  }catch(e){if(epoch===state.auditEpoch){state.audit={pending:false,error:e.message};paintNumberAudit();}}
}
$("rescanNumbers").onclick=()=>void auditNumbering(true);
function approveExistingNumbers(){
  if(!$("numberPages").checked||state.audit?.status!=="present")return true;
  return confirm("Se han detectado posibles números de página en el original. Añadir otros puede duplicarlos. ¿Continuar sin borrar los existentes?");
}
$("offerNumbers").onclick=()=>{
  if(state.busy||state.audit?.status!=="absent")return;
  $("numberPages").checked=true;$("numberPages").dispatchEvent(new Event("change"));
  $("numberPages").closest("details").open=true;$("numberOptions").scrollIntoView({block:"nearest"});
};
async function scanBlanks(){
  if(state.busy)return;state.busy=true;clearCandidates();refresh();const candidates=[],errors=[];
  try{
    const o={...opts(),excluded:[]},r=await renderer();
    for(const f of state.files){
      let doc;
      try{
        const items=describe([f.doc],o);doc=await r.openRendered(await f.file.arrayBuffer());
        const groups=new Map();for(const p of items){if(!groups.has(p.index))groups.set(p.index,[]);groups.get(p.index).push(p);}
        let done=0;
        for(const [index,pages] of groups){
          status("Buscando páginas en blanco: "+f.file.name+" · "+(++done)+"/"+groups.size);
          const canvas=await r.renderCanvas(doc,index,1200);
          try{for(const p of pages)if(r.isNearlyBlank(canvas,p.visual))candidates.push({f,label:p.label});}
          finally{r.disposeCanvas(canvas);}
        }
      }catch(e){errors.push(f.file.name+": "+e.message);}
      finally{if(doc)await doc.destroy();}
    }
    state.candidates=candidates;
    for(const c of candidates){const row=el("label",undefined,"blank-row"),input=el("input");input.type="checkbox";input.checked=c.f.excluded.has(c.label);c.check=input;row.append(input,el("span",c.f.file.name+" · página "+c.label));$("blankList").append(row);}
    $("blankPanel").hidden=!candidates.length;
    status((candidates.length?candidates.length+" posibles páginas en blanco. Confirma cuáles excluir.":"No se han detectado páginas en blanco.")+(errors.length?" Avisos: "+errors.join(" · "):""));
  }catch(e){status("No se pudo analizar: "+e.message);}
  finally{state.busy=false;refresh();}
}
function applyBlanks(){
  if(state.busy)return;
  for(const c of state.candidates){if(c.check.checked)c.f.excluded.add(c.label);else c.f.excluded.delete(c.label);}
  clearCandidates();clearOutput();refresh();status("Selección aplicada. Puedes restaurar las páginas originales.");void auditNumbering();
}
function download(bytes,name){const blob=new Blob([bytes],{type:"application/pdf"}),url=URL.createObjectURL(blob);state.urls.push(url);const row=el("div",undefined,"download-row"),a=el("a",name);a.href=url;a.download=name;const view=el("a","Abrir");view.href=url;view.target="_blank";view.rel="noopener";row.append(a,view);$("downloads").append(row);}
$("localFontFile").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file||state.busy)return;
  state.busy=true;refresh();
  try{
    if(file.size>20*1024*1024)throw Error("Fuente demasiado grande.");
    const bytes=new Uint8Array(await file.arrayBuffer()),info=inspectFont(bytes,window.fontkit,true);
    const value={bytes,name:info.name};let saved=false;
    try{await storeFont(value);saved=true;}catch{}
    state.localFont={...value,saved};clearOutput();
    status(saved?"Palatino Linotype disponible sin conexión en este dispositivo.":"Fuente disponible durante esta sesión; no se ha podido guardar.");
  }catch(e){status(e.message);}
  finally{state.busy=false;refresh();}
};
$("forgetFont").onclick=async()=>{
  if(state.busy)return;state.busy=true;refresh();
  try{await storeFont(null);state.localFont=null;clearOutput();status("Fuente eliminada del almacenamiento local.");}catch(e){status("No se pudo olvidar la fuente: "+e.message);}
  finally{state.busy=false;refresh();}
};
function loadProfiles(){
  try{const p=JSON.parse(localStorage.getItem(PROFILE_KEY)||"[]");profiles=Array.isArray(p)?p.filter(x=>x&&typeof x.name==="string"&&x.name.length<=60&&x.values&&typeof x.values==="object").slice(0,40):[];}catch{profiles=[];}
}
function paintProfiles(name=""){
  const select=$("profile");select.replaceChildren(new Option("Seleccionar perfil",""));
  for(const p of profiles)select.append(new Option(p.name,p.name));
  select.value=name;refresh();
}
function persistProfiles(next,name){
  try{localStorage.setItem(PROFILE_KEY,JSON.stringify(next));profiles=next;paintProfiles(name);return true;}
  catch(e){status("No se pudieron guardar los perfiles: "+e.message);return false;}
}
$("profile").onchange=()=>{if($("profile").value)$("profileName").value=$("profile").value;refresh();};
$("saveProfile").onclick=()=>{
  if(state.busy)return;
  try{opts();const name=$("profileName").value.trim();if(!name||name.length>60)throw Error("Escribe un nombre de perfil.");
    const old=profiles.find(p=>p.name===name);if(old&&!confirm("¿Sustituir el perfil "+name+"?"))return;
    if(!old&&profiles.length>=40)throw Error("Se admiten hasta 40 perfiles.");
    const values=Object.fromEntries(profileIds.map(id=>[id,$(id).type==="checkbox"?$(id).checked:$(id).value]));
    if(persistProfiles([...profiles.filter(p=>p.name!==name),{name,values}],name))status("Perfil guardado en este dispositivo.");
  }catch(e){status(e.message);}
};
$("applyProfile").onclick=()=>{
  if(state.busy)return;const p=profiles.find(p=>p.name===$("profile").value);if(!p)return;
  const previous=Object.fromEntries(profileIds.map(id=>[id,$(id).type==="checkbox"?$(id).checked:$(id).value]));
  function set(values){for(const id of profileIds)if(id in values){if($(id).type==="checkbox")$(id).checked=!!values[id];else $(id).value=String(values[id]);}}
  try{set(p.values);opts();if(!$("paper").value)throw Error("Formato de papel inválido.");save();clearOutput();refresh();status("Perfil aplicado: "+p.name);}
  catch(e){set(previous);refresh();status(e.message);}
};
$("deleteProfile").onclick=()=>{const name=$("profile").value;if(!state.busy&&name&&confirm("¿Eliminar el perfil "+name+"?")&&persistProfiles(profiles.filter(p=>p.name!==name),"")){$("profileName").value="";status("Perfil eliminado.");}};
$("calibrate").onclick=async()=>{
  if(state.busy)return;state.busy=true;clearDownloads();refresh();
  try{const o=opts(),files=await calibration(window.PDFLib,o);for(const file of files)download(file.bytes,"Libellus_calibracion_"+file.suffix+".pdf");
    $("printHint").textContent=o.manual?"Imprime anversos y reversos por separado y comprueba la reinserción.":"Dos hojas, una cara por página PDF, horizontal y doble cara por borde corto.";
    $("result").hidden=false;status("Calibración preparada. "+(o.paper==="original"?"Se ha usado A4.":""));
  }catch(e){status(e.message);}finally{state.busy=false;refresh();}
};
$("proof").onclick=async()=>{
  if(state.busy||!approveExistingNumbers())return;state.busy=true;clearDownloads();refresh();
  try{const o=await withFont(opts());for(const job of jobs(o)){const files=await generateProof(window.PDFLib,job.docs,job.options,Number($("proofCount").value));for(const file of files)download(file.bytes,job.name+"_"+file.suffix+".pdf");}
    $("printHint").textContent="Prueba de las hojas exteriores del primer cuadernillo; conserva el orden y la numeración del folleto completo. "+(o.manual?"Reinserta el papel según tu impresora.":"Imprime a doble cara por borde corto.");
    $("result").hidden=false;status("Prueba parcial preparada.");
  }catch(e){status(e.message);}finally{state.busy=false;refresh();}
};
$("files").onchange=e=>{const files=Array.from(e.target.files);e.target.value="";void add(files);};
$("drop").ondragover=e=>e.preventDefault();$("drop").ondrop=e=>{e.preventDefault();void add(Array.from(e.dataTransfer.files));};
$("preview").onclick=()=>void showPlan();
$("printView").onclick=()=>changeView("print");
$("previewMode").onclick=()=>changeView("scheme");
$("readMode").onclick=()=>changeView("read");
$("prev").onclick=()=>{const v=state.preview;if(v&&!state.busy){v.offset=Math.max(0,v.offset-previewWindow(v));void paintPreview();}};
$("next").onclick=()=>{const v=state.preview;if(v&&!state.busy&&v.offset+previewWindow(v)<previewEntries(v).length){v.offset+=previewWindow(v);void paintPreview();}};
$("scan").onclick=()=>void scanBlanks();$("applyBlanks").onclick=applyBlanks;$("cancelBlanks").onclick=clearCandidates;
$("restoreBlanks").onclick=()=>{clearExclusions();clearOutput();refresh();status("Páginas originales restauradas.");void auditNumbering();};
$("generate").onclick=async()=>{
  if(state.busy||!approveExistingNumbers())return;state.busy=true;clearDownloads();clearCandidates();refresh();
  try{
    const o=await withFont(opts());$("printHint").textContent=o.mode==="booklet"?(o.manual?"Imprime anversos y reversos por separado. Haz una prueba de reinserción con dos hojas.":"Papel horizontal, doble cara por borde corto, una página por cara. No actives el modo folleto de la impresora."):o.mode==="two"?"Papel horizontal, una página del PDF por cara.":"Una página del PDF por cara, con la orientación del documento.";
    for(const job of jobs(o)){status("Preparando "+job.name+"…");const out=await generate(window.PDFLib,job.docs,job.options);for(const f of out)download(f.bytes,job.name+"_"+f.suffix+".pdf");$("result").hidden=false;}
    status("PDF preparados.");
  }catch(e){status((state.urls.length?"Algunos PDF están preparados. No se pudo completar el resto: ":"No se pudo completar: ")+e.message);}
  finally{state.busy=false;refresh();}
};
for(const id of ids)$(id).addEventListener("change",()=>{save();const affects=["mode","input","cut","range","signature","rtl"].includes(id);if(affects){clearExclusions();}else clearCandidates();clearOutput();refresh();status("");if(affects)void auditNumbering();});
$("theme").onclick=()=>{document.documentElement.dataset.theme=document.documentElement.dataset.theme==="dark"?"light":"dark";applyAccent();save();};
$("accentSelect").onchange=()=>{accentChoice=normalizeAccent($("accentSelect").value,accentChoice.custom);applyAccent();save();};
$("accentCustom").addEventListener("input",()=>{accentChoice=normalizeAccent("custom",$("accentCustom").value);applyAccent();save();});
document.addEventListener("pointerdown",e=>{const menu=$("accentMenu");if(menu.open&&!menu.contains(e.target))menu.open=false;});
document.addEventListener("keydown",e=>{const menu=$("accentMenu");if(e.key==="Escape"&&menu.open){menu.open=false;menu.querySelector("summary").focus();}});
function installed(){return matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;}
$("install").hidden=installed();window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();state.install=e;$("install").hidden=installed();});window.addEventListener("appinstalled",()=>{$("install").hidden=true;});
$("install").onclick=async()=>{if(state.install){await state.install.prompt();state.install=null;}else status("En iPad o iPhone: abre en Safari y usa Compartir → Añadir a pantalla de inicio. En escritorio, utiliza el menú del navegador.");};
if("serviceWorker"in navigator){
  let reg,reloadRequested=false,updated=false,hasController=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange",()=>{
    if(reloadRequested){location.reload();return;}
    if(!hasController){hasController=true;return;}
    updated=true;$("update").textContent="Recargar";status("Hay una versión nueva. Recarga cuando termines.");
  });
  navigator.serviceWorker.register("./sw.js",{scope:"./",updateViaCache:"none"}).then(r=>reg=r).catch(()=>status("No se pudo activar el modo sin conexión."));
  $("update").onclick=async()=>{
    try{
      if(state.busy){status("Termina primero la conversión.");return;}
      if(updated){if(state.files.length&&!confirm("Recargar cerrará los PDF cargados. ¿Continuar?"))return;location.reload();return;}
      if(!reg)throw Error("Actualización no disponible.");
      if(!reg.waiting)await reg.update();
      if(reg.installing)await new Promise(resolve=>{const w=reg.installing;const done=()=>{if(w.state==="installed"||w.state==="activated"||w.state==="redundant"){w.removeEventListener("statechange",done);resolve();}};w.addEventListener("statechange",done);done();});
      if(reg.waiting){
        if(state.files.length&&!confirm("Actualizar cerrará los PDF cargados. ¿Continuar?")){status("Actualización pendiente. Tus PDF siguen abiertos.");return;}
        reloadRequested=true;reg.waiting.postMessage("SKIP_WAITING");
      }else status("No hay una actualización lista.");
    }catch(e){status(e.message);}
  };
}else $("update").hidden=true;
restore();applyAccent();loadProfiles();paintProfiles();
void savedFont().then(value=>{if(value&&!state.localFont){const bytes=new Uint8Array(value.bytes),info=inspectFont(bytes,window.fontkit,true);state.localFont={bytes,name:info.name,saved:true};refresh();}}).catch(()=>{});
