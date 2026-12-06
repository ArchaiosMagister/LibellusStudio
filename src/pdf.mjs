import {paginate,selection,rawBoxForVisual,foldBooklet,unfoldHalves} from "./core.mjs";
import {inspectFont} from "./fonts.mjs";
const MM=72/25.4;
const sizes={a4:[297*MM,210*MM],a3:[420*MM,297*MM],a5:[210*MM,148*MM],letter:[279.4*MM,215.9*MM]};
export function geometry(page){
  const c=page.getCropBox(),m=page.getMediaBox();
  const x=Math.max(c.x,m.x),y=Math.max(c.y,m.y);
  const width=Math.min(c.x+c.width,m.x+m.width)-x,height=Math.min(c.y+c.height,m.y+m.height)-y;
  const rotation=((page.getRotation().angle%360)+360)%360;
  if(![x,y,width,height].every(Number.isFinite)||![0,90,180,270].includes(rotation)||width<=0||height<=0)throw Error("Caja o giro de página no válido.");
  return {box:{x,y,width,height},rotation,width:rotation%180?height:width,height:rotation%180?width:height};
}
export function describe(docs,options){
  if(!["auto","single","double"].includes(options.input))throw Error("Formato de entrada no válido.");
  if(!Number.isFinite(options.cut)||options.cut<10||options.cut>90)throw Error("La separación debe estar entre el 10 y el 90 %.");
  if(!Number.isFinite(options.margin)||options.margin<0||options.margin>30||!Number.isFinite(options.gutter)||options.gutter<0||options.gutter>30)throw Error("Los márgenes deben estar entre 0 y 30 mm.");
  const items=[];
  for(const [docIndex,doc] of docs.entries()){
    const pages=doc.getPages(),gs=pages.map(geometry);
    const mode=options.mode==="unbooklet"?"double":options.input==="auto"?(gs.every(g=>g.width/g.height>1.15)?"double":"single"):options.input;
    if(options.mode==="unbooklet"&&gs.some(g=>g.width<=g.height))throw Error("Para deshacer la imposición se necesitan caras horizontales.");
    const logical=[];
    for(const [index,g] of gs.entries()){
      const ranges=mode==="double"?[[0,0,g.width*options.cut/100,g.height],[g.width*options.cut/100,0,g.width,g.height]]:[[0,0,g.width,g.height]];
      for(const v of ranges){
        logical.push({docIndex,index,page:pages[index],rotation:g.rotation,box:rawBoxForVisual(g.box,g.rotation,v),width:v[2]-v[0],height:v[3]-v[1],visual:[v[0]/g.width,v[1]/g.height,v[2]/g.width,v[3]/g.height],label:logical.length+1});
      }
    }
    const ordered=options.mode==="unbooklet"?unfoldHalves(logical,options.signature,options.rtl).map((p,i)=>({...p,label:i+1})):logical;
    const rotate=options.rotatePages?.trim()?new Set(selection(options.rotatePages,ordered.length)):new Set();
    const angle=Number(options.rotateAngle||90);
    if(rotate.size&&![90,180,270].includes(angle))throw Error("Giro no válido.");
    for(const i of rotate){const p=ordered[i];ordered[i]={...p,rotation:(p.rotation+angle)%360,width:angle%180?p.height:p.width,height:angle%180?p.width:p.height};}
    const selected=selection(options.range||"",ordered.length);
    const excluded=new Set(options.excluded?.[docIndex]||[]);
    items.push(...selected.map(i=>ordered[i]).filter(p=>!excluded.has(p.label)));
  }
  return items;
}
export function makePlan(docs,options){
  const items=describe(docs,options);
  const single=options.mode==="split"||options.mode==="unbooklet";
  const sides=paginate(items,single?"split":options.mode,options.signature,options.rtl,options.preserveBack);
  const first=items[0];
  const size=options.paper==="original"?(single?[first.width,first.height]:[2*first.width,first.height]):sizes[options.paper];
  if(!size)throw Error("Formato de papel desconocido.");
  const [w,h]=single&&options.paper!=="original"?[size[1],size[0]]:size;
  if(options.margin*MM*2>=h||options.margin*MM*2+(single?0:options.gutter*MM)>=w)throw Error("Los márgenes son demasiado grandes.");
  const folded=options.mode==="booklet"?foldBooklet(sides,items,options.signature,options.rtl,options.preserveBack):null;
  if(options.numberPages&&h<=12.5*MM+9)throw Error("El papel es demasiado bajo para el pie de página.");
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Dimensiones de salida no válidas.");
  const numbers=new Map(items.map((p,i)=>[p,i+1]));
  const creep=options.mode==="booklet"?Number(options.creep||0):0;
  if(!Number.isFinite(creep)||creep<0||creep>5)throw Error("La compensación debe estar entre 0 y 5 mm.");
  const groupSheets=new Map((folded?.groups||[]).map(g=>[g.group,g.sheets]));
  const plan={items,sides,w,h,folded,numbers,creep,groupSheets};
  if(creep)for(const side of sides)for(const [i,p] of side.slots.entries())if(p)placement(plan,options,side,i,p);
  return plan;
}
// Shift the contents, never the physical fold or the page-number centre.
export function placement(plan,options,side,i,p){
  const margin=options.margin*MM,gap=side.slots.length===1?0:options.gutter*MM;
  const cellW=(plan.w-2*margin-gap)/side.slots.length,cellH=plan.h-2*margin;
  const sheets=plan.groupSheets?.get(side.group)||1;
  const shift=plan.creep&&side.slots.length===2&&sheets>1?plan.creep*MM*(side.sheet-1)/(sheets-1):0;
  const scale=Math.min((cellW-2*shift)/p.width,cellH/p.height);
  if(!(scale>0))throw Error("Área de impresión insuficiente para la compensación.");
  const vw=p.width*scale,vh=p.height*scale;
  const x=margin+i*(cellW+gap)+(cellW-vw)/2+(i===0?shift:-shift),y=margin+(cellH-vh)/2;
  const dx=p.rotation===180||p.rotation===270?vw:0,dy=p.rotation===90||p.rotation===180?vh:0;
  return {x:x+dx,y:y+dy,scale,shift};
}
export async function renderSides(PDFLib,plan,options,sides){
  const {PDFDocument,degrees,rgb}=PDFLib;
  const out=await PDFDocument.create();
  const cache=new Map();
  let footerFont;
  if(options.numberPages){
    if(!options.fontBytes||!options.fontkit)throw Error("Selecciona una fuente para la numeración.");
    const info=inspectFont(options.fontBytes,options.fontkit,options.footerFont==="palatino");
    out.registerFontkit(options.fontkit);
    footerFont=await out.embedFont(options.fontBytes,{subset:info.subset});
  }
  for(const side of sides){
    const target=out.addPage([plan.w,plan.h]);
    const margin=options.margin*MM,gap=side.slots.length===1?0:options.gutter*MM;
    const cellW=(plan.w-2*margin-gap)/side.slots.length,cellH=plan.h-2*margin;
    if(cellW<=0||cellH<=0)throw Error("Área de impresión insuficiente.");
    for(const [i,p] of side.slots.entries()){
      if(!p)continue;
      if(p.page.node.Contents()){
      let embedded=cache.get(p);
      if(!embedded){embedded=await out.embedPage(p.page,p.box);cache.set(p,embedded);}
      const {x,y,scale}=placement(plan,options,side,i,p);
      target.drawPage(embedded,{x,y,xScale:scale,yScale:scale,rotate:degrees(-p.rotation)});
      }
      if(footerFont&&!(options.skipCover&&plan.numbers.get(p)===1)){
        const number=plan.numbers.get(p),text=number+" | "+plan.items.length,size=9;
        const center=plan.w*(i+.5)/side.slots.length,width=footerFont.widthOfTextAtSize(text,size);
        if(width+4>plan.w/side.slots.length)throw Error("El papel es demasiado estrecho para la numeración de 9 pt.");
        target.drawText(text,{x:center-width/2,y:12.5*MM,size,font:footerFont,color:rgb(0,0,0)});
      }
    }
    if(options.marks&&side.slots.length===2){
      const x=plan.w/2,ink=rgb(0.55,0.55,0.55);
      target.drawLine({start:{x,y:0},end:{x,y:3*MM},thickness:0.35,color:ink});
      target.drawLine({start:{x,y:plan.h-3*MM},end:{x,y:plan.h},thickness:0.35,color:ink});
    }
  }
  out.setCreator("Libellus");out.setProducer("Libellus / pdf-lib");
  return out.save();
}
export async function generate(PDFLib,docs,options){
  const plan=makePlan(docs,options),files=[];
  const booklet=options.mode==="booklet";
  async function renderSet(sides,prefix){
    if(options.manual&&booklet){
      let backs=sides.filter(s=>s.side==="Reverso");
      if(options.reverseBacks)backs.reverse();
      files.push({suffix:prefix+"anversos",bytes:await renderSides(PDFLib,plan,options,sides.filter(s=>s.side==="Anverso"))});
      files.push({suffix:prefix+"reversos",bytes:await renderSides(PDFLib,plan,options,backs)});
    }else{
      const suffix=prefix||{booklet:"folleto",two:"doble",split:"separado",unbooklet:"lectura"}[options.mode];
      files.push({suffix:suffix.replace(/_$/,""),bytes:await renderSides(PDFLib,plan,options,sides)});
    }
  }
  await renderSet(plan.sides,"");
  if(booklet&&options.separateSignatures&&plan.folded.groups.length>1){
    const width=String(plan.folded.groups.length).length;
    for(const g of plan.folded.groups)await renderSet(plan.sides.filter(s=>s.group===g.group),"cuadernillo_"+String(g.group).padStart(Math.max(2,width),"0")+"_");
  }
  return files;
}

export async function generateProof(PDFLib,docs,options,count=2){
  if(options.mode!=="booklet")throw Error("La prueba parcial sólo se aplica a folletos.");
  if(![1,2].includes(count))throw Error("Selecciona una o dos hojas.");
  const plan=makePlan(docs,options),sides=plan.sides.filter(s=>s.group===1&&s.sheet<=count);
  if(options.manual){
    const backs=sides.filter(s=>s.side==="Reverso");
    if(options.reverseBacks)backs.reverse();
    return [{suffix:"prueba_anversos",bytes:await renderSides(PDFLib,plan,options,sides.filter(s=>s.side==="Anverso"))},{suffix:"prueba_reversos",bytes:await renderSides(PDFLib,plan,options,backs)}];
  }
  return [{suffix:"prueba",bytes:await renderSides(PDFLib,plan,options,sides)}];
}
export async function calibration(PDFLib,options){
  const {PDFDocument,StandardFonts,rgb}=PDFLib,doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  const paper=options.paper==="original"?"a4":options.paper,[w,h]=sizes[paper]||sizes.a4;
  const ink=rgb(.1,.1,.1),gray=rgb(.5,.5,.5),pw=w/2;
  for(let i=1;i<=8;i++){
    const p=doc.addPage([pw,h]);
    const text=(s,y,size=12)=>p.drawText(s,{x:(pw-font.widthOfTextAtSize(s,size))/2,y,size,font,color:ink});
    const line=(x,y,x2,y2)=>p.drawLine({start:{x,y},end:{x:x2,y:y2},thickness:1,color:gray});
    for(const d of [5,10,15].map(x=>x*MM))p.drawRectangle({x:d,y:d,width:pw-2*d,height:h-2*d,borderColor:gray,borderWidth:.5});
    text("ARRIBA",h-40,11);line(pw/2,h-95,pw/2,h-52);line(pw/2,h-52,pw/2-9,h-64);line(pw/2,h-52,pw/2+9,h-64);
    text("LIBELLUS",h*.65,14);text(String(i),h*.46,48);text(i===1?"PORTADA":i===8?"CONTRAPORTADA":"PAGINA "+i,h*.33,13);
    text("ABAJO",35,11);text((i%2===0)!==Boolean(options.rtl)?"PAGINA IZQUIERDA":"PAGINA DERECHA",h*.22,10);
    text("Guias: 5, 10 y 15 mm",h*.16,10);
  }
  const opts={...options,mode:"booklet",input:"single",paper,margin:0,gutter:0,range:"",excluded:[],rotatePages:"",signature:0,preserveBack:false,separateSignatures:false,numberPages:false,creep:0};
  return generate(PDFLib,[doc],opts);
}
