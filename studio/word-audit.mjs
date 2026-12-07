import {openRendered} from "./renderer.mjs";
import {missingGlyphs,glyphCounts} from "./word-core.mjs";
// Conservative checks: not a visual equivalence proof; report suspicious text
// rather than silently accepting clipped or substituted classical characters.
export async function auditWordPDF(bytes,sourceText,check=()=>{}){
  const doc=await openRendered(bytes),parts=[],clipped=[],empty=[];
  try{
    for(let i=0;i<doc.numPages;i++){
      check();
      const p=await doc.getPage(i+1);
      try{
        const vp=p.getViewport({scale:1}),tc=await p.getTextContent({disableNormalization:true});
        let bad=false,text="";
        for(const t of tc.items){
          if(typeof t.str!=="string"||!t.str.trim()||!t.transform)continue;
          const [a,b,,,x,y]=t.transform,len=Math.hypot(a,b)||1;
          const start=vp.convertToViewportPoint(x,y),end=vp.convertToViewportPoint(x+a/len*Math.abs(t.width||0),y+b/len*Math.abs(t.width||0));
          if(Math.min(start[0],end[0])<-2||Math.max(start[0],end[0])>vp.width+2||Math.min(start[1],end[1])<-2||Math.max(start[1],end[1])>vp.height+2){bad=true;continue;}
          text+=t.str+" ";
        }
        if(bad)clipped.push(i+1);if(!glyphCounts(text).size)empty.push(i+1);parts.push(text);
      }finally{p.cleanup();}
    }
    const text=parts.join("\n"),missing=missingGlyphs(sourceText,text,true),all=missingGlyphs(sourceText,text,false);
    const total=[...glyphCounts(sourceText).values()].reduce((a,b)=>a+b,0),loss=all.reduce((a,b)=>a+b.missing,0);
    const warnings=[];
    if(clipped.length)warnings.push("Texto fuera de los límites en las páginas "+clipped.slice(0,20).join(", ")+(clipped.length>20?"…":"")+".");
    if(missing.length)warnings.push("Posible pérdida o sustitución de caracteres clásicos: "+missing.slice(0,12).map(x=>x.glyph+" ("+x.missing+")").join(", ")+".");
    if(total&&loss/total>.01)warnings.push("La extracción del PDF contiene menos letras de las esperadas ("+(100*loss/total).toFixed(1)+" % de diferencia).");
    if(text.includes("\uFFFD"))warnings.push("El PDF contiene caracteres de sustitución.");
    if(total&&!glyphCounts(text).size)warnings.push("No se ha podido extraer texto del PDF.");
    return {warnings,clipped,empty,missing,loss,total};
  }finally{await doc.destroy();}
}
