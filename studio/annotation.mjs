// Annotations are immutable, page-local drawing operations in normalized visual
// top-left coordinates. Geometry is resolved at their position in the edit log.
import {geometry} from "../src/pdf.mjs";
import {rawBoxForVisual} from "../src/core.mjs";
export const KINDS=Object.freeze(["text","image","highlight","underline","ink","line","arrow","rect","ellipse"]);
const between=(n,a,b)=>typeof n==="number"&&Number.isFinite(n)&&n>=a&&n<=b;
const pointOK=p=>Array.isArray(p)&&p.length===2&&p.every(n=>between(n,0,1));
const rectOK=r=>Array.isArray(r)&&r.length===4&&r.every(n=>between(n,0,1))&&r[2]>r[0]&&r[3]>r[1];
export function validateAnnotation(op){
  if(op.type!=="annotation"||!KINDS.includes(op.kind)||!/^#[0-9a-f]{6}$/i.test(op.color)||!between(op.opacity,.05,1)||!between(op.stroke,.25,30))throw Error("Configuración de anotación inválida.");
  if(["underline","line","arrow","ink"].includes(op.kind)){
    if(!Array.isArray(op.points)||op.points.length<2||op.points.length>1200||!op.points.every(pointOK)||op.kind!=="ink"&&op.points.length!==2)throw Error("Trazo inválido.");
    if(op.points.every(p=>p[0]===op.points[0][0]&&(op.kind==="underline"||p[1]===op.points[0][1])))throw Error("El trazo no tiene longitud.");
  }else if(!rectOK(op.rect))throw Error("Selecciona un área con ancho y alto.");
  if(op.kind==="text"){
    if(typeof op.text!=="string"||!op.text.trim()||[...op.text].length>1200||/[\u0000-\u0009\u000b-\u001f\u007f]/.test(op.text)||!between(op.size,6,96)||!["pagella","palatino"].includes(op.font))throw Error("Texto, fuente o tamaño inválido (máximo 1.200 caracteres).");
  }
  if(op.kind==="image"&&(typeof op.asset!=="string"||!/^i[1-9]\d*$/.test(op.asset)))throw Error("Selecciona una imagen válida.");
  if(["rect","ellipse"].includes(op.kind)&&typeof op.fill!=="boolean")throw Error("Relleno inválido.");
  return op;
}
export function normalizeRect(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];}
export function physicalRect(rect,w,h){
  if(!rectOK(rect)||!(w>0&&h>0))throw Error("Área de anotación inválida.");
  return {x:rect[0]*w,y:(1-rect[3])*h,width:(rect[2]-rect[0])*w,height:(rect[3]-rect[1])*h};
}
export function arrowHead(a,b,stroke){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
  if(length<.1)return [];
  const ux=dx/length,uy=dy/length,s=Math.min(length*.4,Math.max(7,stroke*4)),half=s*.46;
  return [[b[0]-ux*s-uy*half,b[1]-uy*s+ux*half],[b[0]-ux*s+uy*half,b[1]-uy*s-ux*half]];
}
export function textLines(text,measure,width){
  if(!(width>0))throw Error("La caja de texto es demasiado estrecha.");
  const lines=[];
  for(const para of text.split("\n")){
    let line="";
    for(const word of para.trim().split(/ +/).filter(Boolean)){
      if(measure(word)>width+.001)throw Error("Una palabra no cabe en la caja de texto. Amplía el área o reduce el cuerpo.");
      const next=line?line+" "+word:word;
      if(line&&measure(next)>width+.001){lines.push(line);line=word;}else line=next;
    }
    lines.push(line);
  }
  return lines;
}
function rawPoint(g,x,y){
  const p=rawBoxForVisual(g.box,g.rotation,[x,y,x,y]);return {x:p.left,y:p.bottom};
}
function rawRect(g,r){
  const b=rawBoxForVisual(g.box,g.rotation,[r.x,r.y,r.x+r.width,r.y+r.height]);
  return {x:b.left,y:b.bottom,width:b.right-b.left,height:b.top-b.bottom};
}
function color(PDFLib,hex){return PDFLib.rgb(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));}
export async function drawAnnotation(PDFLib,page,op,ctx){
  validateAnnotation(op);
  const g=geometry(page),ink=color(PDFLib,op.color),w=g.width,h=g.height;
  if(["line","arrow","underline","ink"].includes(op.kind)){
    const points=op.points.map(p=>[p[0]*w,(1-p[1])*h]);
    if(op.kind==="underline")points[1][1]=points[0][1];
    const segment=(a,b)=>{if(Math.hypot(b[0]-a[0],b[1]-a[1])<.001)return;
      page.drawLine({start:rawPoint(g,...a),end:rawPoint(g,...b),thickness:op.stroke,color:ink,opacity:op.opacity,lineCap:PDFLib.LineCapStyle.Round});};
    for(let i=1;i<points.length;i++)segment(points[i-1],points[i]);
    if(op.kind==="arrow")for(const q of arrowHead(points[0],points[1],op.stroke))segment(points[1],q);
    return;
  }
  const r=physicalRect(op.rect,w,h),b=rawRect(g,r);
  if(op.kind==="highlight"){
    page.drawRectangle({...b,color:ink,opacity:op.opacity,borderWidth:0,blendMode:PDFLib.BlendMode.Multiply});return;
  }
  if(op.kind==="rect"||op.kind==="ellipse"){
    const style={borderWidth:op.stroke,borderColor:ink,borderOpacity:op.opacity,opacity:op.opacity,...(op.fill?{color:ink}:{})};
    if(op.kind==="rect")page.drawRectangle({...b,...style});
    else page.drawEllipse({x:b.x+b.width/2,y:b.y+b.height/2,xScale:b.width/2,yScale:b.height/2,...style});
    return;
  }
  if(op.kind==="image"){
    const image=await ctx.image(op.asset),scale=Math.min(r.width/image.width,r.height/image.height),iw=image.width*scale,ih=image.height*scale;
    const origin=rawPoint(g,r.x+(r.width-iw)/2,r.y+(r.height-ih)/2);
    page.drawImage(image,{...origin,width:iw,height:ih,rotate:PDFLib.degrees(g.rotation),opacity:op.opacity});return;
  }
  if(op.kind==="text"){
    const font=await ctx.font(op.font,op.text.replaceAll("\n","")),size=op.size,ascent=font.heightAtSize(size,{descender:false}),height=font.heightAtSize(size,{descender:true}),leading=Math.max(size*1.2,height);
    const lines=textLines(op.text,t=>font.widthOfTextAtSize(t,size),r.width);
    if((lines.length-1)*leading+height>r.height+.001)throw Error("El texto no cabe en la caja. Amplía el área o reduce el cuerpo.");
    for(const [i,line] of lines.entries())if(line){
      const p=rawPoint(g,r.x,r.y+r.height-ascent-i*leading);
      page.drawText(line,{...p,size,font,color:ink,opacity:op.opacity,rotate:PDFLib.degrees(g.rotation)});
    }
  }
}
