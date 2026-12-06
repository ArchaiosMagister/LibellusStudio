// PDF.js se utiliza sólo para visualización; no rasteriza el PDF exportado.
import * as pdfjs from "./vendor/pdfjs/pdf.mjs";
const resource=name=>new URL("./vendor/pdfjs/"+name,import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc=resource("pdf.worker.mjs");
export async function openRendered(bytes){
  const task=pdfjs.getDocument({data:new Uint8Array(bytes).slice(),cMapUrl:resource("cmaps/"),cMapPacked:true,standardFontDataUrl:resource("standard_fonts/"),wasmUrl:resource("wasm/"),iccUrl:resource("iccs/"),isEvalSupported:false});
  try{return await task.promise;}catch(e){await task.destroy().catch(()=>{});throw e;}
}
export async function renderCanvas(doc,index,maxSize=850){
  const page=await doc.getPage(index+1);
  const base=page.getViewport({scale:1});
  if(!(base.width>0&&base.height>0))throw Error("Dimensiones inválidas.");
  const viewport=page.getViewport({scale:maxSize/Math.max(base.width,base.height)});
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
  const context=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
  try{await page.render({canvas,canvasContext:context,viewport,background:"rgb(255,255,255)",annotationMode:pdfjs.AnnotationMode.DISABLE}).promise;}
  catch(e){canvas.width=canvas.height=1;throw e;}finally{page.cleanup();}
  return canvas;
}
// Criterio conservador: todos los píxeles de la zona son casi blancos.
// El resultado es orientativo, nunca una orden automática de borrado.
export function isNearlyBlank(canvas,visual){
  const [l,b,r,t]=visual;
  const x=Math.max(0,Math.floor(l*canvas.width)),y=Math.max(0,Math.floor((1-t)*canvas.height));
  const endX=Math.min(canvas.width,Math.ceil(r*canvas.width)),endY=Math.min(canvas.height,Math.ceil((1-b)*canvas.height));
  if(endX<=x||endY<=y)return false;
  const data=canvas.getContext("2d").getImageData(x,y,endX-x,endY-y).data;
  for(let i=0;i<data.length;i+=4)if(data[i]<250||data[i+1]<250||data[i+2]<250)return false;
  return true;
}
export function disposeCanvas(canvas){canvas.width=canvas.height=1;}

export function cropPhysicalHalf(canvas,slot){
  if(slot!==0&&slot!==1)throw Error("Mitad física no válida.");
  const middle=Math.round(canvas.width/2),x=slot?middle:0,w=slot?canvas.width-middle:middle;
  if(w<1)throw Error("La cara es demasiado pequeña.");
  const leaf=document.createElement("canvas");leaf.width=w;leaf.height=canvas.height;
  leaf.getContext("2d",{alpha:false}).drawImage(canvas,x,0,w,canvas.height,0,0,w,canvas.height);
  return leaf;
}

// Extract normalized text locations in the original visual orientation, not in raw PDF coordinates.
export async function inspectTextPage(doc,index){
  const page=await doc.getPage(index+1);
  try{
    const viewport=page.getViewport({scale:1}),content=await page.getTextContent(),fragments=[];
    for(const p of content.items){
      if(typeof p.str!=="string"||!p.str.trim()||!p.transform)continue;
      const [a,b,,,e,f]=p.transform,length=Math.hypot(a,b)||1;
      const start=viewport.convertToViewportPoint(e,f),end=viewport.convertToViewportPoint(e+a/length*Math.abs(p.width||0),f+b/length*Math.abs(p.width||0));
      const x=(start[0]+end[0])/(2*viewport.width),y=(start[1]+end[1])/(2*viewport.height);
      if(!Number.isFinite(x)||!Number.isFinite(y))continue;
      // Keep only enough letters to assess body text; retain full margin text for folio matching.
      const text=y>.13&&y<.85?(p.str.match(/\p{L}/gu)||[]).slice(0,12).join(""):p.str;
      if(text)fragments.push({text,x,y,left:Math.min(start[0],end[0])/viewport.width,right:Math.max(start[0],end[0])/viewport.width});
    }
    return fragments;
  }finally{page.cleanup();}
}
