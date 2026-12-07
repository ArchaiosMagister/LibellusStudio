import {openRendered} from "./renderer.mjs";
import {missingGlyphs,glyphCounts} from "./word-core.mjs";
import {semanticTextItems} from "./pdf-actualtext.mjs";
// Conservative checks: not a visual equivalence proof; report suspicious text
// rather than silently accepting clipped or substituted classical characters.
export async function auditWordPDF(bytes,sourceText,check=()=>{}){
  const doc=await openRendered(bytes),parts=[],clipped=[],empty=[],semanticWarnings=new Set();let actualTextSpans=0;
  try{
    for(let i=0;i<doc.numPages;i++){
      check();
      const p=await doc.getPage(i+1);
      try{
        const vp=p.getViewport({scale:1}),tc=await p.getTextContent({disableNormalization:true,includeMarkedContent:true});
        const semantic=semanticTextItems(tc.items);actualTextSpans+=semantic.replaced;
        for(const warning of semantic.warnings)semanticWarnings.add(warning);
        let bad=false,text="";
        for(const t of semantic.items){
          const raw=t.rawStr??t.str;
          if(typeof raw!=="string"||!raw.trim()||!t.transform)continue;
          const [a,b,,,x,y]=t.transform,len=Math.hypot(a,b)||1;
          const start=vp.convertToViewportPoint(x,y),end=vp.convertToViewportPoint(x+a/len*Math.abs(t.width||0),y+b/len*Math.abs(t.width||0));
          if(Math.min(start[0],end[0])<-2||Math.max(start[0],end[0])>vp.width+2||Math.min(start[1],end[1])<-2||Math.max(start[1],end[1])>vp.height+2){bad=true;continue;}
          if(t.str)text+=t.str+" ";
        }
        if(bad)clipped.push(i+1);if(!glyphCounts(text).size)empty.push(i+1);parts.push(text);
      }finally{p.cleanup();}
    }
    const options={latinCaseInsensitive:true},text=parts.join("\n"),missing=missingGlyphs(sourceText,text,true,options),all=missingGlyphs(sourceText,text,false,options);
    const total=[...glyphCounts(sourceText,false,options).values()].reduce((a,b)=>a+b,0),loss=all.reduce((a,b)=>a+b.missing,0);
    const warnings=[...semanticWarnings];
    if(clipped.length)warnings.push("Texto fuera de los límites en las páginas "+clipped.slice(0,20).join(", ")+(clipped.length>20?"…":"")+".");
    if(missing.length)warnings.push("Posible pérdida o sustitución de caracteres clásicos: "+missing.slice(0,12).map(x=>x.glyph+" ("+x.missing+")").join(", ")+".");
    if(total&&loss/total>.01)warnings.push("La extracción del PDF contiene menos letras de las esperadas ("+(100*loss/total).toFixed(1)+" % de diferencia).");
    if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/u.test(text))warnings.push("El PDF contiene caracteres de control o sustitución sin correspondencia Unicode.");
    if(total&&!glyphCounts(text).size)warnings.push("No se ha podido extraer texto del PDF.");
    return {warnings,clipped,empty,missing,loss,total,actualTextSpans};
  }finally{await doc.destroy();}
}
