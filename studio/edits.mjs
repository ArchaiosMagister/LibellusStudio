// All dimensions are visual PDF points; operations are recorded in editing order.
import {geometry} from "../src/pdf.mjs";
import {rawBoxForVisual} from "../src/core.mjs";
import {inspectFont} from "../src/fonts.mjs";
import {validateAnnotation,drawAnnotation} from "./annotation.mjs";
export const MM=72/25.4;
const sizes={a3:[297,420],a4:[210,297],a5:[148,210],letter:[215.9,279.4]};
const finite=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
export function validateEdit(op){
  if(op.type==="crop"){
    if(!["left","right","top","bottom"].every(k=>finite(op[k],0,2000)))throw Error("Recorte inválido: usa milímetros no negativos.");
  }else if(op.type==="resize"){
    if(!finite(op.width,10,2000)||!finite(op.height,10,2000)||!finite(op.margin,0,200)||2*op.margin>=Math.min(op.width,op.height))throw Error("Tamaño o margen de destino inválido.");
  }else if(op.type==="rotate"){
    if(![90,180,270].includes(op.angle))throw Error("Giro no válido.");
  }else if(op.type==="watermark"){
    if(typeof op.text!=="string"||!op.text.trim()||[...op.text].length>120||/[\r\n\t]/.test(op.text))throw Error("Escribe una marca de agua de una línea (máximo 120 caracteres).");
    if(!finite(op.size,6,144)||!finite(op.opacity,.05,1)||!finite(op.angle,-60,60)||!/^#[0-9a-f]{6}$/i.test(op.color))throw Error("Configuración de marca de agua no válida.");
  }else if(op.type==="annotation"){validateAnnotation(op);}
  else throw Error("Edición no reconocida.");
  return op;
}
export function paperSize(paper,orientation,customW,customH){
  const pair=paper==="custom"?[customW,customH]:sizes[paper];
  if(!pair||!["portrait","landscape","auto"].includes(orientation)||!pair.every(n=>finite(n,10,2000)))throw Error("Formato de papel inválido.");
  return orientation==="portrait"?[Math.min(...pair),Math.max(...pair)]:orientation==="landscape"?[Math.max(...pair),Math.min(...pair)]:[...pair];
}
export function nextDimensions(w,h,op){
  validateEdit(op);
  if(op.type==="crop"){
    w-=(op.left+op.right)*MM;h-=(op.top+op.bottom)*MM;
    if(w<5*MM||h<5*MM)throw Error("El recorte debe dejar al menos 5 mm de ancho y alto.");
  }
  if(op.type==="resize"){w=op.width*MM;h=op.height*MM;}
  if(op.type==="rotate"&&op.angle%180)[w,h]=[h,w];
  return [w,h];
}
export function editedDimensions(w,h,ops=[]){for(const op of ops)[w,h]=nextDimensions(w,h,op);return [w,h];}
function point(g,x,y){
  const q=rawBoxForVisual(g.box,g.rotation,[x,y,x,y]);return {x:q.left,y:q.bottom};
}
function visualText(PDFLib,page,font,text,size,centerX,centerY,angle,color,opacity,baseline=false){
  const g=geometry(page),width=font.widthOfTextAtSize(text,size),rad=angle*Math.PI/180;
  const height=font.heightAtSize(size,{descender:false});
  const x=centerX-width*Math.cos(rad)/2+(baseline?0:height*Math.sin(rad)/2),y=centerY-width*Math.sin(rad)/2-(baseline?0:height*Math.cos(rad)/2);
  const p=point(g,x,y);
  page.drawText(text,{...p,size,font,color,opacity,rotate:PDFLib.degrees(g.rotation+angle)});
}
function color(PDFLib,hex){return PDFLib.rgb(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));}
export function createEditContext(PDFLib,out,fonts={},images=new Map()){
  const cached=new Map(),embeddedImages=new Map();
  return {async image(key){
    const asset=images.get(key);if(!asset?.bytes)throw Error("La imagen de la anotación no está disponible.");
    if(!embeddedImages.has(key))embeddedImages.set(key,await out.embedPng(asset.bytes));
    return embeddedImages.get(key);
  },async font(key,text){
    const res=fonts[key];if(!res?.bytes||!res.fontkit)throw Error(key==="palatino"?"Carga Palatino Linotype Regular o elige Pagella.":"No se ha cargado la fuente libre Pagella.");
    let entry=cached.get(key);
    if(!entry){
      const info=inspectFont(res.bytes,res.fontkit,key==="palatino"),parsed=res.fontkit.create(res.bytes);
      const isCff=new DataView(res.bytes.buffer,res.bytes.byteOffset,res.bytes.byteLength).getUint32(0)===0x4f54544f;
      out.registerFontkit(res.fontkit);entry={parsed,font:await out.embedFont(res.bytes,{subset:info.subset&&!isCff})};cached.set(key,entry);
    }
    for(const c of text)if(!entry.parsed.hasGlyphForCodePoint(c.codePointAt(0)))throw Error("La fuente no contiene el carácter «"+c+"».");
    return entry.font;
  }};
}
export async function applyPageEdits(PDFLib,out,page,ops,ctx){
  for(const op of ops||[]){
    const g=geometry(page),[w,h]=nextDimensions(g.width,g.height,op);
    if(op.type==="crop"){
      const b=rawBoxForVisual(g.box,g.rotation,[op.left*MM,op.bottom*MM,g.width-op.right*MM,g.height-op.top*MM]);
      const args=[b.left,b.bottom,b.right-b.left,b.top-b.bottom];
      // Physically reduce all boxes, but do not claim deletion of hidden streams.
      for(const method of ["setMediaBox","setCropBox","setBleedBox","setTrimBox","setArtBox"])page[method](...args);
    }else if(op.type==="rotate"){
      page.setRotation(PDFLib.degrees((g.rotation+op.angle)%360));
    }else if(op.type==="resize"){
      await out.flush();
      const embedded=page.node.Contents()?await out.embedPage(page,{left:g.box.x,bottom:g.box.y,right:g.box.x+g.box.width,top:g.box.y+g.box.height}):null;
      const target=out.addPage([w,h]),m=op.margin*MM;
      if(embedded){
        const scale=Math.min((w-2*m)/g.width,(h-2*m)/g.height),vw=g.width*scale,vh=g.height*scale;
        const x=(w-vw)/2+(g.rotation===180||g.rotation===270?vw:0),y=(h-vh)/2+(g.rotation===90||g.rotation===180?vh:0);
        target.drawPage(embedded,{x,y,xScale:scale,yScale:scale,rotate:PDFLib.degrees(-g.rotation)});
      }
      out.removePage(out.getPageCount()-2);page=target;
    }else if(op.type==="watermark"){
      const font=await ctx.font("pagella",op.text),rad=op.angle*Math.PI/180,unitW=font.widthOfTextAtSize(op.text,1),unitH=font.heightAtSize(1);
      const spanW=Math.abs(Math.cos(rad))*unitW+Math.abs(Math.sin(rad))*unitH,spanH=Math.abs(Math.sin(rad))*unitW+Math.abs(Math.cos(rad))*unitH;
      const size=Math.min(op.size,.9*g.width/spanW,.9*g.height/spanH);
      if(size<3)throw Error("La marca de agua no cabe en esta página.");
      visualText(PDFLib,page,font,op.text,size,g.width/2,g.height/2,op.angle,color(PDFLib,op.color),op.opacity);
    }else if(op.type==="annotation")await drawAnnotation(PDFLib,page,op,ctx);
  }
  return page;
}
export async function addNumber(PDFLib,page,ctx,number,total,key){
  const g=geometry(page),text=number+" | "+total,font=await ctx.font(key,text),size=9,y=12.5*MM;
  if(g.height<y+size+2||font.widthOfTextAtSize(text,size)+4>g.width)throw Error("El papel es demasiado pequeño para el pie de 9 pt.");
  visualText(PDFLib,page,font,text,size,g.width/2,y,0,PDFLib.rgb(0,0,0),1,true);
}
