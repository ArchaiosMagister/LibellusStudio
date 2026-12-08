// Local, non-destructive OOXML operations. Only explicit document parts change.
import {fitFixedTable} from "./word-tables.mjs";
const CT="http://schemas.openxmlformats.org/package/2006/content-types", REL="http://schemas.openxmlformats.org/package/2006/relationships";
const PAGE_SIZES={a3:[16838,23811],a4:[11906,16838],a5:[8391,11906],letter:[12240,15840]};
const MARGINS=["top","bottom","left","right","header","footer","gutter"];
const mm=1440/25.4;
const children=(e,ns,n)=>Array.from(e?.children||[]).filter(x=>x.namespaceURI===ns&&x.localName===n);
const child=(e,ns,n)=>children(e,ns,n)[0]||null;
const number=(e,ns,k)=>{const a=e?.getAttributeNS(ns,k);return a!=null&&/^-?\d+$/.test(a)?Number(a):null;};
const put=(e,ns,k,v)=>e.setAttributeNS(ns,"w:"+k,String(v));
const make=(doc,ns,n)=>doc.createElementNS(ns,"w:"+n);
const isOn=(e,ns)=>!!e&&!['0','false','off'].includes(e.getAttributeNS(ns,"val"));
const all=(e,ns,n)=>Array.from(e.getElementsByTagNameNS(ns,n));
const sectionOrder="headerReference footerReference footnotePr endnotePr type pgSz pgMar paperSrc pgBorders lnNumType pgNumType cols formProt vAlign noEndnote titlePg textDirection bidi rtlGutter docGrid printerSettings sectPrChange".split(" ");
const rowOrder="cnfStyle divId gridBefore gridAfter wBefore wAfter cantSplit trHeight tblHeader tblCellSpacing jc hidden ins del trPrChange".split(" ");
function insertOrdered(parent,node,order){
  const rank=order.indexOf(node.localName),before=Array.from(parent.children).find(e=>e.namespaceURI===node.namespaceURI&&order.indexOf(e.localName)>rank);
  parent.insertBefore(node,before||null);return node;
}
function ensure(parent,ns,name,order){return child(parent,ns,name)||insertOrdered(parent,make(parent.ownerDocument,ns,name),order);}
function explicitSections(body,ns){return all(body,ns,"sectPr").filter(e=>e.parentElement===body||(e.parentElement?.localName==="pPr"&&e.parentElement.namespaceURI===ns&&e.parentElement.parentElement?.localName==="p"&&e.parentElement.parentElement.namespaceURI===ns&&e.parentElement.parentElement.parentElement===body));}
function inspectXML(bytes,Parser=DOMParser){const s=new TextDecoder("utf-8",{fatal:true}).decode(bytes);if(/<!DOCTYPE/i.test(s))throw Error("XML con DTD no admitido.");const d=new Parser().parseFromString(s,"application/xml");if(all(d,"*","parsererror").length)throw Error("XML no compatible.");return d;}
export function sectionSummary(info){return info.sections.map((s,i)=>({index:i+1,kind:s.kind,width:Number.isFinite(s.width)?s.width:null,height:Number.isFinite(s.height)?s.height:null,margins:Object.fromEntries(MARGINS.map(k=>[k,number(child(s.node,info.ns,"pgMar"),info.ns,k)]))}));}
function tables(body,ns){return all(body,ns,"tbl").filter(t=>{for(let p=t.parentElement;p&&p!==body;p=p.parentElement)if(p.namespaceURI===ns&&p.localName==="tbl")return false;return true;});}
export function tableSummary(info){return tables(info.body,info.ns).map((t,i)=>({index:i+1,rows:children(t,info.ns,"tr").length,columns:children(child(t,info.ns,"tblGrid"),info.ns,"gridCol").length,caption:all(t,info.ns,"t").map(n=>n.textContent).join(" ").replace(/\s+/g," ").slice(0,70)}));}
function selected(n,scope){if(scope==="all")return Array.from({length:n},(_,i)=>i);const i=Number(scope)-1;if(!Number.isInteger(i)||i<0||i>=n)throw Error("Selecci\u00f3n no v\u00e1lida.");return [i];}
function distance(v,label){if(v==null||v==="")return null;const n=Number(v);if(!Number.isFinite(n)||n<0||n>150)throw Error(label+": introduce entre 0 y 150 mm.");return Math.round(n*mm);}
function writable(info){
  if(Object.keys(info.entries).some(n=>n.toLowerCase().startsWith("_xmlsignatures/")))throw Error("Documento firmado: no se modificar\u00e1.");
  if(info.entries["word/settings.xml"]){const d=inspectXML(info.entries["word/settings.xml"]);if(all(d,info.ns,"documentProtection").some(n=>["1","true","on"].includes(n.getAttributeNS(info.ns,"enforcement"))))throw Error("Documento protegido: utiliza una copia sin protecci\u00f3n.");}
}
function copy(info){writable(info);const doc=info.doc.cloneNode(true),ns=info.ns,body=child(doc.documentElement,ns,"body"),sections=explicitSections(body,ns);if(!child(body,ns,"sectPr"))sections.push(null);if(sections.length!==info.sections.length)throw Error("Estructura de secciones no compatible con edici\u00f3n segura.");return {doc,ns,body,sections};}
function packed(info,doc,zip,extra={}){return zip({...info.entries,...extra,"word/document.xml":new TextEncoder().encode(new XMLSerializer().serializeToString(doc))},{level:3});}
function geometry(section,ns){return {width:number(child(section,ns,"pgSz"),ns,"w"),height:number(child(section,ns,"pgSz"),ns,"h"),margins:Object.fromEntries(MARGINS.map(k=>[k,number(child(section,ns,"pgMar"),ns,k)]))};}
function validateGeometry(g,i){const {width:w,height:h,margins:m}=g;if(!w||!h||["left","right","top","bottom"].some(k=>m[k]===null))throw Error("Secci\u00f3n "+(i+1)+": tama\u00f1o o m\u00e1rgenes impl\u00edcitos. No se adivinar\u00e1n.");if(w-m.left-m.right-(m.gutter||0)<5*mm||h-Math.abs(m.top)-Math.abs(m.bottom)<5*mm)throw Error("Secci\u00f3n "+(i+1)+": no queda espacio suficiente para el texto.");}
export function changePageSetup(info,options,zip){
  const {doc,ns,body,sections}=copy(info),ids=selected(sections.length,options.scope),format=options.format||"keep",orient=options.orientation||"keep";
  if(format!=="keep"&&!Object.hasOwn(PAGE_SIZES,format)||!['keep','portrait','landscape'].includes(orient))throw Error("Formato u orientaci\u00f3n no v\u00e1lidos.");
  const margins=Object.fromEntries(MARGINS.map(k=>[k,distance(options.margins?.[k],k)]));
  if(format==="keep"&&orient==="keep"&&MARGINS.every(k=>margins[k]===null))throw Error("Indica al menos un cambio.");
  for(const i of ids){
    let s=sections[i];if(!s){if(i!==sections.length-1)throw Error("Secci\u00f3n impl\u00edcita no compatible.");s=make(doc,ns,"sectPr");body.appendChild(s);}
    const old=geometry(s,ns),landscape=orient==="landscape"||(orient==="keep"&&old.width>old.height);
    if(format!=="keep"||orient!=="keep"){
      const dims=format==="keep"?[Math.min(old.width||0,old.height||0),Math.max(old.width||0,old.height||0)]:PAGE_SIZES[format];
      if(!dims[0]||!dims[1])throw Error("Elige un tama\u00f1o de papel expl\u00edcito.");
      if(orient==="keep"&&(!old.width||!old.height))throw Error("Elige tambi\u00e9n la orientaci\u00f3n de la secci\u00f3n impl\u00edcita.");
      const size=ensure(s,ns,"pgSz",sectionOrder);put(size,ns,"w",dims[landscape?1:0]);put(size,ns,"h",dims[landscape?0:1]);put(size,ns,"orient",landscape?"landscape":"portrait");size.removeAttributeNS(ns,"code");
    }
    if(MARGINS.some(k=>margins[k]!==null)){
      let m=child(s,ns,"pgMar");if(!m&&MARGINS.some(k=>margins[k]===null))throw Error("Secci\u00f3n "+(i+1)+": completa todos los m\u00e1rgenes, incluidos encabezado, pie y medianil.");
      m=m||ensure(s,ns,"pgMar",sectionOrder);for(const k of MARGINS)if(margins[k]!==null)put(m,ns,k,margins[k]);
    }
    validateGeometry(geometry(s,ns),i);
  }
  return {bytes:packed(info,doc,zip),changed:ids.length,warnings:[]};
}
function fitTable(t,ns,sections,styles,measure){
  const i=sections.findIndex(s=>!s||Boolean(t.compareDocumentPosition(s)&4)),s=sections[i<0?sections.length-1:i],g=geometry(s,ns);validateGeometry(g,Math.max(0,i));
  const pr=child(t,ns,"tblPr"),grid=child(t,ns,"tblGrid"),width=child(pr,ns,"tblW"),indent=child(pr,ns,"tblInd"),align=child(pr,ns,"jc"),vals=children(grid,ns,"gridCol").map(c=>number(c,ns,"w"));
  const cols=child(s,ns,"cols");if(cols&&(number(cols,ns,"num")||1)>1||children(cols,ns,"col").length>1)throw Error("Secci\u00f3n de varias columnas: no se altera la anchura.");
  if(!pr||!grid||!vals.length||vals.some(v=>!v||v<0))throw Error("Cuadr\u00edcula de anchura desconocida.");
  if(indent&&indent.getAttributeNS(ns,"type")!=="dxa")throw Error("Sangr\u00eda relativa: no se altera.");
  const inset=align?.getAttributeNS(ns,"val")==="center"?0:Math.max(0,number(indent,ns,"w")||0),budget=Math.floor(g.width-g.margins.left-g.margins.right-(g.margins.gutter||0)-inset-10);
  if(Math.max(vals.reduce((a,b)=>a+b,0),width?.getAttributeNS(ns,"type")==="dxa"?number(width,ns,"w")||0:0)<=budget)return false;
  if(child(pr,ns,"tblpPr")||all(t,ns,"tbl").length||all(t,ns,"tblPrChange").length||all(t,ns,"trPrChange").length||all(t,ns,"tcPrChange").length)throw Error("Estructura compleja o revisiones de tabla.");
  if(width&&!["dxa","auto","pct"].includes(width.getAttributeNS(ns,"type")))throw Error("Tipo de anchura no compatible.");
  if(budget<1)throw Error("No queda anchura para la tabla.");
  const clone=t.cloneNode(true),result=fitFixedTable(clone,ns,vals,budget,styles,measure);
  if(!result.widths)throw Error("El texto necesita "+(result.minTotal/mm).toFixed(1)+" mm; disponibles "+(budget/mm).toFixed(1)+" mm.");
  const props=child(clone,ns,"tblPr"),order="tblStyle tblpPr tblOverlap bidiVisual tblStyleRowBandSize tblStyleColBandSize tblW jc tblCellSpacing tblInd tblBorders shd tblLayout tblCellMar tblLook tblCaption tblDescription tblPrChange".split(" ");
  put(ensure(props,ns,"tblLayout",order),ns,"type","fixed");t.replaceWith(clone);return clone;
}
export function changeTables(info,options,zip,measure){
  const {doc,ns,body,sections}=copy(info),list=tables(body,ns),ids=selected(list.length,options.scope),warnings=[];let changed=0;
  if(!ids.length)throw Error("No hay tablas.");if(!options.fit&&!options.noSplit&&!options.repeat)throw Error("Activa al menos un ajuste.");
  for(const i of ids){let t=list[i],modified=false;
    if(options.fit){try{const fitted=fitTable(t,ns,sections,info.styles,measure);if(fitted){t=fitted;modified=true;}}catch(e){warnings.push("Tabla "+(i+1)+": "+e.message);}}
    const rows=children(t,ns,"tr");
    if((options.noSplit||options.repeat)&&(!rows.length||all(t,ns,"trPrChange").length||rows.some(r=>all(r,ns,"ins").length||all(r,ns,"del").length))){warnings.push("Tabla "+(i+1)+": filas con revisiones o estructura no compatible.");}
    else for(const [j,row] of rows.entries())for(const [flag,tag] of [[options.noSplit,"cantSplit"],[options.repeat&&j===0,"tblHeader"]])if(flag){let pr=child(row,ns,"trPr");if(!isOn(child(pr,ns,tag),ns)){if(!pr){pr=make(doc,ns,"trPr");row.insertBefore(pr,Array.from(row.children).find(e=>e.localName!=="tblPrEx")||null);}put(ensure(pr,ns,tag,rowOrder),ns,"val",1);modified=true;}}
    if(modified)changed++;
  }
  return {bytes:changed?packed(info,doc,zip):info.bytes,changed,warnings};
}
export function numberingAvailability(info,skipFirst=false){
  if(!info)return "";
  if(info.sections.some(s=>!s.node||!child(s.node,info.ns,"pgMar")))return "Hay secciones con m\u00e1rgenes impl\u00edcitos.";
  if(info.sections.some(s=>children(s.node,info.ns,"footerReference").length))return "El documento ya tiene pies de p\u00e1gina. Se conservan sin cambios.";
  const first=info.sections[0]?.node;
  if(skipFirst&&info.sections.length>1&&["continuous","nextColumn"].includes(child(first,info.ns,"type")?.getAttributeNS(info.ns,"val")))return "Primera secci\u00f3n continua: no se puede garantizar la omisi\u00f3n de una sola p\u00e1gina.";
  if(skipFirst&&!isOn(child(first,info.ns,"titlePg"),info.ns)&&children(first,info.ns,"headerReference").length)return "Omitir la primera p\u00e1gina alterar\u00eda un encabezado existente.";
  return "";
}
export function addPageNumbers(info,options,zip){
  const block=numberingAvailability(info,options.skipFirst);if(block)throw Error(block);
  const {doc,ns,sections}=copy(info),font=String(options.font||"Palatino Linotype").trim(),size=Number(options.size),align=options.align,offset=distance(options.offset,"Distancia al borde"),start=Number(options.start);
  if(!font||font.length>100||/[\u0000-\u001f]/.test(font)||!Number.isFinite(size)||size<6||size>36||size*2!==Math.round(size*2)||!['left','center','right'].includes(align)||offset===null||!Number.isInteger(start)||start<1||start>9999)throw Error("Revisa los ajustes de numeraci\u00f3n.");
  const strict=ns.includes("purl.oclc.org"),office=strict?"http://purl.oclc.org/ooxml/officeDocument/relationships":"http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const relName="word/_rels/document.xml.rels",rels=info.entries[relName]?inspectXML(info.entries[relName]):doc.implementation.createDocument(REL,"Relationships"),types=inspectXML(info.entries["[Content_Types].xml"]),extra={},encode=d=>new TextEncoder().encode(new XMLSerializer().serializeToString(d));
  const used=new Set(all(rels,REL,"Relationship").map(e=>e.getAttribute("Id")));let rid=1,part=1;
  function footer(blank){
    while(used.has("rId"+rid))rid++;const id="rId"+rid++;used.add(id);while(Object.hasOwn(info.entries,"word/footer"+part+".xml")||Object.hasOwn(extra,"word/footer"+part+".xml"))part++;
    const name="footer"+(part++)+".xml",d=doc.implementation.createDocument(ns,"w:ftr"),root=d.documentElement,p=make(d,ns,"p");root.appendChild(p);
    if(!blank){const pp=make(d,ns,"pPr"),jc=make(d,ns,"jc"),sp=make(d,ns,"spacing");put(sp,ns,"before",0);put(sp,ns,"after",0);put(jc,ns,"val",align);pp.append(sp,jc);p.appendChild(pp);const field=make(d,ns,"fldSimple");put(field,ns,"instr"," PAGE ");put(field,ns,"dirty","true");const run=make(d,ns,"r"),pr=make(d,ns,"rPr"),rf=make(d,ns,"rFonts"),sz=make(d,ns,"sz"),szCs=make(d,ns,"szCs"),text=make(d,ns,"t");for(const key of ["ascii","hAnsi","eastAsia","cs"])put(rf,ns,key,font);put(sz,ns,"val",size*2);put(szCs,ns,"val",size*2);pr.append(rf,sz,szCs);text.textContent=String(start);run.append(pr,text);field.appendChild(run);p.appendChild(field);}
    extra["word/"+name]=encode(d);const rel=rels.createElementNS(REL,"Relationship");rel.setAttribute("Id",id);rel.setAttribute("Type",office+"/footer");rel.setAttribute("Target",name);rels.documentElement.appendChild(rel);const ct=types.createElementNS(CT,"Override");ct.setAttribute("PartName","/word/"+name);ct.setAttribute("ContentType","application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml");types.documentElement.appendChild(ct);return id;
  }
  const regular=footer(false),blank=options.skipFirst?footer(true):null;
  for(const [i,s] of sections.entries()){
    const g=geometry(s,ns);validateGeometry(g,i);if(offset+size*20>Math.abs(g.margins.bottom))throw Error("Secci\u00f3n "+(i+1)+": el pie no cabe en el margen inferior.");put(child(s,ns,"pgMar"),ns,"footer",offset);
    for(const [kind,id] of [["default",regular],["even",regular],["first",i===0&&blank?blank:regular]]){const ref=make(doc,ns,"footerReference");put(ref,ns,"type",kind);ref.setAttributeNS(office,"r:id",id);insertOrdered(s,ref,sectionOrder);}
    const pg=ensure(s,ns,"pgNumType",sectionOrder);put(pg,ns,"fmt","decimal");for(const k of ["start","chapStyle","chapSep"])pg.removeAttributeNS(ns,k);if(i===0)put(pg,ns,"start",start);
    if(i===0&&blank)put(ensure(s,ns,"titlePg",sectionOrder),ns,"val",1);
  }
  extra[relName]=encode(rels);extra["[Content_Types].xml"]=encode(types);
  return {bytes:packed(info,doc,zip,extra),changed:sections.length,warnings:[]};
}
