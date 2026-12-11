/* Shared DOM optical surface. Uses the pinned upstream shaders and springs.
   No application routes, storage, or academic data. Browser, same document. */
// Bound device pixels before allocating the engine's framebuffers. This is
// independent of the app's layout; oversized surfaces retain CSS and controls.
export function fitsGlassTexture(width,height,dpr=1){
  const scale=Math.min(2,Math.max(1,dpr||1));
  const w=Math.ceil(width*scale),h=Math.ceil(height*scale);
  return w>=2&&h>=2&&w<=4096&&h<=4096&&w*h<=6500000;
}
// GlassCard of the pinned MIT upstream: a stationary, frosted radial
// lens, not a swollen button. Native CSS ink/fill stay in the host app.
// See src/components/liquid-glass/glass-card.tsx at bd3f621.
export function glassCardMaterial(dark=false){
  return {
    strength:1e-4,shadow:0,cursorLight:false,pointerLight:false,
    borderAlpha:dark?.45:0,borderWidth:.95,
    outline:dark?{color:[0,0,0],alpha:.17,width:.1}:undefined,
    tune:{bendCurve:12,bendDepth:.7,saturation:1.5,frostEdge:1},
    refraction:{radial:.065,refract:44,magnify:0,dispersion:0,blurCenter:.35,blurEdge:2.2,
      frost:dark?.62:.85,blur:3,blurMix:1}
  };
}
// GlassLens accepts circular corners. Preserve each CSS pixel radius;
 // for elliptical/percentage corners use the smaller resolved axis.
export function readCardCorners(css,width,height,fallback=0){
  const limit=Math.min(width,height)/2;
  const length=(value,size)=>{
    const m=/^(\d+(?:\.\d+)?)(px|%)$/.exec(value);
    return m?Number(m[1])*(m[2]==='%'?size/100:1):null;
  };
  return ['borderTopLeftRadius','borderTopRightRadius','borderBottomRightRadius','borderBottomLeftRadius'].map(key=>{
    const values=String(css[key]||'').trim().split(/\s+/);
    const x=length(values[0],width),y=length(values[1]??values[0],height);
    return Math.max(0,Math.min(limit,x===null||y===null?fallback:Math.min(x,y)));
  });
}
// Upstream GlassLayer PULSE=.16. Use a short optical echo after a completed
// touch on an opted-in command, not a hold timer or a synthetic click.
export const TOUCH_PULSE=.16;
export function createTouchTap(){
  let candidate=null;
  return {
    begin(id,x,y,rect){
      candidate=null;
      if([x,y,rect.left,rect.top,rect.right,rect.bottom].every(Number.isFinite)&&x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom)
        candidate={id,x,y};
    },
    move(id,x,y){
      if(candidate?.id===id&&(!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(x-candidate.x,y-candidate.y)>10))candidate=null;
    },
    finish(id,x,y,rect){
      if(!candidate||candidate.id!==id)return false;
      const start=candidate;candidate=null;
      return [x,y,rect.left,rect.top,rect.right,rect.bottom].every(Number.isFinite)&&Math.hypot(x-start.x,y-start.y)<=10&&x>=rect.left&&x<=rect.right&&y>=rect.top&&y<=rect.bottom;
    },
    cancel(id){if(id===undefined||candidate?.id===id)candidate=null;}
  };
}
// Native press/hover without redundant GPU wakes. The same pointer ownership
// policy was qualified in Syntaxis bcc5067; no PULL or custom click here.
export function bindNativePress(host,owner,{signal,disabled,update,wake,tap=null,canEcho=()=>false,onEcho=()=>{},clearEcho=()=>false}){
  let hovered=false,pressedId=null;
  const notify=()=>{update(hovered,pressedId!==null);wake();};
  const release=id=>{
    if(pressedId===null||id!==undefined&&id!==pressedId)return false;
    pressedId=null;return true;
  };
  host.addEventListener('pointerenter',event=>{
    const next=event.pointerType==='mouse'&&!disabled();
    if(next!==hovered){hovered=next;notify();}
  },{signal});
  host.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||disabled()||pressedId!==null)return;
    pressedId=event.pointerId;
    if(tap){clearEcho();if(event.pointerType==='touch')tap.begin(event.pointerId,event.clientX,event.clientY,host.getBoundingClientRect());}
    notify();
  },{signal,passive:true});
  host.addEventListener('pointerleave',event=>{
    const changed=hovered;hovered=false;tap?.cancel(event.pointerId);
    const released=release(event.pointerId);
    if(changed||released)notify();
  },{signal});
  for(const type of ['pointerup','pointercancel','blur'])owner.addEventListener(type,event=>{
    const id=type==='blur'?undefined:event.pointerId;
    const echoed=type==='pointerup'&&pressedId===id&&event.pointerType==='touch'&&tap&&canEcho()&&event.target instanceof Node&&host.contains(event.target)&&tap.finish(id,event.clientX,event.clientY,host.getBoundingClientRect());
    tap?.cancel(id);
    if(echoed)onEcho();
    const cleared=type==='blur'&&clearEcho();
    const released=release(id);
    const lostHover=type==='blur'&&hovered;if(lostHover)hovered=false;
    if(released||lostHover||echoed||cleared)notify();
  },{signal,passive:true});
  if(tap)owner.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch')tap.move(event.pointerId,event.clientX,event.clientY);
  },{signal,passive:true});
}

export function mountGlassSurface(host,kind,engine,api,snapshot,options={}){
  const root=host.ownerDocument.documentElement;
  const {action=false,onFailure=()=>{},onReady=()=>{},captureRoot=host.ownerDocument.body,
    theme=()=>root.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'),
    palette={},cardMaterial=false,touchFeedback=false}=options;
  const {stepSpring,SPRINGS,clamp,lerp,smooth,DESIGN_HEIGHT,surfaceColorOf,rgbCss}=api;
  const {drawDom,drawAround}=snapshot;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)return null;
  canvas.setAttribute('aria-hidden','true');
  canvas.dataset.scholaOpticsCanvas='';
  // Do not turn a sticky, absolute or fixed toolbar into a relative one.
  const staticPosition=getComputedStyle(host).position==='static';
  if(staticPosition)host.dataset.scholaPositionStatic='';
  host.dataset.scholaOpticsHost=kind;
  host.prepend(canvas);
  const filters=kind==='filters',accordion=kind==='accordion',tabs=kind==='tabs'||filters,button=kind==='button'||kind==='button-group',toast=kind==='toast',panel=kind==='panel'||toast||accordion,clear=kind==='navigation'||kind==='control'||panel;
  const card=cardMaterial&&kind==='panel';
  let hovered=false,pressed=false,disposed=false,ready=false,w=host.offsetWidth,h=host.offsetHeight,selection=null,pulse=0,touchPulse=0;
  const tap=button&&touchFeedback&&!action?createTouchTap():null;
  const clearEcho=()=>{const had=touchPulse>0;touchPulse=0;return had;};
  const cancelTouch=()=>{tap?.cancel();return clearEcho();};
  const disabled=()=>host.matches(':disabled,[aria-disabled="true"]');
  let phase=host.dataset.updateState;
  const press={x:0,v:0},sx={x:0,v:0},sy={x:0,v:0};
  const apart=()=>action&&w>=h*2.7&&h>0&&!['busy','pending','success'].includes(host.dataset.updateState);
  const drop={x:apart()?1:0,v:0},arrive={x:1,v:0};
  const travel=Array.from({length:4},()=>({x:0,v:0}));
  let target=null,traveling=false,paintKey='',paintNear;
  const controller=new AbortController(),signal=controller.signal;
  const color=value=>engine.resolveColor(value).slice(0,3);
  const dirty=()=>{if(!disposed){paintKey='';view.dirty=true;engine.wake();}};
  const repaint=()=>{if(!disposed){paintKey='';view.repaint=true;engine.wake();}};
  const measureTabs=(snap=false)=>{
    if(!tabs)return;
    const choices=host.querySelectorAll(filters?'button[aria-pressed="true"],button[role="radio"][aria-checked="true"]':'[role="tab"][aria-selected="true"]');
    // A single selection is represented by one lens. Zero/multiple selected
    // options must not leave the previous optical pill on the screen.
    if(choices.length!==1){
      selection=null;target=null;traveling=false;ready=false;
      delete host.dataset.scholaOpticsReady;delete host.dataset.scholaTabsMoving;
      canvas.style.visibility='hidden';
      return;
    }
    const selected=choices[0];
    const r=selected.getBoundingClientRect(),b=host.getBoundingClientRect();
    const next=[r.left-b.left+r.width/2,r.top-b.top+r.height/2,r.width/2,r.height/2];
    if(!target||snap||selected===selection){
      // A genuine layout change is not a change of option.
      if(!target||snap||target.some((v,i)=>Math.abs(v-next[i])>.5)){
        next.forEach((v,i)=>{travel[i].x=v;travel[i].v=0;});
      }
    }
    selection=selected;target=next;
  };
  const pageBox=(rect,padX,padY,W,H)=>({left:rect.left-padX,top:rect.top-padY,width:W,height:H});
  const skip=el=>el.hasAttribute('data-schola-optics-canvas')||
    el.hasAttribute('data-glass-skip')||(!tabs&&el===host)||
    (tabs&&el.matches(filters?'button[aria-pressed],button[role="radio"][aria-checked]':'[role="tab"]')&&host.contains(el))||
    (accordion&&el.classList.contains('portal-help-tile'))||!!view.near?.includes(el);
  const view={
    canvas,ctx,dirty:true,visible:!accordion&&!filters,button,pull:false,
    step(dt,still){
      if(disposed)return false;
      if(toast){
        // ARRIVE de GlassToast: masa 1, rigidez 256, amortiguación 19.2.
        if(still||!view.visible){arrive.x=1;arrive.v=0;host.style.removeProperty('--schola-toast-scale');return false;}
        const active=stepSpring(arrive,1,{omega:16,zeta:.6},dt);
        if(active)host.style.setProperty('--schola-toast-scale',String(Math.max(.75,arrive.x)));
        else host.style.removeProperty('--schola-toast-scale');
        return active;
      }
      if(tabs&&target){
        if(still)target.forEach((v,i)=>{travel[i].x=v;travel[i].v=0;});
        const active=still?false:travel.map((spring,i)=>stepSpring(spring,target[i],SPRINGS.slide,dt)).some(Boolean);
        if(traveling!==active){
          traveling=active;
          if(active)host.dataset.scholaTabsMoving='';
          else delete host.dataset.scholaTabsMoving;
          view.dirty=true;
        }
        return active;
      }
      if(!button)return false;
      if(tap&&(still||!view.visible||disabled()||host.ownerDocument.hidden))cancelTouch();
      if(still){for(const s of [press,sx,sy])s.x=s.v=0;drop.x=apart()?1:0;drop.v=pulse=0;return false;}
      const greeting=pulse>0||touchPulse>0;pulse=Math.max(0,pulse-dt);touchPulse=Math.max(0,touchPulse-dt);
      const a=stepSpring(press,pressed||greeting?1:0,SPRINGS.press,dt);
      const b=stepSpring(sx,hovered||greeting?1:0,SPRINGS.hoverX,dt);
      const c=stepSpring(sy,hovered||greeting?1:0,SPRINGS.hoverY,dt);
      const separate=apart();
      const d=action&&stepSpring(drop,separate?1:0,separate?SPRINGS.dropletOut:SPRINGS.dropletIn,dt);
      return a||b||c||d||greeting;
    },
    lens(refresh){
      if(disposed)return null;
      const rect=host.getBoundingClientRect();
      if(refresh){w=host.offsetWidth;h=host.offsetHeight;}
      if(w<2||h<2||tabs&&!target)return null;
      // Conservar el respaldo CSS en paneles grandes; contabilizar también
      // el margen de sombra/elasticidad y la densidad real del framebuffer.
      if(!fitsGlassTexture(w+28,h+48,window.devicePixelRatio)||accordion&&h>Math.min(1100,innerHeight*1.5)){
        ready=false;delete host.dataset.scholaOpticsReady;
        canvas.style.visibility='hidden';return null;
      }
      if(canvas.style.visibility==='hidden')canvas.style.removeProperty('visibility');
      // Reservar sombra y elasticidad sin producir scroll horizontal a 320 px.
      const padX=Math.max(0,Math.min(14,Math.floor(rect.left),Math.floor(innerWidth-rect.right)));
      const padY=Math.max(0,Math.min(12,Math.floor(rect.top+scrollY)));
      const width=w+2*padX,height=h+padY+(card?padY:Math.max(14,Math.min(36,h*.65)));
      const pc=clamp(press.x);
      let cx=w/2,cy=h/2,hx=w/2,hy=h/2;
      if(tabs){[cx,cy,hx,hy]=travel.map(s=>s.x);}
      else if(button){hx+=w*.035*pc+h*.035*sx.x;hy+=h*.035*pc+h*.055*sy.x;}
      // Geometría de GlassLayer (DROPLET_GAP=.25): la gota de acción se
      // separa al descansar y vuelve al cuerpo durante la operación.
      const t=action&&w>=h*2.7?clamp(drop.x,0,1.06):0;
      const pull=h*1.25*t;
      hx=Math.max(.5,hx-pull/2);
      const droplet=t>.001?{x:w/2-h/2,r:hy,k:h*.34*smooth(0,.15,t)*(1-smooth(.8,1,t))}:undefined;
      const unit=Math.max(1,tabs?target[3]*2:Math.min(h,56))/DESIGN_HEIGHT;
      const themeName=theme(),dark=themeName!=='light';
      const neutral=dark?(palette.darkNeutral||'#2a281f'):(palette.lightNeutral||'#fffdf3');
      const background=surfaceColorOf(host.parentElement);
      const surface=color(background);
      const computed=getComputedStyle(host);
      // Conserva la jerarquía cromática y el contraste de la portada.
      const accent=computed.getPropertyValue('--glass-selected').trim()||
        (dark?(palette.darkAccent||'#e8d58d'):(palette.lightAccent||'#e4d28c'));
      const tint=clear||tabs&&traveling?neutral:action?
        computed.getPropertyValue('--head-ink').trim()||accent:accent;
      const box=pageBox(rect,padX,padY,width,height);
      const radius=tabs||button?999:Math.min(h/2,parseFloat(computed.borderTopLeftRadius)||24);
      const material=card?glassCardMaterial(dark):null;
      const corners=card?readCardCorners(computed,w,h,radius):undefined;
      const bevel=lerp(DESIGN_HEIGHT*.42,62,pc);
      return {
        left:-padX-host.clientLeft,top:-padY-host.clientTop,width,height,unit,
        cx:padX+cx,cy:padY+cy,hx,hy,radius,corners,bodyX:-pull/2,droplet,
        bevel:Math.min(bevel,radius/unit*1.2),shadow:.12*lerp(.55,1,pc),
        shadowSoftness:34*lerp(.6,1,pc),shadowOffset:22*lerp(.5,1,pc),
        strength:1,color:color(tint),surface,edgeClear:.2,cursorLight:true,
        border:color(dark?(palette.darkBorder||'#e8d58d'):(palette.lightBorder||'#756019')),borderAlpha:clear?.18:.12,borderWidth:1,
        ...(material?{strength:material.strength,shadow:material.shadow,cursorLight:material.cursorLight,pointerLight:material.pointerLight,
          border:[1,1,1],borderAlpha:material.borderAlpha,borderWidth:material.borderWidth,outline:material.outline,tune:material.tune}:{}),
        screenX:rect.left+cx,screenY:rect.top+cy,scale:toast?Math.max(.5,rect.width/w):1,
        reflection:card?undefined:{
          height:tabs?target[3]*2:Math.min(h,56),
          paint(around,reach){
            try{drawAround(around,captureRoot,box,reach,{skip,onStale:repaint});}
            catch{onFailure();}
          }
        },
        refraction:{
          paint(back){
            // La textura procede del DOM real. El contenido interactivo sigue
            // siendo HTML; se excluye la propia lente para no duplicar sus rótulos.
            // El mismo fondo durante los muelles no se captura ni se sube otra vez.
            // Se invalida por scroll, cambios del DOM/tema, tamaño, imágenes o cohesión.
            const key=[back.canvas.width,back.canvas.height,box.left.toFixed(2),box.top.toFixed(2),
              width,height,themeName,rgbCss(surface)].join('|');
            if(key===paintKey&&paintNear===view.near)return false;
            paintKey=key;paintNear=view.near;
            back.save();
            try{
              back.fillStyle=rgbCss(surface);
              back.fillRect(0,0,width,height);
              drawDom(back,captureRoot,{origin:box,
                region:{left:box.left,top:box.top,right:box.left+width,bottom:box.top+height},
                skip,onStale:repaint,cacheKey:themeName});
            }catch{onFailure();}
            finally{back.restore();}
          },
          refract:lerp(44,37,pc),magnify:0,dispersion:.12,blurCenter:.35,blurEdge:2.2,
          frost:accordion?.89:panel?(dark?.94:.92):clear?(dark?.72:.52):tabs&&traveling?.35:.93,
          blur:accordion?10.25:panel?3:clear?1.5:0,
          ...(material?material.refraction:{})
        }
      };
    },
    drawn(){
      if(disposed)return;
      if(!ready){ready=true;host.dataset.scholaOpticsReady=tabs?'tabs':'surface';}
      onReady();
    },
    lost(){delete host.dataset.scholaOpticsReady;delete host.dataset.scholaTabsMoving;onFailure();}
  };
  const ro=new ResizeObserver(()=>{cancelTouch();measureTabs(true);dirty();});
  const io=new IntersectionObserver(([entry])=>{
    if(toast&&entry.isIntersecting&&!view.visible){arrive.x=.8;arrive.v=0;}
    view.visible=entry.isIntersecting;if(!view.visible)cancelTouch();dirty();
  });
  const mo=new MutationObserver(()=>{
    if(tap&&disabled())cancelTouch();
    measureTabs(false);
    if(action&&host.dataset.updateState!==phase){
      phase=host.dataset.updateState;
      if(phase==='success'){pulse=.22;engine.light(view,{press:true,brief:true});}
    }
    dirty();
  });
  ro.observe(host);io.observe(host);
  mo.observe(host,{subtree:tabs,attributes:true,attributeFilter:['aria-selected','aria-pressed','aria-checked','disabled','aria-disabled','data-update-state'],childList:true});
  // Se conservan las acciones, el foco, el teclado y el área táctil nativos.
  if(button)bindNativePress(host,window,{
    signal,disabled,tap,
    canEcho:()=>view.visible&&!disabled()&&!host.ownerDocument.hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches,
    onEcho:()=>{touchPulse=TOUCH_PULSE;},clearEcho,
    update:(h,p)=>{hovered=h;pressed=p;},wake:()=>engine.wake()
  });
  if(tap)host.ownerDocument.addEventListener('visibilitychange',()=>{if(cancelTouch())engine.wake();},{signal});
  window.addEventListener('scroll',()=>{if(tap)cancelTouch();repaint();},{signal,passive:true,capture:true});
  measureTabs(true);
  engine.add(view);
  return {invalidate:dirty,dispose(){
    if(disposed)return;
    disposed=true;controller.abort();ro.disconnect();io.disconnect();mo.disconnect();
    engine.remove(view);canvas.remove();host.style.removeProperty('--schola-toast-scale');
    delete host.dataset.scholaOpticsHost;delete host.dataset.scholaOpticsReady;delete host.dataset.scholaTabsMoving;delete host.dataset.scholaPositionStatic;
  }};
}
