import * as pdfjs from "./vendor/pdfjs/pdf.mjs";
import {openRendered,disposeCanvas} from "./renderer.mjs";
import {MAX_BYTES,MAX_FILES,MAX_PIXELS,MAX_EDGE,PRESETS,fitPixels,rasterSize,grayscaleRGBA,imagePlacement,checkBudget,entrySize,safeJpeg} from "./conversion-core.mjs";
const encoder=new TextEncoder();
const isJpeg=b=>b[0]===255&&b[1]===216&&b[2]===255;
const isPng=b=>b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10;
const isWebp=b=>String.fromCharCode(...b.slice(0,4))==="RIFF"&&String.fromCharCode(...b.slice(8,12))==="WEBP";
export function isImageFile(file){return /\.(?:png|jpe?g|webp)$/i.test(file.name)||["image/jpeg","image/png","image/webp"].includes(file.type);}
function canvasFor(w,h,alpha=false){
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>MAX_PIXELS||Math.max(w,h)>MAX_EDGE)throw Error("Imagen demasiado grande para el navegador.");
  const c=document.createElement("canvas");c.width=w;c.height=h;
  const ctx=c.getContext("2d",{alpha,willReadFrequently:true});if(!ctx){disposeCanvas(c);throw Error("No se pudo crear el lienzo.");}
  if(!alpha){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,w,h);}
  return {c,ctx};
}
export function canvasBlob(canvas,type,quality=.9){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob&&blob.type===type?resolve(blob):reject(Error("No se pudo codificar "+type+".")),type,quality));
}
async function decode(blob){
  // Image elements respect EXIF orientation; never insert untrusted SVG/HTML.
  const url=URL.createObjectURL(blob);
  try{
    const img=new Image();img.decoding="async";
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error("Imagen ilegible o formato no compatible."));img.src=url;});
    if(!(img.naturalWidth>0&&img.naturalHeight>0))throw Error("Imagen sin dimensiones.");
    return {image:img,width:img.naturalWidth,height:img.naturalHeight};
  }finally{URL.revokeObjectURL(url);}
}
export async function imageToPDF(PDFLib,file,opts){
  if(file.size>50*1024*1024)throw Error("La imagen supera 50 MiB.");
  const bytes=new Uint8Array(await file.arrayBuffer()),jpeg=isJpeg(bytes),png=isPng(bytes),webp=isWebp(bytes);
  if(!jpeg&&!png&&!webp)throw Error("Solo se admiten imágenes JPEG, PNG y WebP válidas.");
  const decoded=await decode(new Blob([bytes],{type:jpeg?"image/jpeg":png?"image/png":"image/webp"})),size=fitPixels(decoded.width,decoded.height);
  const layout=imagePlacement(decoded.width,decoded.height,opts),{c,ctx}=canvasFor(size.width,size.height);
  try{
    ctx.drawImage(decoded.image,0,0,c.width,c.height);
    const data=new Uint8Array(await(await canvasBlob(c,jpeg?"image/jpeg":"image/png",.95)).arrayBuffer());
    const doc=await PDFLib.PDFDocument.create(),img=jpeg?await doc.embedJpg(data):await doc.embedPng(data),p=doc.addPage([layout.w,layout.h]);
    p.drawImage(img,{x:layout.x,y:layout.y,width:layout.width,height:layout.height});
    doc.setCreator("Libellus Studio");return {bytes:await doc.save(),limited:size.factor<.99999};
  }finally{disposeCanvas(c);}
}
export async function renderDpi(doc,index,dpi,gray=false){
  const page=await doc.getPage(index+1);
  try{
    const base=page.getViewport({scale:1}),size=rasterSize(base.width,base.height,dpi),viewport=page.getViewport({scale:size.scale});
    const {c,ctx}=canvasFor(size.width,size.height);
    try{
      // Floor-rounded pixel dimensions remain inside the budget. The transform
      // maps the complete viewport into that canvas, including its last edge.
      await page.render({canvas:c,canvasContext:ctx,viewport,transform:[c.width/viewport.width,0,0,c.height/viewport.height,0,0],background:"rgb(255,255,255)",annotationMode:pdfjs.AnnotationMode.DISABLE}).promise;
      if(gray){const data=ctx.getImageData(0,0,c.width,c.height);grayscaleRGBA(data.data);ctx.putImageData(data,0,0);}
      return {c,w:base.width,h:base.height,limited:size.limited};
    }catch(e){disposeCanvas(c);throw e;}
  }finally{page.cleanup();}
}
function nameNumber(i){return String(i+1).padStart(4,"0");}
function addEntry(entries,entry,total){total+=entrySize(entry.data);checkBudget(entries.length+1,total);entries.push(entry);return total;}
export async function pagesToImages(bytes,{format="png",dpi=150,quality=.9,gray=false}={},progress=()=>{}){
  if(!["png","jpeg"].includes(format)||!Number.isFinite(quality)||quality<.1||quality>1)throw Error("Formato o calidad inválidos.");
  const doc=await openRendered(bytes),entries=[];let total=0,limited=0;
  try{
    checkBudget(doc.numPages,0);
    for(let i=0;i<doc.numPages;i++){
      progress(i+1,doc.numPages);const frame=await renderDpi(doc,i,dpi,gray);
      try{if(frame.limited)limited++;const data=await canvasBlob(frame.c,"image/"+format,quality);total=addEntry(entries,{name:"pagina_"+nameNumber(i)+"."+(format==="jpeg"?"jpg":"png"),data},total);}
      finally{disposeCanvas(frame.c);}
    }
    return {entries,limited};
  }finally{await doc.destroy();}
}
export async function rasterPDF(PDFLib,bytes,{dpi=150,quality=.8,gray=false}={},progress=()=>{}){
  if(!Number.isFinite(quality)||quality<.1||quality>1)throw Error("Calidad inválida.");
  const doc=await openRendered(bytes),out=await PDFLib.PDFDocument.create();let limited=0,total=0;
  try{
    checkBudget(doc.numPages,0);
    for(let i=0;i<doc.numPages;i++){
      progress(i+1,doc.numPages);const frame=await renderDpi(doc,i,dpi,gray);
      try{
        if(frame.limited)limited++;const blob=await canvasBlob(frame.c,"image/jpeg",quality);total+=blob.size;checkBudget(doc.numPages,total);
        const image=await out.embedJpg(await blob.arrayBuffer());out.addPage([frame.w,frame.h]).drawImage(image,{x:0,y:0,width:frame.w,height:frame.h});
        await out.flush();
      }finally{disposeCanvas(frame.c);}
    }
    out.setCreator("Libellus Studio (PDF rasterizado)");
    return {bytes:await out.save(),limited};
  }finally{await doc.destroy();}
}
export async function optimizePDF(PDFLib,bytes,preset="balanced",progress=()=>{}){
  const settings=PRESETS[preset];if(!settings)throw Error("Nivel de compresión inválido.");
  // Replace only ordinary JPEG XObjects, keeping references, page streams,
  // fonts and all vector operations. Other image types are never converted.
  const doc=await PDFLib.PDFDocument.load(bytes),{PDFRawStream,PDFName,PDFNumber}=PDFLib,name=PDFName.of;
  const candidates=doc.context.enumerateIndirectObjects().filter(([,obj])=>obj instanceof PDFRawStream&&obj.dict.lookup(name("Subtype"))===name("Image"));
  let changed=0,skipped=0,saved=0;
  for(const [i,[ref,obj]] of candidates.entries()){
    progress(i+1,candidates.length);
    const dict=obj.dict,get=k=>dict.lookup(name(k)),w=get("Width"),h=get("Height"),bits=get("BitsPerComponent"),cs=get("ColorSpace");
    // Respect all nonstandard color and transparency semantics, metadata and
    // external stream references by leaving such objects unchanged.
    const allowed=new Set(["Type","Subtype","Width","Height","ColorSpace","BitsPerComponent","Filter","Length","Interpolate"]);
    if(get("Filter")!==name("DCTDecode")||!(w instanceof PDFNumber)||!(h instanceof PDFNumber)||!(bits instanceof PDFNumber)||bits.asNumber()!==8||cs!==name("DeviceRGB")||dict.keys().some(k=>!allowed.has(k.decodeText()))){skipped++;continue;}
    const source=obj.getContents(),width=w.asNumber(),height=h.asNumber();
    if(width*height>MAX_PIXELS||Math.max(width,height)>MAX_EDGE||!safeJpeg(source,width,height,3)){skipped++;continue;}
    let c;
    try{
      const decoded=await decode(new Blob([source],{type:"image/jpeg"}));
      if(decoded.width!==width||decoded.height!==height){skipped++;continue;}
      // Quality-only recompression: no downsampling, since physical image size
      // can differ across placements of the same XObject.
      const surface=canvasFor(width,height);c=surface.c;surface.ctx.drawImage(decoded.image,0,0);
      const data=new Uint8Array(await(await canvasBlob(c,"image/jpeg",settings.quality)).arrayBuffer());
      if(data.length>=source.length||!safeJpeg(data,width,height,3)){skipped++;continue;}
      const next=dict.clone(doc.context);next.set(name("Length"),PDFNumber.of(data.length));
      doc.context.assign(ref,PDFRawStream.of(next,data));changed++;saved+=source.length-data.length;
    }catch{skipped++;}finally{if(c)disposeCanvas(c);}
  }
  if(!changed)return {bytes,changed:0,skipped,saved:0};
  const result=await doc.save({useObjectStreams:true,updateFieldAppearances:false,addDefaultPage:false});
  return result.length<bytes.length?{bytes:result,changed,skipped,saved:bytes.length-result.length}:{bytes,changed:0,skipped:candidates.length,saved:0};
}
export async function extractText(bytes,progress=()=>{}){
  const doc=await openRendered(bytes),parts=[];let empty=0,size=0;
  try{
    for(let i=0;i<doc.numPages;i++){
      progress(i+1,doc.numPages);const page=await doc.getPage(i+1);
      try{
        const vp=page.getViewport({scale:1}),content=await page.getTextContent({disableNormalization:true}),lines=[];let line="";
        for(const item of content.items){
          if(typeof item.str!=="string"||!item.transform)continue;
          const [a,b,,,x,y]=item.transform,len=Math.hypot(a,b)||1,mid=vp.convertToViewportPoint(x+a/len*Math.abs(item.width||0)/2,y+b/len*Math.abs(item.width||0)/2);
          if(mid[0]<-1||mid[0]>vp.width+1||mid[1]<-1||mid[1]>vp.height+1)continue;
          if(item.str)line+=(line&&!/\s$/.test(line)&&!/^\s/.test(item.str)?" ":"")+item.str;
          if(item.hasEOL){lines.push(line);line="";}
        }
        if(line)lines.push(line);const text=lines.join("\n").trim();if(!text)empty++;
        const part="--- Página "+(i+1)+" ---\n"+(text||"[Sin texto extraíble]")+"\n\n";size+=encoder.encode(part).length;checkBudget(1,size);parts.push(part);
      }finally{page.cleanup();}
    }
    return {data:encoder.encode(parts.join("")),empty,total:doc.numPages};
  }finally{await doc.destroy();}
}
async function resolveImage(page,id){
  const store=id.startsWith("g_")?page.commonObjs:page.objs;
  if(store.has(id))return store.get(id);
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("Imagen no disponible.")),4000);
    try{store.get(id,obj=>{clearTimeout(timer);resolve(obj);});}catch(e){clearTimeout(timer);reject(e);}
  });
}
function decodedCanvas(obj){
  if(!obj||!Number.isInteger(obj.width)||!Number.isInteger(obj.height)||obj.width<1||obj.height<1)throw Error("Objeto de imagen inválido.");
  const {c,ctx}=canvasFor(obj.width,obj.height,true);
  try{
    if(obj.bitmap){ctx.drawImage(obj.bitmap,0,0);return c;}
    const data=obj.data,n=obj.width*obj.height;
    if(!data)throw Error("Imagen no decodificada.");
    const out=ctx.createImageData(obj.width,obj.height),p=out.data;
    if(obj.kind===pdfjs.ImageKind.RGBA_32BPP&&data.length>=n*4)p.set(data.subarray(0,n*4));
    else if(obj.kind===pdfjs.ImageKind.RGB_24BPP&&data.length>=n*3){for(let i=0,j=0;i<n;i++,j+=4){p[j]=data[i*3];p[j+1]=data[i*3+1];p[j+2]=data[i*3+2];p[j+3]=255;}}
    else if(obj.kind===pdfjs.ImageKind.GRAYSCALE_1BPP&&data.length>=Math.ceil(obj.width/8)*obj.height){
      const stride=Math.ceil(obj.width/8);for(let y=0;y<obj.height;y++)for(let x=0;x<obj.width;x++){const i=4*(y*obj.width+x),v=data[y*stride+(x>>3)]&(128>>(x&7))?255:0;p[i]=p[i+1]=p[i+2]=v;p[i+3]=255;}
    }else throw Error("Codificación de imagen no compatible.");
    ctx.putImageData(out,0,0);return c;
  }catch(e){disposeCanvas(c);throw e;}
}
export async function extractImages(bytes,progress=()=>{}){
  const doc=await openRendered(bytes),entries=[];let total=0,unsupported=0;
  try{
    for(let i=0;i<doc.numPages;i++){
      progress(i+1,doc.numPages);const page=await doc.getPage(i+1);
      try{
        const list=await page.getOperatorList(),seen=new Set();let serial=0;
        for(let j=0;j<list.fnArray.length;j++){
          const fn=list.fnArray[j],args=list.argsArray[j]||[];
          let c,obj;
          if(fn===pdfjs.OPS.paintImageMaskXObject||fn===pdfjs.OPS.paintImageMaskXObjectGroup||fn===pdfjs.OPS.paintImageMaskXObjectRepeat||fn===pdfjs.OPS.paintInlineImageXObjectGroup){unsupported++;continue;}
          if(fn!==pdfjs.OPS.paintImageXObject&&fn!==pdfjs.OPS.paintImageXObjectRepeat&&fn!==pdfjs.OPS.paintInlineImageXObject)continue;
          if(typeof args[0]==="string"){if(seen.has(args[0]))continue;seen.add(args[0]);}
          let data;
          try{obj=typeof args[0]==="string"?await resolveImage(page,args[0]):args[0];c=decodedCanvas(obj);data=await canvasBlob(c,"image/png");}
          catch{unsupported++;continue;}
          finally{if(c)disposeCanvas(c);}
          total=addEntry(entries,{name:"pagina_"+nameNumber(i)+"_imagen_"+nameNumber(serial++)+".png",data},total);
        }
      }finally{page.cleanup();}
    }
    return {entries,unsupported};
  }finally{await doc.destroy();}
}

// Local overlay image, preserving transparency. The immutable asset is shared
// by duplicated pages and undo history; the workspace owns its lifetime.
export async function loadOverlayImage(file){
  if(file.size>20*1024*1024)throw Error("La imagen supera 20 MiB.");
  const bytes=new Uint8Array(await file.arrayBuffer()),type=isJpeg(bytes)?"image/jpeg":isPng(bytes)?"image/png":isWebp(bytes)?"image/webp":null;
  if(!type)throw Error("Solo se admiten JPEG, PNG y WebP válidos.");
  const {image,width,height}=await decode(new Blob([bytes],{type})),factor=Math.min(1,4096/width,4096/height,Math.sqrt(4000000/(width*height)));
  const {c,ctx}=canvasFor(Math.max(1,Math.floor(width*factor)),Math.max(1,Math.floor(height*factor)),true);
  try{
    ctx.drawImage(image,0,0,c.width,c.height);
    const blob=await canvasBlob(c,"image/png");
    if(blob.size>20*1024*1024)throw Error("La imagen decodificada supera 20 MiB.");
    return {bytes:new Uint8Array(await blob.arrayBuffer()),name:file.name,width:c.width,height:c.height,limited:factor<.99999};
  }finally{disposeCanvas(c);}
}
