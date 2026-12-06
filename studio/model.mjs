// Stable page-instance IDs and bounded, reversible history.
export const MAX_WORKSPACE_PAGES=2000;
export class Workspace{
  constructor(limit=60){this.pages=[];this.selected=new Set();this.past=[];this.future=[];this.next=1;this.limit=limit;}
  snapshot(){return {pages:this.pages,selected:new Set(this.selected)};}
  // References in both history directions are live. Only assets that
  // cannot be reached by any undo/redo operation may be released.
  resourceUsage(){
    const sources=new Set(),images=new Set(),seen=new Set();
    for(const pages of [this.pages,...this.past.map(s=>s.pages),...this.future.map(s=>s.pages)]){
      for(const p of pages){
        if(seen.has(p))continue;seen.add(p);
        if(p.source!==null)sources.add(p.source);
        for(const op of p.ops||[])if(op.type==="annotation"&&op.kind==="image")images.add(op.asset);
      }
    }
    return {sources,images};
  }
  restore(s){this.pages=s.pages;this.selected=new Set(s.selected);}
  change(pages,selected=this.selected){
    if(pages.length>MAX_WORKSPACE_PAGES)throw Error("Máximo "+MAX_WORKSPACE_PAGES+" páginas en el espacio de trabajo.");
    if(pages.length===this.pages.length&&pages.every((p,i)=>p===this.pages[i]))return false;
    this.past.push(this.snapshot());if(this.past.length>this.limit)this.past.shift();
    this.future=[];this.pages=pages;const ids=new Set(pages.map(p=>p.id));this.selected=new Set([...selected].filter(id=>ids.has(id)));return true;
  }
  instance(p){return Object.freeze({...p,id:"p"+this.next++});}
  insert(sources,afterSelection=false){
    if(sources.some(s=>!Number.isSafeInteger(s.count)||s.count<0)||this.pages.length+sources.reduce((n,s)=>n+s.count,0)>MAX_WORKSPACE_PAGES)throw Error("Máximo "+MAX_WORKSPACE_PAGES+" páginas en el espacio de trabajo.");
    const added=sources.flatMap(({source,count})=>Array.from({length:count},(_,index)=>this.instance({source,index,turn:0})));
    if(!added.length)return false;
    const at=afterSelection&&this.selected.size?this.pages.findLastIndex(p=>this.selected.has(p.id))+1:this.pages.length;
    return this.change([...this.pages.slice(0,at),...added,...this.pages.slice(at)],new Set(added.map(p=>p.id)));
  }
  toggle(id){if(!this.pages.some(p=>p.id===id))return;if(this.selected.has(id))this.selected.delete(id);else this.selected.add(id);}
  select(ids){const valid=new Set(this.pages.map(p=>p.id));this.selected=new Set(ids.filter(id=>valid.has(id)));}
  all(){this.select(this.pages.map(p=>p.id));}
  none(){this.selected.clear();}
  chosen(){return this.pages.filter(p=>this.selected.has(p.id));}
  remove(){return this.change(this.pages.filter(p=>!this.selected.has(p.id)),new Set());}
  duplicate(){
    if(this.pages.length+this.selected.size>MAX_WORKSPACE_PAGES)throw Error("Máximo "+MAX_WORKSPACE_PAGES+" páginas en el espacio de trabajo.");
    const ids=new Set(),pages=this.pages.flatMap(p=>{if(!this.selected.has(p.id))return [p];const q=this.instance({...p,bookmark:undefined});ids.add(q.id);return [p,q];});
    return this.change(pages,ids);
  }
  rotate(degrees){
    if(![90,-90,180].includes(degrees))throw Error("Giro no válido.");
    return this.change(this.pages.map(p=>this.selected.has(p.id)?turned(p,degrees):p));
  }
  applyEdits(entries){
    const mapping=new Map(entries);
    if(!mapping.size)throw Error("Selecciona páginas para editar.");
    return this.change(this.pages.map(p=>{
      if(!mapping.has(p.id))return p;
      return Object.freeze({...p,ops:Object.freeze([...(p.ops||[]),freezeEdit(mapping.get(p.id))])});
    }));
  }
  setBookmark(id,title){
    if(typeof title!=="string"||title.length>160||/[\u0000-\u001f\u007f]/.test(title))throw Error("Marcador inválido.");
    title=title.trim();
    const page=this.pages.find(p=>p.id===id);if(!page)throw Error("Página no disponible.");
    if((page.bookmark||"")===title)return false;
    return this.change(this.pages.map(p=>p===page?Object.freeze({...p,bookmark:title||undefined}):p));
  }
  removeAnnotation(id,index){
    const p=this.pages.find(p=>p.id===id);
    if(!Number.isInteger(index)||p?.ops?.[index]?.type!=="annotation")throw Error("La anotación ya no está disponible.");
    const ops=p.ops.filter((_,i)=>i!==index);
    return this.change(this.pages.map(q=>q===p?Object.freeze({...p,ops:ops.length?Object.freeze(ops):undefined}):q));
  }
  clearAnnotations(id){
    return this.change(this.pages.map(p=>{if(p.id!==id||!p.ops?.some(o=>o.type==="annotation"))return p;const ops=p.ops.filter(o=>o.type!=="annotation");return Object.freeze({...p,ops:ops.length?Object.freeze(ops):undefined});}));
  }
  clearEdits(ids=this.selected){
    return this.change(this.pages.map(p=>ids.has(p.id)&&p.ops?.length?Object.freeze({...p,ops:undefined}):p));
  }
  reverse(){return this.change([...this.pages].reverse());}
  reverseSelected(){
    const block=this.chosen().reverse();let i=0;
    return this.change(this.pages.map(p=>this.selected.has(p.id)?block[i++]:p));
  }
  keepSelected(){
    const block=this.chosen();if(!block.length)throw Error("Selecciona al menos una página.");
    return this.change(block);
  }
  selectParity(parity){
    if(parity!=="odd"&&parity!=="even")throw Error("Paridad no válida.");
    this.select(this.pages.filter((p,i)=>(i%2===0)===(parity==="odd")).map(p=>p.id));
  }
  selectSource(source){this.select(this.pages.filter(p=>p.source===source).map(p=>p.id));}
  interleave(firstCount,{scope="all",reverseBacks=false,rotateBacks=false}={}){
    if(scope!=="all"&&scope!=="selection")throw Error("Ámbito no válido.");
    const block=scope==="selection"?this.chosen():this.pages;
    const plan=interleavePasses(block,firstCount,{reverseBacks,rotateBacks});
    const ids=new Set(block.map(p=>p.id));
    if(scope==="all")return this.change(plan,ids);
    let at=0;return this.change(this.pages.map(p=>ids.has(p.id)?plan[at++]:p),ids);
  }
  step(delta){
    if(delta!==-1&&delta!==1)throw Error("Movimiento no válido.");
    const pages=[...this.pages],indices=Array.from({length:pages.length},(_,i)=>i);
    if(delta===1)indices.reverse();
    for(const i of indices){const j=i+delta;if(j>=0&&j<pages.length&&this.selected.has(pages[i].id)&&!this.selected.has(pages[j].id))[pages[i],pages[j]]=[pages[j],pages[i]];}
    return this.change(pages);
  }
  moveBefore(target,after=false,ids=this.selected){
    if(ids.has(target))return false;
    const block=this.pages.filter(p=>ids.has(p.id)),rest=this.pages.filter(p=>!ids.has(p.id));
    const i=rest.findIndex(p=>p.id===target);if(i<0||!block.length)return false;
    rest.splice(i+(after?1:0),0,...block);return this.change(rest,ids);
  }
  moveTo(position){
    const block=this.chosen(),rest=this.pages.filter(p=>!this.selected.has(p.id));
    if(!block.length)return false;
    if(!Number.isInteger(position)||position<1||position>rest.length+1)throw Error("Posición de destino: 1–"+(rest.length+1)+".");
    rest.splice(position-1,0,...block);return this.change(rest);
  }
  blank(width=595.28,height=841.89){
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error("Tamaño de página inválido.");
    const p=this.instance({source:null,width,height,turn:0}),i=this.selected.size?this.pages.findLastIndex(p=>this.selected.has(p.id))+1:this.pages.length;
    return this.change([...this.pages.slice(0,i),p,...this.pages.slice(i)],new Set([p.id]));
  }
  undo(){if(!this.past.length)return false;this.future.push(this.snapshot());this.restore(this.past.pop());return true;}
  redo(){if(!this.future.length)return false;this.past.push(this.snapshot());this.restore(this.future.pop());return true;}
}
export function splitPages(pages,size){
  if(!pages.length)throw Error("No hay páginas.");
  if(!Number.isInteger(size)||size<1)throw Error("Indica un número entero de páginas por archivo.");
  const parts=[];for(let i=0;i<pages.length;i+=size)parts.push(pages.slice(i,i+size));return parts;
}

// Respect the boundary of two contiguous source documents even if their lengths
// disagree. Validation must reject incompatible passes, not silently split one.
export function inferFrontCount(pages){
  if(pages.length<2)return pages.length;
  const first=pages[0].source,boundary=pages.findIndex(p=>p.source!==first);
  if(first!==null&&boundary>0&&pages[boundary].source!==null&&pages.slice(boundary).every(p=>p.source===pages[boundary].source)){
    return boundary;
  }
  return Math.ceil(pages.length/2);
}
export function interleavePasses(pages,firstCount,{reverseBacks=false,rotateBacks=false}={}){
  if(!Array.isArray(pages)||pages.length<2)throw Error("Se necesitan al menos dos páginas para intercalar.");
  if(!Number.isInteger(firstCount)||firstCount<1||firstCount>=pages.length)throw Error("Indica el número de anversos del primer bloque.");
  const fronts=pages.slice(0,firstCount),backs=pages.slice(firstCount);
  if(fronts.length<backs.length||fronts.length>backs.length+1)throw Error("Los anversos deben igualar a los reversos o tener una página más. Comprueba los dos bloques.");
  if(reverseBacks)backs.reverse();
  const result=[];
  for(let i=0;i<fronts.length;i++){
    result.push(fronts[i]);
    if(i<backs.length){
      const p=backs[i];
      result.push(rotateBacks?turned(p,180):p);
    }
  }
  return result;
}
// Separate groups with semicolons. Within a group keep the specified order.
// No overlap is accepted: the user must explicitly duplicate a page in the organizer.
export function splitIntervals(pages,spec){
  if(!pages.length)throw Error("No hay páginas.");
  if(typeof spec!=="string"||!spec.trim())throw Error("Escribe los intervalos separados por punto y coma.");
  const groups=spec.split(";");if(groups.length>100)throw Error("Máximo 100 archivos por operación.");
  const seen=new Set(),parts=[];
  for(const group of groups){
    const part=[];
    for(const term of group.split(",")){
      const m=term.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
      if(!m)throw Error("Intervalo inválido: "+(term.trim()||"(vacío)"));
      const a=Number(m[1]),b=Number(m[2]||m[1]);
      if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a||b>pages.length)throw Error("Intervalo fuera de límites: "+term.trim());
      for(let i=a;i<=b;i++){
        if(seen.has(i))throw Error("La página "+i+" aparece más de una vez.");
        seen.add(i);part.push(pages[i-1]);
      }
    }
    parts.push(part);
  }
  return {parts,omitted:pages.length-seen.size};
}
export function splitParity(pages){
  if(!pages.length)throw Error("No hay páginas.");
  return [pages.filter((p,i)=>i%2===0),pages.filter((p,i)=>i%2===1)].filter(p=>p.length);
}

function turned(p,degrees){
  const angle=(degrees+360)%360;
  return p.ops?.length?Object.freeze({...p,ops:Object.freeze([...p.ops,Object.freeze({type:"rotate",angle})])}):Object.freeze({...p,turn:(p.turn+angle)%360});
}

function freezeEdit(op){
  const copy={...op};
  if(Array.isArray(copy.rect))copy.rect=Object.freeze([...copy.rect]);
  if(Array.isArray(copy.points))copy.points=Object.freeze(copy.points.map(p=>Object.freeze([...p])));
  return Object.freeze(copy);
}
