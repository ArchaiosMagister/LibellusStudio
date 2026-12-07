// Fixed-width Word tables. Each cell constrains a contiguous range of grid
// columns, including merged cells. Never decrease the run font sizes.
export function allocateTableWidths(original,constraints,target){
  const n=original.length;
  if(!n||!Number.isInteger(target)||target<1||original.some(w=>!Number.isFinite(w)||w<=0))throw Error("Cuadrícula de tabla no válida.");
  const byEnd=Array.from({length:n+1},()=>[]);
  for(let i=0;i<n;i++)byEnd[i+1].push({start:i,min:40});
  for(const c of constraints){
    if(!Number.isInteger(c.start)||!Number.isInteger(c.end)||c.start<0||c.end>n||c.start>=c.end||!Number.isFinite(c.min)||c.min<0)throw Error("Celda de tabla no válida.");
    byEnd[c.end].push({start:c.start,min:Math.ceil(c.min)});
  }
  // Prefix constraints form a DAG. Its longest path is the minimum possible
  // total width; unlike proportional scaling, merged cells are not ignored.
  const prefix=[0];
  for(let j=1;j<=n;j++)prefix[j]=Math.max(...byEnd[j].map(c=>prefix[c.start]+c.min));
  const minTotal=prefix[n];
  if(minTotal>target)return {widths:null,minTotal};
  const widths=Array.from({length:n},(_,i)=>prefix[i+1]-prefix[i]),remaining=target-minTotal,total=original.reduce((a,b)=>a+b,0);
  let weights=original.map((w,i)=>Math.max(0,w*target/total-widths[i])),sum=weights.reduce((a,b)=>a+b,0);
  if(!sum){weights=original;sum=total;}
  const extra=weights.map(w=>remaining*w/sum);
  extra.forEach((v,i)=>{widths[i]+=Math.floor(v);});
  const remainder=target-widths.reduce((a,b)=>a+b,0);
  const order=extra.map((x,i)=>({i,f:x%1})).sort((a,b)=>b.f-a.f||a.i-b.i);
  for(let i=0;i<remainder;i++)widths[order[i].i]++;
  return {widths,minTotal};
}
const children=(e,ns,name)=>Array.from(e?.children||[]).filter(n=>n.namespaceURI===ns&&n.localName===name);
const child=(e,ns,name)=>children(e,ns,name)[0]||null;
const num=(e,ns,key="val",fallback=0)=>{const a=e?.getAttributeNS(ns,key);return a&&/^-?\d+$/.test(a)?Number(a):fallback;};
const put=(e,ns,key,value)=>e.setAttributeNS(ns,"w:"+key,String(value));
const bool=(e,ns)=>!["0","false","off"].includes(e?.getAttributeNS(ns,"val")||"1");
function readProps(e,ns,base){
  if(!e)return base;
  const p={...base},f=child(e,ns,"rFonts"),family=f?.getAttributeNS(ns,"hAnsi")||f?.getAttributeNS(ns,"ascii");
  if(family)p.family=family;
  const size=num(child(e,ns,"sz"),ns,"val",0);if(size>0&&size<=400)p.size=size;
  for(const [key,tag] of [["bold","b"],["italic","i"],["caps","caps"],["smallCaps","smallCaps"]])if(child(e,ns,tag))p[key]=bool(child(e,ns,tag),ns);
  if(child(e,ns,"spacing"))p.spacing=num(child(e,ns,"spacing"),ns);
  if(child(e,ns,"w"))p.width=Math.max(1,num(child(e,ns,"w"),ns,"val",100))/100;
  return p;
}
function styleResolver(styles,ns){
  const root=styles?.documentElement,defaults=child(child(child(root,ns,"docDefaults"),ns,"rPrDefault"),ns,"rPr");
  const base=readProps(defaults,ns,{family:"",size:22,bold:false,italic:false,caps:false,smallCaps:false,spacing:0,width:1});
  const map=new Map(children(root,ns,"style").map(s=>[s.getAttributeNS(ns,"styleId"),s]));
  const defaultP=children(root,ns,"style").find(s=>s.getAttributeNS(ns,"type")==="paragraph"&&s.getAttributeNS(ns,"default")==="1")?.getAttributeNS(ns,"styleId");
  function style(id,props,seen=new Set()){
    if(!id||seen.has(id)||!map.has(id)||seen.size>30)return props;
    seen.add(id);const s=map.get(id),parent=child(s,ns,"basedOn")?.getAttributeNS(ns,"val");
    return readProps(child(s,ns,"rPr"),ns,style(parent,props,seen));
  }
  return (p,r)=>{
    const pp=child(p,ns,"pPr"),rp=child(r,ns,"rPr");
    const a=style(child(pp,ns,"pStyle")?.getAttributeNS(ns,"val")||defaultP,base);
    const b=style(child(rp,ns,"rStyle")?.getAttributeNS(ns,"val"),a);
    return readProps(rp,ns,b);
  };
}
function estimate(c,props){
  const wide=/[MWŒÆΩΜ]/u.test(c),narrow=/[ilIjtfr.,:;!]/u.test(c),mark=/\p{M}/u.test(c);
  return mark?0:props.size*10*(wide?.95:narrow?.36:.62)*(props.bold?1.08:1);
}
function cellMinimum(cell,tablePr,ns,resolve,measure){
  const pr=child(cell,ns,"tcPr"),cm=child(pr,ns,"tcMar"),tm=child(tablePr,ns,"tblCellMar");
  let padding=0;
  for(const [key,alt] of [["left","start"],["right","end"]]){
    const a=child(cm,ns,key)||child(cm,ns,alt)||child(tm,ns,key)||child(tm,ns,alt);
    padding+=Math.max(0,num(a,ns,"w",108));
  }
  const noWrap=child(pr,ns,"noWrap"),whole=noWrap&&bool(noWrap,ns);
  let longest=0;
  for(const p of Array.from(cell.getElementsByTagNameNS(ns,"p"))){
    const ind=child(child(p,ns,"pPr"),ns,"ind");
    const indent=Math.max(0,num(ind,ns,"left",num(ind,ns,"start")))+Math.max(0,num(ind,ns,"right",num(ind,ns,"end")));
    let word=0;
    const finish=()=>{longest=Math.max(longest,word+indent);word=0;};
    for(const r of Array.from(p.getElementsByTagNameNS(ns,"r"))){
      const props=resolve(p,r);
      for(const node of Array.from(r.children)){
        if(node.namespaceURI!==ns)continue;
        if(["br","tab","cr"].includes(node.localName)){finish();continue;}
        if(node.localName!=="t")continue;
        for(let c of String(node.textContent||"").normalize("NFC")){
          if(!whole&&/[\s\u00ad]/u.test(c)&&c!=="\u00a0"){finish();continue;}
          if(props.caps)c=c.toUpperCase();
          let w=measure?.(c,props);
          if(!Number.isFinite(w)||w<0)w=estimate(c,props);
          word+=Math.max(0,w*props.width+props.spacing);
        }
      }
    }
    finish();
  }
  return Math.ceil(longest*1.04+padding+15);
}
export function fitFixedTable(table,ns,original,target,styles,measure){
  const pr=child(table,ns,"tblPr"),grid=child(table,ns,"tblGrid"),resolve=styleResolver(styles,ns),rows=children(table,ns,"tr"),cells=[];
  if(!rows.length||rows.length!==table.getElementsByTagNameNS(ns,"tr").length||table.getElementsByTagNameNS(ns,"drawing").length||table.getElementsByTagNameNS(ns,"pict").length||child(pr,ns,"tblCellSpacing"))throw Error("Tabla con estructura, dibujos o separación de celdas complejos; elige reducción proporcional.");
  const constraints=[];
  for(const row of rows){
    const rp=child(row,ns,"trPr"),before=num(child(rp,ns,"gridBefore"),ns),after=num(child(rp,ns,"gridAfter"),ns);
    let pos=before;const rowCells=[];
    if(pos<0||after<0||pos+after>=original.length)throw Error("Cuadrícula de fila no válida.");
    for(const c of children(row,ns,"tc")){
      const cp=child(c,ns,"tcPr"),span=Math.max(1,num(child(cp,ns,"gridSpan"),ns,"val",1)),end=pos+span;
      if(end>original.length)throw Error("La celda excede la cuadrícula.");
      if(child(cp,ns,"hMerge"))throw Error("Combinación horizontal de tabla no compatible con reajuste seguro.");
      constraints.push({start:pos,end,min:cellMinimum(c,pr,ns,resolve,measure)});
      rowCells.push({c,cp,start:pos,end});pos=end;
    }
    if(!rowCells.length||pos+after!==original.length)throw Error("La fila no cubre toda la cuadrícula declarada.");
    cells.push({rp,before,pos,rowCells});
  }
  const result=allocateTableWidths(original,constraints,target);
  if(!result.widths)return result;
  const widths=result.widths,range=(start,end)=>widths.slice(start,end).reduce((a,b)=>a+b,0),doc=table.ownerDocument;
  const create=(name)=>doc.createElementNS(ns,"w:"+name);
  children(grid,ns,"gridCol").forEach((col,i)=>put(col,ns,"w",widths[i]));
  let tw=child(pr,ns,"tblW");
  if(!tw){tw=create("tblW");const preceding=new Set(["tblStyle","tblpPr","tblOverlap","bidiVisual","tblStyleRowBandSize","tblStyleColBandSize"]);pr.insertBefore(tw,Array.from(pr.children).find(e=>!preceding.has(e.localName))||null);}
  put(tw,ns,"type","dxa");put(tw,ns,"w",target);
  for(const row of cells){
    for(const [tag,start,end] of [["wBefore",0,row.before],["wAfter",row.pos,widths.length]]){
      const e=child(row.rp,ns,tag);if(e){put(e,ns,"type","dxa");put(e,ns,"w",range(start,end));}
    }
    for(const x of row.rowCells){
      let cp=x.cp;if(!cp){cp=create("tcPr");x.c.insertBefore(cp,x.c.firstChild);}
      let cw=child(cp,ns,"tcW");if(!cw){cw=create("tcW");cp.insertBefore(cw,Array.from(cp.children).find(e=>e.localName!=="cnfStyle")||null);}
      put(cw,ns,"type","dxa");put(cw,ns,"w",range(x.start,x.end));
    }
  }
  return result;
}
