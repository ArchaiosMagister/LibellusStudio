// Document-level information. Never treat metadata removal as sanitization.
export const META_FIELDS=["Title","Author","Subject","Keywords","Creator","Producer","CreationDate","ModificationDate"];
export function inspectMetadata(doc){
  return Object.fromEntries(META_FIELDS.map(k=>{
    try{const v=doc["get"+k]();return [k,v instanceof Date?v.toISOString():v==null?"":String(v)];}
    catch{return [k,"(no legible)"];}
  }));
}
export function normalizeMetadata(values){
  const clean={};
  for(const field of ["Title","Author","Subject","Keywords"]){
    const text=String(values?.[field]??"").trim();
    if(text.length>1000||/[\u0000-\u001f\u007f]/.test(text))throw Error("Metadato inválido: "+field);
    clean[field]=text;
  }
  return clean;
}
export function applyMetadata(PDFLib,doc,mode="default",values={}){
  if(mode==="default")return;
  if(mode!=="edit"&&mode!=="strip")throw Error("Modo de metadatos inválido.");
  const name=PDFLib.PDFName.of;
  // A fresh organized document has no source document-level XMP. Remove
  // any catalog metadata and Info reference, and its object when present.
  const info=doc.context.trailerInfo.Info;
  if(info)doc.context.delete(info);
  delete doc.context.trailerInfo.Info;
  const xmp=doc.catalog.get(name("Metadata"));doc.catalog.delete(name("Metadata"));
  if(xmp instanceof PDFLib.PDFRef)doc.context.delete(xmp);
  if(mode==="edit"){
    const m=normalizeMetadata(values);
    if(m.Title)doc.setTitle(m.Title);
    if(m.Author)doc.setAuthor(m.Author);
    if(m.Subject)doc.setSubject(m.Subject);
    if(m.Keywords)doc.setKeywords(m.Keywords.split(",").map(s=>s.trim()).filter(Boolean));
  }
}
export function bookmarkTitle(value){
  const s=String(value??"").trim();
  if(s.length>160||/[\u0000-\u001f\u007f]/.test(s))throw Error("Título de marcador no válido (máximo 160 caracteres).");
  return s;
}
export function writeBookmarks(PDFLib,doc,pages){
  const name=PDFLib.PDFName.of,ctx=doc.context;
  if(pages.length!==doc.getPageCount())throw Error("Marcadores: páginas no coincidentes.");
  const marks=pages.map((p,i)=>({title:bookmarkTitle(p.bookmark),page:doc.getPage(i)})).filter(p=>p.title);
  if(!marks.length)return;
  const root=ctx.nextRef(),refs=marks.map(()=>ctx.nextRef());
  ctx.assign(root,ctx.obj({Type:name("Outlines"),First:refs[0],Last:refs.at(-1),Count:marks.length}));
  for(const [i,m] of marks.entries()){
    const item={Title:PDFLib.PDFHexString.fromText(m.title),Parent:root,Dest:ctx.obj([m.page.ref,name("Fit")])};
    if(i>0)item.Prev=refs[i-1];if(i<refs.length-1)item.Next=refs[i+1];
    ctx.assign(refs[i],ctx.obj(item));
  }
  doc.catalog.set(name("Outlines"),root);
}
