// Preserve vector content and page boxes. Copy repeated source indices in different
// copyPages calls, so each resulting page has its own rotation and page dictionary.
import {applyPageEdits,createEditContext,addNumber} from "./edits.mjs";
import {writeBookmarks} from "./document.mjs";
export async function compose(PDFLib,sources,pages,options={}){
  if(!pages.length)throw Error("No hay páginas para exportar.");
  const out=await PDFLib.PDFDocument.create(),bySource=new Map(),copies=new Map(),ids=new Set();
  for(const p of pages){
    if(ids.has(p.id))throw Error("Identificador de página repetido.");ids.add(p.id);
    if(![0,90,180,270].includes(p.turn))throw Error("Giro no válido.");
    if(p.source===null){if(!Number.isFinite(p.width)||!Number.isFinite(p.height)||p.width<=0||p.height<=0)throw Error("Tamaño inválido.");continue;}
    const source=sources.get(p.source);if(!source||!Number.isInteger(p.index)||p.index<0||p.index>=source.doc.getPageCount())throw Error("Página de origen no disponible.");
    if(!bySource.has(p.source))bySource.set(p.source,new Map());
    const indices=bySource.get(p.source);if(!indices.has(p.index))indices.set(p.index,[]);indices.get(p.index).push(p);
  }
  for(const [key,indices] of bySource){
    const src=sources.get(key).doc,lists=[...indices.values()],rounds=lists.reduce((max,v)=>Math.max(max,v.length),0);
    for(let n=0;n<rounds;n++){
      const group=lists.map(v=>v[n]).filter(Boolean),clones=await out.copyPages(src,group.map(p=>p.index));
      group.forEach((p,i)=>copies.set(p.id,clones[i]));
    }
  }
  const ctx=createEditContext(PDFLib,out,options.fonts,options.images);
  for(const [index,p] of pages.entries()){
    let page=p.source===null?out.addPage([p.width,p.height]):out.addPage(copies.get(p.id));
    page.setRotation(PDFLib.degrees(((page.getRotation().angle+p.turn)%360+360)%360));
    page=await applyPageEdits(PDFLib,out,page,p.ops,ctx);
    if(options.numbering){
      const n=options.numbering.numbers?.[index]??index+1,total=options.numbering.total??pages.length;
      if(!Number.isSafeInteger(n)||!Number.isSafeInteger(total)||n<1||n>total)throw Error("Numeración no válida.");
      if(!(options.numbering.skipCover&&n===1))await addNumber(PDFLib,page,ctx,n,total,options.numbering.font);
    }
  }
  out.setCreator("Libellus Studio");out.setProducer("Libellus Studio / pdf-lib");writeBookmarks(PDFLib,out,pages);return out;
}
