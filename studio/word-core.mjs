import {fitFixedTable} from "./word-tables.mjs";
// DOCX page geometry: OOXML twips, never guessed from page orientation alone.
export const A5 = Object.freeze({width:8391,height:11906});
const A4={width:11906,height:16838}, TOLERANCE=57, LIMIT=40*1024*1024, EXPANDED=120*1024*1024;
const NS=["http://schemas.openxmlformats.org/wordprocessingml/2006/main","http://purl.oclc.org/ooxml/wordprocessingml/main"];
export function paper(width,height){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return "unknown";
  const same=(w,h)=>Math.abs(width-w)<=TOLERANCE&&Math.abs(height-h)<=TOLERANCE;
  if(same(A4.width,A4.height))return "a4-portrait";
  if(same(A5.width,A5.height))return "a5-portrait";
  if(same(A4.height,A4.width))return "a4-landscape";
  if(same(A5.height,A5.width))return "a5-landscape";
  return "other";
}
export function summarize(sections){
  if(!sections.length)return "unknown";
  const kinds=new Set(sections.map(s=>s.kind));
  return kinds.size===1?[...kinds][0]:"mixed";
}
export function actionFor(kind,mode="auto",wideTables=0){
  if(mode==="scale")return "scale";
  if(mode==="adapt")return kind==="a5-portrait"?"keep":"adapt";
  if(mode!=="auto")throw Error("Modo no válido.");
  return kind==="a4-portrait"&&!wideTables?"adapt":kind==="a5-portrait"?"keep":"choose";
}
const child=(n,ns,name)=>Array.from(n.children).find(e=>e.namespaceURI===ns&&e.localName===name);
const number=(n,ns,k)=>{const s=n?.getAttributeNS(ns,k);return s&&/^-?\d+$/.test(s)?Number(s):NaN;};
const make=(doc,ns,name)=>doc.createElementNS(ns,"w:"+name);
const put=(n,ns,key,value)=>n.setAttributeNS(ns,"w:"+key,String(value));
// Work in twips. Match the available width after adapting page margins.
function marginValue(value,key,factor,mode){
  const scaled=Math.round(value*factor);
  // 765 twips = 13.49 mm: explicit compact horizontal margins, never
  // increase an already narrower margin and never change header/footer.
  return mode==="booklet"&&["left","right"].includes(key)?Math.min(scaled,765):scaled;
}
export function tableBudget(width,left,right,gutter=0,marginMode="adapt",height=16838){
  if(![width,height,left,right,gutter].every(Number.isFinite)||width<=0||height<=0)return null;
  const factor=marginMode==="keep"?1:Math.min(1,A5.width/width,A5.height/height);
  return A5.width-marginValue(left,"left",factor,marginMode)-marginValue(right,"right",factor,marginMode)-marginValue(gutter,"gutter",factor,marginMode);
}
function availableFor(section,ns,marginMode){
  const m=section.node&&child(section.node,ns,"pgMar");
  if(!m)return null;
  return tableBudget(section.width,number(m,ns,"left"),number(m,ns,"right"),number(m,ns,"gutter")||0,marginMode,section.height);
}
function sectionOf(table,sections){
  return sections.find(s=>!s.node||Boolean(table.compareDocumentPosition(s.node)&4))||sections.at(-1);
}
function topTables(body,ns){
  return Array.from(body.getElementsByTagNameNS(ns,"tbl")).filter(t=>{
    for(let n=t.parentElement;n&&n!==body;n=n.parentElement)if(n.namespaceURI===ns&&n.localName==="tbl")return false;
    return true;
  });
}
function tableDimensions(t,ns,budget){
  const pr=child(t,ns,"tblPr"),grid=child(t,ns,"tblGrid");
  if(!pr||!grid)return null;
  const cols=Array.from(grid.children).filter(e=>e.namespaceURI===ns&&e.localName==="gridCol"),values=cols.map(e=>number(e,ns,"w"));
  if(!cols.length||values.some(v=>!Number.isFinite(v)||v<=0))return null;
  const tw=child(pr,ns,"tblW"),ind=child(pr,ns,"tblInd"),jc=child(pr,ns,"jc");
  const width=Math.max(values.reduce((a,b)=>a+b,0),tw?.getAttributeNS(ns,"type")==="dxa"?number(tw,ns,"w")||0:0);
  const indent=ind?.getAttributeNS(ns,"type")==="dxa"&&jc?.getAttributeNS(ns,"val")!=="center"?Math.max(0,number(ind,ns,"w")||0):0;
  return {cols,values,tw,width,target:budget-indent-10};
}
export function countWideTables(info,marginMode="adapt"){
  let wide=0;
  for(const t of topTables(info.body,info.ns)){
    const section=sectionOf(t,info.sections);if(!section||section.kind==="a5-portrait")continue;
    const budget=availableFor(section,info.ns,marginMode);
    if(budget===null){wide++;continue;}
    const dims=tableDimensions(t,info.ns,budget);
    if(!dims||dims.width>dims.target)wide++;
  }
  return wide;
}
function fitWideTables(doc,body,ns,sections,styles,measure){
  let adjusted=0;
  for(const [i,t] of topTables(body,ns).entries()){
    const section=sectionOf(t,sections);if(!section||section.kind==="a5-portrait")continue;
    const m=section.node&&child(section.node,ns,"pgMar");
    if(!m)throw Error("Tabla con márgenes implícitos: elige reducción proporcional.");
    const budget=A5.width-number(m,ns,"left")-number(m,ns,"right")-(number(m,ns,"gutter")||0);
    const dims=Number.isFinite(budget)?tableDimensions(t,ns,budget):null;
    if(!dims||dims.target<=0)throw Error("No se puede calcular la anchura de una tabla: elige reducción proporcional.");
    if(dims.width<=dims.target)continue;
    // Nested/floating tables require their own layout engine; never silently resize.
    if(t.getElementsByTagNameNS(ns,"tbl").length||child(child(t,ns,"tblPr"),ns,"tblpPr"))throw Error("Tabla anidada o flotante demasiado ancha: elige reducción proporcional.");
    const fit=fitFixedTable(t,ns,dims.values,dims.target,styles,measure);
    if(!fit.widths)throw Error("La tabla "+(i+1)+" necesita aproximadamente "+(fit.minTotal/56.693).toFixed(1)+" mm y solo dispone de "+(dims.target/56.693).toFixed(1)+" mm. Prueba márgenes de folleto o reducción proporcional. No se reducirá la letra ni se partirán formas intencionadamente.");
    adjusted++;
  }
  return adjusted;
}
function xml(bytes,Parser){
  const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  if(/<!DOCTYPE/i.test(text))throw Error("XML con DTD no admitido.");
  const doc=new Parser().parseFromString(text,"application/xml");
  if(doc.getElementsByTagNameNS("*","parsererror").length||doc.documentElement?.localName==="parsererror")throw Error("XML de Word ilegible.");
  return doc;
}
function isCurrentSection(e,ns){
  const p=e.parentElement;if(!p||p.namespaceURI!==ns||!["body","pPr"].includes(p.localName))return false;
  for(let n=p;n;n=n.parentElement)if(n.namespaceURI===ns&&["sectPrChange","pPrChange","del","moveFrom"].includes(n.localName))return false;
  return true;
}
export function inspectWord(bytes,unzip,Parser=globalThis.DOMParser){
  if(!(bytes instanceof Uint8Array)||bytes.length<4||bytes.length>LIMIT||bytes[0]!==80||bytes[1]!==75)throw Error("DOCX ZIP no válido o superior a 40 MiB.");
  let count=0,total=0;const declared=new Map();
  const entries=unzip(bytes,{filter:f=>{
    if(++count>5000||!Number.isSafeInteger(f.originalSize)||f.originalSize<0||(total+=f.originalSize)>EXPANDED)throw Error("El contenido descomprimido del DOCX excede el límite.");
    if(!f.name||f.name.startsWith("/")||f.name.includes("\\")||f.name.split("/").some(n=>["..","__proto__","constructor","prototype"].includes(n))||declared.has(f.name))throw Error("Ruta ZIP no segura o duplicada.");
    declared.set(f.name,f.originalSize);return true;
  }});
  for(const [name,size] of declared)if(!Object.hasOwn(entries,name)||entries[name].byteLength!==size)throw Error("Entrada ZIP incompleta.");
  if(!Object.hasOwn(entries,"[Content_Types].xml")||!Object.hasOwn(entries,"word/document.xml"))throw Error("No se reconoce un DOCX con documento principal estándar.");
  if(Object.keys(entries).some(n=>/vbaProject\.bin$/i.test(n)))throw Error("No se admiten documentos con macros.");
  const types=xml(entries["[Content_Types].xml"],Parser);
  const main=Array.from(types.getElementsByTagNameNS("http://schemas.openxmlformats.org/package/2006/content-types","Override")).find(e=>e.getAttribute("PartName")==="/word/document.xml");
  if(main?.getAttribute("ContentType")!=="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml")throw Error("El archivo no es un DOCX estándar.");
  const doc=xml(entries["word/document.xml"],Parser),ns=doc.documentElement.namespaceURI;
  if(!NS.includes(ns)||doc.documentElement.localName!=="document")throw Error("Documento Word no compatible.");
  const body=child(doc.documentElement,ns,"body");if(!body)throw Error("Documento Word sin cuerpo.");
  const nodes=Array.from(body.getElementsByTagNameNS(ns,"sectPr")).filter(e=>isCurrentSection(e,ns));
  // A body without a final section uses implicit application defaults; don't assume A4.
  if(!child(body,ns,"sectPr"))nodes.push(null);
  const sections=nodes.map(node=>{
    const size=node&&child(node,ns,"pgSz"),width=number(size,ns,"w"),height=number(size,ns,"h");
    return {node,width,height,kind:paper(width,height)};
  });
  const fonts=new Set(),styles=Object.hasOwn(entries,"word/styles.xml")?xml(entries["word/styles.xml"],Parser):null;
  for(const name of ["word/document.xml","word/styles.xml","word/fontTable.xml",...Object.keys(entries).filter(n=>/^word\/(?:header|footer)\d+\.xml$/i.test(n))]){
    if(!Object.hasOwn(entries,name))continue;
    const part=name==="word/document.xml"?doc:name==="word/styles.xml"?styles:xml(entries[name],Parser);
    for(const node of part.getElementsByTagNameNS(ns,"rFonts"))for(const k of ["ascii","hAnsi","eastAsia","cs"]){
      const f=node.getAttributeNS(ns,k)?.trim();if(f&&f.length<=100)fonts.add(f);
    }
  }
  const content=Array.from(body.getElementsByTagNameNS(ns,"t")).filter(e=>{
    for(let n=e.parentElement;n&&n!==body;n=n.parentElement)if(n.namespaceURI===ns&&["del","moveFrom"].includes(n.localName))return false;
    return true;
  }).map(e=>e.textContent).join(" ");
  const unsafe=[];
  // External hyperlinks can remain hyperlinks. Do not fetch external templates,
  // linked images, OLE/ActiveX, altChunk or other executable/linked resources.
  for(const name of Object.keys(entries).filter(n=>n.endsWith(".rels"))){
    const rel=xml(entries[name],Parser);
    for(const node of rel.getElementsByTagNameNS("*","Relationship")){
      const type=node.getAttribute("Type")||"";
      if(node.getAttribute("TargetMode")?.toLowerCase()==="external"&&!type.endsWith("/hyperlink"))unsafe.push("recurso externo");
    }
  }
  if(Object.keys(entries).some(n=>/^word\/(?:embeddings|activeX)\//i.test(n))||body.getElementsByTagNameNS(ns,"altChunk").length)unsafe.push("objeto incrustado");
  const fieldCode=[...Array.from(body.getElementsByTagNameNS(ns,"instrText"),n=>n.textContent),...Array.from(body.getElementsByTagNameNS(ns,"fldSimple"),n=>n.getAttributeNS(ns,"instr")||"")].join(" ");
  if(/\b(?:INCLUDETEXT|INCLUDEPICTURE|DDEAUTO|DDE|LINK)\b/i.test(fieldCode))unsafe.push("campo vinculado");
  return {bytes,entries,doc,ns,body,sections,kind:summarize(sections),styles,fonts:[...fonts].sort(),content,unsafe:[...new Set(unsafe)],hasTOC:/\bTOC\b/i.test(fieldCode)};
}
export function prepareWord(info,mode,marginMode,zip,Serializer=globalThis.XMLSerializer,measure){
  const wide=countWideTables(info,marginMode),action=actionFor(info.kind,mode,wide);
  if(action==="choose")throw Error("Elige explícitamente cómo tratar este formato.");
  if(action!=="adapt")return {bytes:info.bytes,action};
  if(!["adapt","keep","booklet"].includes(marginMode))throw Error("Opción de márgenes no válida.");
  if(Object.keys(info.entries).some(n=>n.toLowerCase().startsWith("_xmlsignatures/")))throw Error("El documento está firmado: no se modificará su firma.");
  // Work on a copy: changing options twice must never scale the margins twice.
  const doc=info.doc.cloneNode(true),ns=info.ns,body=child(doc.documentElement,ns,"body");
  const nodes=Array.from(body.getElementsByTagNameNS(ns,"sectPr")).filter(e=>isCurrentSection(e,ns));
  if(!child(body,ns,"sectPr")){const node=make(doc,ns,"sectPr");body.appendChild(node);nodes.push(node);}
  for(const [i,node] of nodes.entries()){
    if(info.sections[i]?.kind==="a5-portrait")continue;
    let size=child(node,ns,"pgSz");
    if(!size){
      size=make(doc,ns,"pgSz");
      const preceding=new Set(["headerReference","footerReference","footnotePr","endnotePr","type"]);
      const next=Array.from(node.children).find(e=>!preceding.has(e.localName));
      node.insertBefore(size,next||null);
    }
    put(size,ns,"w",A5.width);put(size,ns,"h",A5.height);put(size,ns,"orient","portrait");size.removeAttributeNS(ns,"code");
    const margins=child(node,ns,"pgMar");
    if(margins&&marginMode!=="keep"){
      const old=info.sections[i],factor=Number.isFinite(old?.width)&&old.width>0&&Number.isFinite(old.height)&&old.height>0?Math.min(1,A5.width/old.width,A5.height/old.height):Math.SQRT1_2;
      // Preserve physical header/footer positions, including a 12.5 mm footer.
      for(const key of ["top","bottom","left","right","gutter"]){
        const value=number(margins,ns,key);if(Number.isFinite(value))put(margins,ns,key,marginValue(value,key,factor,marginMode));
      }
    }
    if(margins){
      const l=number(margins,ns,"left"),r=number(margins,ns,"right"),g=number(margins,ns,"gutter"),t=number(margins,ns,"top"),b=number(margins,ns,"bottom");
      if((Number.isFinite(l)&&Number.isFinite(r)&&l+r+(Number.isFinite(g)?g:0)>=A5.width)||(Number.isFinite(t)&&Number.isFinite(b)&&Math.abs(t)+Math.abs(b)>=A5.height))throw Error("Los márgenes no dejan espacio suficiente en una sección A5.");
    }
  }
  const adjustedTables=fitWideTables(doc,body,ns,nodes.map((node,i)=>({...info.sections[i],node})),info.styles,measure);
  const contents=new TextEncoder().encode(new Serializer().serializeToString(doc));
  const result=zip({...info.entries,"word/document.xml":contents},{level:3});
  return {bytes:result,action,adjustedTables};
}
// Use a multiset rather than a substring so line breaks and paragraph ordering
// do not create false positives. Extra text (folios, repeated headers) is OK.
export function glyphCounts(text,specialOnly=false,{latinCaseInsensitive=false}={}){
  const m=new Map();
  for(const c of String(text).normalize("NFC")){
    if(!(specialOnly?/[æÆœŒ\p{Script=Greek}]/u.test(c):/\p{L}/u.test(c)))continue;
    // Word small caps / all caps may legitimately expose uppercase Latin
    // characters in PDF text. The presence audit does not judge capitalization.
    // Do not fold Greek, expand ligatures or remove any diacritics.
    const key=latinCaseInsensitive&&/\p{Script=Latin}/u.test(c)?c.toLowerCase().normalize("NFC"):c;
    m.set(key,(m.get(key)||0)+1);
  }
  return m;
}
export function missingGlyphs(expected,actual,specialOnly=false,options={}){
  const want=glyphCounts(expected,specialOnly,options),have=glyphCounts(actual,specialOnly,options);
  return [...want].map(([glyph,count])=>({glyph,missing:Math.max(0,count-(have.get(glyph)||0))})).filter(x=>x.missing>0);
}
// Three actually distinct layout strategies for a portrait A4 source.
// "auto" is a dispatch policy, not a fourth layout.
export const WORD_COMPARISONS=Object.freeze([
  Object.freeze({id:"01_proporcional",label:"Reducción proporcional",mode:"scale",margins:"adapt"}),
  Object.freeze({id:"02_adaptado_A5",label:"Adaptación a A5",mode:"adapt",margins:"adapt"}),
  Object.freeze({id:"03_margenes_folleto",label:"Adaptación con márgenes de folleto",mode:"adapt",margins:"booklet"})
]);
export function canCompareWord(kind){return kind==="a4-portrait";}
export function isA5Points(width,height){return paper(width*20,height*20)==="a5-portrait";}
export const BOOKLET_OPTIONS=Object.freeze({mode:"booklet",input:"single",paper:"a4",range:"",cut:50,margin:0,gutter:0,signature:0,preserveBack:false,marks:false,rtl:false,manual:false,reverseBacks:false,separateSignatures:false,creep:0,numberPages:false});
