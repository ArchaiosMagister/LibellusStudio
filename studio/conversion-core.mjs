// Pure helpers: physical dimensions, pixel budgets, color conversion, ZIP32.
export const MAX_PIXELS=12000000,MAX_EDGE=8192,MAX_BYTES=180*1024*1024,MAX_FILES=300;
export const DPI_CHOICES=[72,96,120,150,200,300];
export const PRESETS=Object.freeze({high:{dpi:300,quality:.9},balanced:{dpi:150,quality:.8},small:{dpi:96,quality:.65}});
export function fitPixels(w,h){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Dimensiones inválidas.");
  const factor=Math.min(1,MAX_EDGE/w,MAX_EDGE/h,Math.sqrt(MAX_PIXELS/(w*h)));
  const width=Math.max(1,Math.floor(w*factor)),height=Math.max(1,Math.floor(h*factor));
  return {width,height,factor};
}
export function rasterSize(w,h,dpi){
  if(!DPI_CHOICES.includes(dpi))throw Error("Resolución inválida.");
  const {width,height,factor}=fitPixels(w*dpi/72,h*dpi/72);
  return {width,height,scale:dpi/72*factor,dpi:dpi*factor,limited:factor<.99999};
}
export function grayscaleRGBA(data){
  if(data.length%4)throw Error("Datos de imagen inválidos.");
  for(let i=0;i<data.length;i+=4){const y=Math.round(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]);data[i]=data[i+1]=data[i+2]=y;}
  return data;
}
export function imagePlacement(width,height,{paper="a4",orientation="auto",dpi=150,margin=0}={}){
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||!DPI_CHOICES.includes(dpi)||!Number.isFinite(margin)||margin<0||margin>50)throw Error("Configuración de imagen inválida.");
  const sizes={a3:[297,420],a4:[210,297],a5:[148,210],letter:[215.9,279.4]};
  const mm=72/25.4,m=margin*mm;let w,h;
  if(paper==="original"){w=width*72/dpi+2*m;h=height*72/dpi+2*m;}
  else{
    if(!sizes[paper]||!["auto","portrait","landscape"].includes(orientation))throw Error("Formato de papel inválido.");
    [w,h]=sizes[paper].map(n=>n*mm);
    if(orientation==="landscape"||orientation==="auto"&&width>height)[w,h]=[h,w];
  }
  if(Math.min(w,h)<=2*m)throw Error("El margen no deja espacio para la imagen.");
  const scale=Math.min((w-2*m)/width,(h-2*m)/height);
  const dw=width*scale,dh=height*scale;
  return {w,h,x:(w-dw)/2,y:(h-dh)/2,width:dw,height:dh};
}
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function entrySize(data){return data instanceof Blob?data.size:data.byteLength;}
export function checkBudget(count,size){
  if(count>MAX_FILES||size>MAX_BYTES)throw Error("Límite de esta operación: "+MAX_FILES+" archivos o 180 MiB. Reduce la selección o la resolución.");
}
// Stored (uncompressed) ZIP. JPEG and PNG are already compressed.
export async function makeZip(entries){
  if(!entries.length)throw Error("No hay archivos para empaquetar.");
  let total=0;for(const e of entries){total+=entrySize(e.data);checkBudget(entries.length,total);}
  const encoder=new TextEncoder(),chunks=[],central=[],names=new Set();let offset=0,centralSize=0;
  const header=(n,sig)=>{const a=new Uint8Array(n),v=new DataView(a.buffer);v.setUint32(0,sig,true);return [a,v];};
  for(const entry of entries){
    if(!/^[A-Za-z0-9._-]{1,140}$/.test(entry.name)||entry.name==="."||entry.name===".."||names.has(entry.name))throw Error("Nombre de archivo ZIP inválido o duplicado.");
    names.add(entry.name);
    const name=encoder.encode(entry.name),size=entrySize(entry.data),bytes=entry.data instanceof Blob?new Uint8Array(await entry.data.arrayBuffer()):new Uint8Array(entry.data.buffer,entry.data.byteOffset,entry.data.byteLength);
    const crc=crc32(bytes),[local,l]=header(30,0x04034b50),[dir,d]=header(46,0x02014b50);
    l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,size,true);l.setUint32(22,size,true);l.setUint16(26,name.length,true);
    d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,size,true);d.setUint32(24,size,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);
    chunks.push(local,name,entry.data);central.push(dir,name);offset+=local.length+name.length+size;centralSize+=dir.length+name.length;
  }
  const [end,e]=header(22,0x06054b50);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...chunks,...central,end],{type:"application/zip"});
}
// Restrict JPEG optimization to ordinary RGB/Gray images without orientation,
// ICC or Adobe transform metadata. Unknown JPEG encodings are left untouched.
export function safeJpeg(bytes,width,height,components){
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return false;
  let i=2,sof=false,jfif=false;
  while(i<bytes.length){
    if(bytes[i++]!==255)return false;while(bytes[i]===255)i++;
    const marker=bytes[i++];if(marker===0xda)return sof&&jfif;
    if(marker===0xd9||i+1>=bytes.length)return false;
    const length=bytes[i]*256+bytes[i+1],start=i+2,end=i+length;
    if(length<2||end>bytes.length)return false;
    if(marker>=0xe1&&marker<=0xef)return false;
    if(marker===0xe0){if(String.fromCharCode(...bytes.slice(start,start+5))!=="JFIF\0")return false;jfif=true;}
    if(marker===0xc0||marker===0xc1||marker===0xc2){
      if(length<8||bytes[start]!==8||bytes[start+1]*256+bytes[start+2]!==height||bytes[start+3]*256+bytes[start+4]!==width||bytes[start+5]!==components)return false;
      sof=true;
    }
    i=end;
  }
  return false;
}
