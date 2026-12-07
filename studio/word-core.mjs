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
export function actionFor(kind,mode="auto"){
  if(mode==="scale")return "scale";
  if(mode==="adapt")return kind==="a5-portrait"?"keep":"adapt";
  if(mode!=="auto")throw Error("Modo no válido.");
  return kind==="a4-portrait"?"adapt":kind==="a5-portrait"?"keep":"choose";
}
const child=(n,ns,name)=>Array.from(n.children).find(e=>e.namespaceURI===ns&&e.localName===name);
const number=(n,ns,k)=>{const s=n?.getAttributeNS(ns,k);return s&&/^-?\d+$/.test(s)?Number(s):NaN;};
const make=(doc,ns,name)=>doc.createElementNS(ns,"w:"+name);
const put=(n,ns,key,value)=>n.setAttributeNS(ns,"w:"+key,String(value));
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
  return {bytes,entries,doc,ns,body,sections,kind:summarize(sections)};
}
export function prepareWord(info,mode,marginMode,zip,Serializer=globalThis.XMLSerializer){
  const action=actionFor(info.kind,mode);
  if(action==="choose")throw Error("Elige explícitamente cómo tratar este formato.");
  if(action!=="adapt")return {bytes:info.bytes,action};
  if(!["adapt","keep"].includes(marginMode))throw Error("Opción de márgenes no válida.");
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
    if(margins&&marginMode==="adapt"){
      const old=info.sections[i],factor=Number.isFinite(old?.width)&&old.width>0&&Number.isFinite(old.height)&&old.height>0?Math.min(1,A5.width/old.width,A5.height/old.height):Math.SQRT1_2;
      for(const key of ["top","bottom","left","right","header","footer","gutter"]){
        const value=number(margins,ns,key);if(Number.isFinite(value))put(margins,ns,key,Math.round(value*factor));
      }
    }
    if(margins){
      const l=number(margins,ns,"left"),r=number(margins,ns,"right"),g=number(margins,ns,"gutter"),t=number(margins,ns,"top"),b=number(margins,ns,"bottom");
      if((Number.isFinite(l)&&Number.isFinite(r)&&l+r+(Number.isFinite(g)?g:0)>=A5.width)||(Number.isFinite(t)&&Number.isFinite(b)&&Math.abs(t)+Math.abs(b)>=A5.height))throw Error("Los márgenes no dejan espacio suficiente en una sección A5.");
    }
  }
  const contents=new TextEncoder().encode(new Serializer().serializeToString(doc));
  const result=zip({...info.entries,"word/document.xml":contents},{level:3});
  return {bytes:result,action};
}
export function isA5Points(width,height){return paper(width*20,height*20)==="a5-portrait";}
export const BOOKLET_OPTIONS=Object.freeze({mode:"booklet",input:"single",paper:"a4",range:"",cut:50,margin:0,gutter:0,signature:0,preserveBack:false,marks:false,rtl:false,manual:false,reverseBacks:false,separateSignatures:false,creep:0,numberPages:false});
