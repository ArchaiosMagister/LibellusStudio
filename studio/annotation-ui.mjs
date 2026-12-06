import {validateAnnotation,normalizeRect,arrowHead} from "./annotation.mjs";
const names={pan:"Desplazar",text:"Texto",image:"Imagen",highlight:"Resaltado",underline:"Subrayado",ink:"Trazo",line:"Línea",arrow:"Flecha",rect:"Rectángulo",ellipse:"Elipse"};
const lines=new Set(["underline","line","arrow","ink"]);
export function createAnnotationEditor(api){
  const {$,element}=api,overlay=$("annotationOverlay"),panel=$("annotationPanel");
  let id=null,shown=null,dims=null,kind="pan",zoom=1,asset=null,gesture=null,expanded=false;
  const pages=()=>api.model().pages;
  const current=()=>pages().find(p=>p.id===id)||null;
  const note=text=>{$("annotationMessage").textContent=text;};
  const allButtons=()=>panel.querySelectorAll("button,input,textarea,select");
  function visible(){return panel.open&&!panel.classList.contains("inactive-tool")&&panel.getClientRects().length>0;}
  function cancelGesture(){const g=gesture;gesture=null;if(g&&overlay.hasPointerCapture(g.pointer))overlay.releasePointerCapture(g.pointer);eraseGhost();}
  function dropPreview(){
    cancelGesture();shown=null;dims=null;for(const c of $("annotationPreview").querySelectorAll("canvas"))c.width=c.height=1;
    $("annotationPreview").replaceChildren();overlay.width=overlay.height=1;$("annotationViewport").hidden=true;
  }
  function exitExpanded(){
    cancelGesture();expanded=false;panel.classList.remove("annotation-expanded");document.body.classList.remove("annotation-expanded-body");$("annotationExpand").textContent="Pantalla completa";
  }
  function reset(){
    dropPreview();exitExpanded();id=null;asset=null;zoom=1;kind="pan";$("markImageName").textContent="Sin imagen seleccionada.";$("markText").value="";note("");
  }
  function setZoom(z){
    zoom=Math.max(1,Math.min(3,z));const stage=$("annotationStage");
    stage.style.width=Math.round(zoom*100)+"%";stage.style.maxWidth=Math.round(850*zoom)+"px";
    $("annotationZoomReset").textContent=Math.round(zoom*100)+" %";
  }
  function refresh(){
    const list=pages();
    if(!current())id=list[0]?.id||null;
    const p=current(),n=list.length,index=list.findIndex(q=>q.id===id),busy=api.busy();
    if(gesture&&(busy||!visible()||shown!==p))cancelGesture();
    if(shown&&shown!==p)dropPreview();
    $("annotationPage").max=Math.max(1,n);$("annotationPage").value=index>=0?index+1:1;$("annotationTotal").textContent=n;
    for(const e of allButtons())e.disabled=busy||!p;
    $("annotationPrev").disabled=busy||index<=0;$("annotationNext").disabled=busy||index<0||index>=n-1;$("annotationSelected").disabled=busy||!api.model().selected.size;
    $("annotationUndo").disabled=busy||!api.model().past.length;$("annotationRedo").disabled=busy||!api.model().future.length;
    $("annotationZoomOut").disabled=busy||!shown||zoom<=1;$("annotationZoomIn").disabled=busy||!shown||zoom>=3;$("annotationZoomReset").disabled=busy||!shown;$("annotationExpand").disabled=busy||!shown;
    $("annotationOptions").hidden=kind==="pan";
    $("markTextFields").hidden=kind!=="text";$("markImageFields").hidden=kind!=="image";$("markColorRow").hidden=kind==="image";$("markStrokeRow").hidden=!lines.has(kind)&&kind!=="rect"&&kind!=="ellipse";$("markFillRow").hidden=kind!=="rect"&&kind!=="ellipse";
    $("markFontHint").hidden=$("markFont").value!=="palatino"||api.hasLocalFont();
    for(const b of panel.querySelectorAll("[data-mark]"))b.setAttribute("aria-pressed",String(b.dataset.mark===kind));
    overlay.classList.toggle("drawing",kind!=="pan"&&!busy&&!!shown);
    overlay.style.pointerEvents=kind==="pan"||busy||!shown?"none":"auto";
    $("annotationHint").textContent=!p?"Añade documentos para editar sus páginas.":!shown?"Abre la página "+(index+1)+" para editarla.":kind==="pan"?"Desplaza la página o elige una herramienta.":kind==="ink"?"Dibuja con el dedo, lápiz o ratón.":lines.has(kind)?"Arrastra desde el inicio hasta el final del trazo.":"Arrastra para delimitar el área de "+names[kind].toLowerCase()+".";
    const marks=(p?.ops||[]).map((op,i)=>({op,i})).filter(x=>x.op.type==="annotation");
    $("annotationListSummary").textContent="Anotaciones de esta página ("+marks.length+")";
    const root=$("annotationList");root.replaceChildren();
    for(const {op,i} of marks){
      const row=element("div",undefined,"annotation-list-row"),label=element("span",names[op.kind]+(op.kind==="text"?" · "+op.text.replaceAll("\n"," ").slice(0,50):"")),remove=element("button","Quitar");
      remove.type="button";remove.disabled=busy;remove.setAttribute("aria-label","Quitar "+names[op.kind].toLowerCase()+" "+(i+1));remove.onclick=()=>void change(()=>api.model().removeAnnotation(p.id,i));row.append(label,remove);root.append(row);
    }
    $("annotationClear").disabled=busy||!marks.length;
    if(!p)exitExpanded();
    setZoom(zoom);
  }
  async function show(nextId=id){
    if(api.busy()||!visible())return;
    if(nextId)id=nextId;
    const p=current();if(!p){refresh();return;}
    dropPreview();api.setBusy(true);note("Cargando página…");
    try{
      const doc=await api.composePage(p),canvas=await api.render(doc);
      if(!pages().includes(p)){canvas.width=canvas.height=1;throw Error("La página ha cambiado.");}
      dims=api.dimensions(p);shown=p;overlay.width=canvas.width;overlay.height=canvas.height;
      $("annotationPreview").append(canvas);$("annotationViewport").hidden=false;note("");
    }catch(e){note("No se pudo abrir la página: "+e.message);}
    finally{api.setBusy(false);}
  }
  async function change(action){
    if(api.busy())return;try{const changed=action();api.changed(changed);if(changed)await show();}catch(e){note(e.message);}
  }
  function openSelected(){
    if(api.busy())return;
    const p=api.model().chosen()[0]||current()||pages()[0];if(p)return show(p.id);
  }
  function goto(index){if(api.busy())return;const p=pages()[index];if(p)void show(p.id);else refresh();}
  function switchKind(value){
    if(api.busy()||!Object.hasOwn(names,value))return;cancelGesture();kind=value;
    $("markColor").value=value==="highlight"?"#ffe13a":value==="text"?"#000000":"#bb2835";
    $("markOpacity").value=value==="highlight"?"35":"100";$("markStroke").value=value==="underline"?"1.5":"2";
    eraseGhost();refresh();note("");
  }
  function readNumber(control){
    const e=$(control);if(e.value===""||!e.checkValidity()||!Number.isFinite(Number(e.value)))throw Error("Revisa los valores de la herramienta.");return Number(e.value);
  }
  function settings(){
    const op={type:"annotation",kind,color:$("markColor").value,opacity:readNumber("markOpacity")/100,stroke:lines.has(kind)||kind==="rect"||kind==="ellipse"?readNumber("markStroke"):2};
    if(kind==="text"){op.text=$("markText").value;op.font=$("markFont").value;op.size=readNumber("markSize");if(!op.text.trim())throw Error("Escribe el texto antes de delimitar su caja.");if(op.font==="palatino"&&!api.hasLocalFont())throw Error("Importa Palatino Linotype Regular en Numeración de páginas.");}
    if(kind==="image"){if(!asset)throw Error("Selecciona una imagen antes de delimitar su área.");op.asset=asset.id;}
    if(kind==="rect"||kind==="ellipse")op.fill=$("markFill").checked;
    return op;
  }
  function point(e){
    const b=overlay.getBoundingClientRect(),clamp=v=>Math.max(0,Math.min(1,v));
    return [clamp((e.clientX-b.left)/b.width),clamp((e.clientY-b.top)/b.height)];
  }
  function eraseGhost(){overlay.getContext("2d")?.clearRect(0,0,overlay.width,overlay.height);}
  function ghost(){
    eraseGhost();if(!gesture||!dims)return;
    const {op,points}=gesture,ctx=overlay.getContext("2d"),[w,h]=dims;
    ctx.save();ctx.scale(overlay.width/w,overlay.height/h);ctx.lineWidth=op.stroke;ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle=op.color;ctx.fillStyle=op.color;ctx.globalAlpha=op.opacity;
    const a=points[0].map((v,i)=>v*dims[i]),last=points.at(-1),b=last.map((v,i)=>v*dims[i]);
    if(lines.has(op.kind)){
      ctx.beginPath();ctx.moveTo(...a);
      const path=op.kind==="underline"?[[b[0],a[1]]]:op.kind==="ink"?points.slice(1).map(p=>p.map((v,i)=>v*dims[i])):[b];
      for(const q of path)ctx.lineTo(...q);ctx.stroke();
      if(op.kind==="arrow"){for(const q of arrowHead(a,b,op.stroke)){ctx.beginPath();ctx.moveTo(...b);ctx.lineTo(...q);ctx.stroke();}}
    }else{
      const r=normalizeRect(points[0],last),x=r[0]*w,y=r[1]*h,rw=(r[2]-r[0])*w,rh=(r[3]-r[1])*h;
      if(op.kind==="highlight")ctx.fillRect(x,y,rw,rh);
      else if(op.kind==="ellipse"){ctx.beginPath();ctx.ellipse(x+rw/2,y+rh/2,Math.max(.01,rw/2),Math.max(.01,rh/2),0,0,Math.PI*2);if(op.fill)ctx.fill();ctx.stroke();}
      else if(op.kind==="rect"){if(op.fill)ctx.fillRect(x,y,rw,rh);ctx.strokeRect(x,y,rw,rh);}
      else{ctx.globalAlpha=1;ctx.strokeStyle="#bb2835";ctx.setLineDash([4,3]);ctx.lineWidth=1;ctx.strokeRect(x,y,rw,rh);}
    }
    ctx.restore();
  }
  overlay.onpointerdown=e=>{
    if(api.busy()||!shown||shown!==current()||kind==="pan"||e.button!==0||gesture||e.isPrimary===false)return;
    try{const op=settings(),p=point(e);gesture={pointer:e.pointerId,page:shown,op,points:[p,p]};e.preventDefault();overlay.setPointerCapture(e.pointerId);note("");ghost();}
    catch(error){note(error.message);}
  };
  overlay.onpointermove=e=>{
    if(!gesture||gesture.pointer!==e.pointerId)return;e.preventDefault();
    const p=point(e),points=gesture.points;
    if(gesture.op.kind==="ink"){
      const q=points.at(-1);if(Math.hypot((p[0]-q[0])*dims[0],(p[1]-q[1])*dims[1])>=.5&&points.length<1199)points.push(p);
    }else points[1]=p;
    ghost();
  };
  async function finish(e,commit){
    if(!gesture||gesture.pointer!==e.pointerId)return;
    const g=gesture;gesture=null;eraseGhost();
    if(!commit||api.busy()||g.page!==current())return;
    const p=point(e),op=g.op;
    if(op.kind==="ink"){if(g.points.length<1200)g.points.push(p);op.points=g.points;}
    else if(lines.has(op.kind))op.points=[g.points[0],op.kind==="underline"?[p[0],g.points[0][1]]:p];
    else op.rect=normalizeRect(g.points[0],p);
    try{
      validateAnnotation(op);
      if(op.rect&&((op.rect[2]-op.rect[0])*dims[0]<2||(op.rect[3]-op.rect[1])*dims[1]<2))throw Error("Delimita un área un poco mayor.");
      if(op.points&&op.kind!=="ink"&&Math.hypot((op.points[1][0]-op.points[0][0])*dims[0],(op.points[1][1]-op.points[0][1])*dims[1])<2)throw Error("El trazo es demasiado corto.");
      api.setBusy(true);note("Aplicando anotación…");
      const next={...g.page,ops:[...(g.page.ops||[]),op]};
      // Validate exact PDF bytes (font, layout, image and coordinates) before
      // recording an undoable transaction.
      await (await api.composePage(next)).save();
      api.changed(api.model().applyEdits([[g.page.id,op]]));
      api.setBusy(false);await show(g.page.id);if(shown===current())note("Anotación aplicada.");
    }catch(error){note(error.message);if(api.busy())api.setBusy(false);}
  }
  overlay.onpointerup=e=>void finish(e,true);overlay.onpointercancel=e=>void finish(e,false);overlay.onlostpointercapture=e=>void finish(e,false);
  $("annotationOpen").onclick=()=>void show();
  $("annotationSelected").onclick=()=>void openSelected();
  $("annotationPage").onchange=()=>goto(Math.floor(Number($("annotationPage").value))-1);
  $("annotationPrev").onclick=()=>goto(pages().findIndex(p=>p.id===id)-1);$("annotationNext").onclick=()=>goto(pages().findIndex(p=>p.id===id)+1);
  for(const b of panel.querySelectorAll("[data-mark]"))b.onclick=()=>switchKind(b.dataset.mark);
  $("markFont").onchange=refresh;
  $("markImage").onchange=async e=>{
    const file=e.target.files[0];e.target.value="";if(!file||api.busy())return;
    // A failed replacement must not leave the previous image armed.
    cancelGesture();asset=null;$("markImageName").textContent="Sin imagen seleccionada.";api.releaseUnusedImages();api.setBusy(true);
    try{asset=await api.importImage(file);$("markImageName").textContent=asset.name+(asset.limited?" · resolución reducida":"");note("Imagen lista. Delimita su área.");}catch(error){note(error.message+" Selecciona otra imagen.");}finally{api.setBusy(false);}
  };
  $("annotationUndo").onclick=()=>void change(()=>api.model().undo());$("annotationRedo").onclick=()=>void change(()=>api.model().redo());
  $("annotationClear").onclick=()=>{if(current()&&confirm("¿Quitar todas las anotaciones de esta página? Se conservan sus otros cambios."))void change(()=>api.model().clearAnnotations(id));};
  $("annotationZoomOut").onclick=()=>{setZoom(zoom-.25);refresh();};$("annotationZoomIn").onclick=()=>{setZoom(zoom+.25);refresh();};$("annotationZoomReset").onclick=()=>{setZoom(1);refresh();};
  $("annotationExpand").onclick=()=>{if(expanded)exitExpanded();else{expanded=true;panel.classList.add("annotation-expanded");document.body.classList.add("annotation-expanded-body");$("annotationExpand").textContent="Salir";}};
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&expanded)exitExpanded();});
  panel.addEventListener("toggle",()=>{if(!visible())exitExpanded();else if(!shown&&pages().length&&!api.busy())void openSelected();});
  return {refresh,reset,openSelected,exitExpanded,assetId:()=>asset?.id};
}
