// Font data stays on this device. No proprietary font is shipped.
export function embeddingFlags(bytes){
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(v.byteLength<12)throw Error("Fuente OpenType/TrueType no válida.");
  const tag=v.getUint32(0);
  if(tag!==0x00010000&&tag!==0x4f54544f&&tag!==0x74727565)throw Error("Selecciona una fuente individual TTF u OTF (no una colección TTC).");
  const count=v.getUint16(4);
  if(12+count*16>v.byteLength)throw Error("Tabla de fuentes no válida.");
  for(let i=0;i<count;i++){
    const p=12+i*16;
    if(v.getUint32(p)===0x4f532f32){
      const offset=v.getUint32(p+8),length=v.getUint32(p+12);
      if(length<10||offset+length>v.byteLength)throw Error("Tabla OS/2 no válida.");
      return v.getUint16(offset+8);
    }
  }
  throw Error("No se pueden verificar los permisos de incrustación de esta fuente.");
}
export function inspectFont(bytes,fontkit,exact=false){
  const flags=embeddingFlags(bytes);
  const allowEditable=!(flags&0x0002)&&((flags&0x000e)===0||Boolean(flags&0x0008));
  if(!allowEditable||(flags&0x0200))throw Error("La licencia de incrustación indicada por la fuente no permite este PDF editable.");
  const parsed=fontkit.create(bytes);
  if(!parsed||typeof parsed.hasGlyphForCodePoint!=="function")throw Error("Fuente individual no válida.");
  const family=String(parsed.familyName||""),style=String(parsed.subfamilyName||""),name=String(parsed.fullName||family);
  if(exact&&(!/^palatino linotype$/i.test(family.trim())||!/^regular$/i.test(style.trim())))throw Error("Selecciona Palatino Linotype Regular, no otra familia ni una variante en negrita o cursiva.");
  for(const c of "0123456789 |")if(!parsed.hasGlyphForCodePoint(c.codePointAt(0)))throw Error("La fuente no contiene todos los caracteres del pie.");
  return {name,subset:!(flags&0x0100)};
}
let dbPromise;
function openDB(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
    const req=indexedDB.open("archaiosmagister-libellus-local-font",1);
    req.onupgradeneeded=()=>req.result.createObjectStore("fonts");
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("Almacenamiento de fuentes bloqueado."));
  }).catch(e=>{dbPromise=null;throw e;});
  return dbPromise;
}
export async function savedFont(){
  const db=await openDB();
  return new Promise((resolve,reject)=>{const req=db.transaction("fonts","readonly").objectStore("fonts").get("palatino");req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);});
}
export async function storeFont(value){
  const db=await openDB();
  return new Promise((resolve,reject)=>{const tx=db.transaction("fonts","readwrite"),store=tx.objectStore("fonts");if(value)store.put(value,"palatino");else store.delete("palatino");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error("No se pudo guardar la fuente."));});
}
