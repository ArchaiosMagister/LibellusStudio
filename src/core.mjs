// Motor puro: no depende del navegador ni de pdf-lib.
export function paginate(pages, mode="booklet", signature=0, rtl=false, preserveBack=false) {
  if (!pages.length) throw Error("No hay páginas seleccionadas.");
  if (!["booklet","two","split"].includes(mode)) throw Error("Operación desconocida.");
  if (signature && (!Number.isInteger(signature)||signature<4||signature%4)) throw Error("El tamaño del cuadernillo debe ser múltiplo de cuatro.");
  if (mode==="split") return pages.map((p,i)=>({group:1,sheet:i+1,side:"",slots:[p]}));
  const result=[];
  const pair=(a,b)=>rtl?[b,a]:[a,b];
  if(mode==="two"){
    for(let i=0;i<pages.length;i+=2) result.push({group:1,sheet:Math.floor(i/4)+1,side:i%4===0?"Anverso":"Reverso",slots:pair(pages[i],pages[i+1]??null)});
    return result;
  }
  const chunk=signature||Math.ceil(pages.length/4)*4;
  for(let offset=0,group=1;offset<pages.length;offset+=chunk,group++){
    const p=pages.slice(offset,offset+chunk);
    const keepBack=preserveBack&&offset+chunk>=pages.length&&pages.length>1;
    while(p.length%4){if(keepBack)p.splice(p.length-1,0,null);else p.push(null);}
    for(let i=0;i<p.length/4;i++){
      result.push({group,sheet:i+1,side:"Anverso",slots:pair(p[p.length-1-2*i],p[2*i])});
      result.push({group,sheet:i+1,side:"Reverso",slots:pair(p[2*i+1],p[p.length-2-2*i])});
    }
  }
  return result;
}
export function selection(spec,count){
  if(!Number.isInteger(count)||count<1)throw Error("El PDF no contiene páginas.");
  if(!spec.trim())return Array.from({length:count},(_,i)=>i);
  const out=[],seen=new Set();
  for(const s of spec.split(",")){
    const m=s.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if(!m)throw Error("Intervalo inválido: "+s);
    const a=Number(m[1]),b=Number(m[2]||m[1]);
    if(a<1||b<a||b>count)throw Error("Intervalo fuera de límites: "+s);
    for(let i=a;i<=b;i++)if(!seen.has(i)){seen.add(i);out.push(i-1);}
  }
  return out;
}
export function rawBoxForVisual(box,rotation,visual){
  const {x,y,width:w,height:h}=box;
  const [l,b,r,t]=visual;
  const corners=[[l,b],[r,b],[l,t],[r,t]].map(([u,v])=>{
    if(rotation===90)return [x+w-v,y+u];
    if(rotation===180)return [x+w-u,y+h-v];
    if(rotation===270)return [x+v,y+h-u];
    return [x+u,y+v];
  });
  return {left:Math.min(...corners.map(p=>p[0])),bottom:Math.min(...corners.map(p=>p[1])),right:Math.max(...corners.map(p=>p[0])),top:Math.max(...corners.map(p=>p[1]))};
}

// Reconstrucción independiente del algoritmo de imposición; cada página apunta a una mitad física.
export function foldBooklet(sides,expected,signature=0,rtl=false,preserveBack=false){
  const fail=reason=>{throw Error("Imposición incorrecta: "+reason);};
  if(!Array.isArray(expected)||!expected.length||expected.some(p=>p==null))fail("selección de páginas vacía o inválida.");
  if(signature&&(!Number.isInteger(signature)||signature<4||signature%4))fail("tamaño de cuadernillo inválido.");
  const capacity=signature||Math.ceil(expected.length/4)*4;
  const groups=[];let offset=0,source=0,padding=0,sheets=0;
  const firstSlot=rtl?0:1,otherSlot=1-firstSlot;
  while(offset<expected.length){
    const group=groups.length+1, wanted=expected.slice(offset,offset+capacity), count=wanted.length;
    const padded=Math.ceil(count/4)*4, numberOfSheets=padded/4;
    const faces=sides.slice(source,source+2*numberOfSheets);
    if(faces.length!==2*numberOfSheets)fail("faltan caras en el cuadernillo "+group+".");
    for(let i=0;i<faces.length;i++){
      const face=faces[i];
      if(!face||face.group!==group||face.sheet!==Math.floor(i/2)+1||face.side!==(i%2?"Reverso":"Anverso")||!Array.isArray(face.slots)||face.slots.length!==2)fail("orden de hojas o caras en el cuadernillo "+group+".");
    }
    const reading=[];
    const get=(i,slot)=>({face:faces[i],faceIndex:source+i,slot,item:faces[i].slots[slot]});
    for(let i=0;i<faces.length;i+=2)reading.push(get(i,firstSlot),get(i+1,otherSlot));
    for(let i=faces.length-2;i>=0;i-=2)reading.push(get(i+1,firstSlot),get(i,otherSlot));
    for(let i=0;i<padded;i++){
      const keepBack=preserveBack&&offset+count===expected.length&&expected.length>1;
      const target=keepBack?(i===padded-1?wanted[count-1]:i<count-1?wanted[i]:null):(i<count?wanted[i]:null);
      if(reading[i].item!==target)fail("página ausente, repetida, desplazada o blanco incorrecto en el cuadernillo "+group+", posición "+(i+1)+".");
    }
    const pair=(left,right)=>rtl?[right,left]:[left,right];
    const spreads=[pair(null,reading[0])];
    for(let i=1;i<reading.length-1;i+=2)spreads.push(pair(reading[i],reading[i+1]));
    spreads.push(pair(reading.at(-1),null));
    groups.push({group,count,padding:padded-count,sheets:numberOfSheets,reading,spreads});
    padding+=padded-count;sheets+=numberOfSheets;source+=faces.length;offset+=count;
  }
  if(source!==sides.length)fail("sobran caras de impresión.");
  return {groups,pages:expected.length,padding,sheets};
}

// Entrada: mitades físicas de cada cara, izquierda/derecha, anverso/reverso alternados.
// No se intenta adivinar si los blancos pertenecen al original.
export function unfoldHalves(halves,signature=0,rtl=false){
  if(!halves.length||halves.length%4)throw Error("El folleto debe contener un número par de caras completas.");
  if(signature&&(!Number.isInteger(signature)||signature<4||signature%4))throw Error("El tamaño del cuadernillo debe ser múltiplo de cuatro.");
  const capacity=signature||halves.length,reading=[],first=rtl?0:1,other=1-first;
  for(let offset=0;offset<halves.length;offset+=capacity){
    const chunk=halves.slice(offset,offset+capacity);
    for(let i=0;i<chunk.length;i+=4)reading.push(chunk[i+first],chunk[i+2+other]);
    for(let i=chunk.length-4;i>=0;i-=4)reading.push(chunk[i+2+first],chunk[i+other]);
  }
  return reading;
}
