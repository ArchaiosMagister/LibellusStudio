/* Studio's appearance only: no document, export or workspace state is owned here.
   The original optical shader uses procedural material, never PDF/DOCX pixels. */
import {createGlassSession} from './runtime.js';
import {mountGlassSurface,createTouchTap,TOUCH_PULSE} from './surface.js';
export const STYLE_KEY='libellus-studio:v1:glass-style';
export const MODES=new Set(['classic','glass','auto']);
export function readStyle(storage,key=STYLE_KEY){
 try{const value=storage?.getItem(key);return MODES.has(value)?value:'classic';}catch{return 'classic';}
}
export function wantsGlass(choice,{supported=true,motion=false,transparency=false,contrast=false,forced=false,suspended=false}={}){
 return MODES.has(choice)&&choice!=='classic'&&supported&&!transparency&&!contrast&&!forced&&!suspended&&(choice==='glass'||!motion);
}
export const MAX_OPTICS=6,MAX_CARDS=2,MAX_RIMS=5,MAX_MOTIONS=6;
const GROUPS='[data-segments],.segments[data-word-choice],.annotation-tools';
const GPU_GROUPS='[data-segments="printMode"],[data-segments="printInput"],[data-segments="splitMode"],[data-segments="editScope"],[data-segments="convertScope"],[data-segments="wordMode"],[data-segments="wordMargins"],.segments[data-word-choice]';
const COMMANDS='header .header-tools>button,#layoutToggle,#prev,#next,#selectRange,#editPreview,#goNumber,#goMetadata,#annotationPrev,#annotationNext,#annotationZoomIn,#annotationZoomOut,#annotationZoomReset,#printPrev,#printNext,#printZoomIn,#printZoomOut,#printZoomReset,#dismissStatus';
const BUTTONS=COMMANDS+',#home .tool,.segments>button,.annotation-tools>button';
const DISCLOSURES='#splitPanel,#interleavePanel,#numberPanel,#bookletPanel,#conversionPanel,#ocrAdvanced,#ocrPanel,#exportHelp,#metadataPanel,#wordWorkspace details';
// Configuration shells only; never document stages, metadata or exports.
const POPUP_TARGETS='details#splitPanel,details#ocrAdvanced';
const EXCLUDED='#annotationStage,.document-stage,.page-card,#cropStage,#securityPanel,input[type="password"],canvas,iframe';
const VARS=['--studio-rim-x','--studio-rim-y','--studio-rim-w','--studio-rim-h','--studio-rim-radius'];
const GLEAM=['--studio-gleam-x','--studio-gleam-y'];
const FIELD_GLEAM=['--studio-field-light-x','--studio-field-light-y'];
const CARD_GLEAM=['--studio-card-light-x','--studio-card-light-y'];
const COMMAND_GLEAM=['--studio-command-light-x','--studio-command-light-y'];
// Fixed navigation, not document edits, zoom/crop, annotation or export.
export const COMMAND_LIGHT_TARGETS='#workspace button#layoutToggle,#navigation>button:is(#prev,#next)';
export function isNativeCommandLight(node){
 return Boolean(node?.matches?.(COMMAND_LIGHT_TARGETS)&&!node.closest(EXCLUDED+',[hidden],[inert],[data-schola-optics-ready],[data-studio-motion],[data-studio-rim]')&&!node.matches(':disabled,[aria-disabled="true"]')&&!node.querySelector('input,textarea,select,button,a[href],iframe,[contenteditable],canvas,[data-studio-swap-label]'));
}
// Decorative fallback of the pinned .16 s touch pulse. Only the light
// moves; the native button, label and action never participate in WAAPI.
export const CSS_TOUCH_PULSE_MS=Math.round(TOUCH_PULSE*1000);
export function touchRimFrames(){
 return [
  {offset:0,opacity:.72,transform:'scale(.985)'},
  {offset:.18,opacity:.85,transform:'scale(1.015)'},
  {offset:.50,opacity:.42,transform:'scale(1.005)'},
  {offset:1,opacity:0,transform:'none'}
 ];
}
// Public tool search and appearance only. Never read or light a filename,
// security field, page editor, document text or annotation.
const FIELD_TARGETS='#home input#search[type="search"],header select:is(#accent,#glassStyle):not([multiple]):not([size])';
export function isNativeGlassField(node){
 return Boolean(node?.matches?.(FIELD_TARGETS)&&!node.closest(EXCLUDED)&&!node.matches(':disabled,[aria-disabled="true"]'));
}
export function fieldLightOffsets(rect,x,y){
  if(!rect||![rect.left,rect.top,rect.width,rect.height,x,y].every(Number.isFinite)||rect.width<2||rect.height<2||
    x<rect.left||x>rect.left+rect.width||y<rect.top||y>rect.top+rect.height)return null;
  return {x:3*(1-2*(x-rect.left)/rect.width),y:2*(1-2*(y-rect.top)/rect.height)};
}
// Switch upstream bd3f621, default knobBounce=.3. Use the same position
// spring for the existing single painted knob; no new drag or click logic.
export const SWITCH_SPRING=Object.freeze({omega:15,zeta:.7});
export const SWITCH_MS=650;
export function switchCurve(step,count=33){
 const state={x:0,v:0},samples=[];
 for(let i=0;i<count;i++){
  samples.push(state.x.toFixed(5));step(state,1,SWITCH_SPRING,(SWITCH_MS/1000)/(count-1));
 }
 samples.push('1');return 'linear('+samples.join(',')+')';
}
export function studioSnapshot(theme,accent){
 function paint(ctx,box,reach=0){
  const w=box?.width,h=box?.height;
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return;
  const dark=theme()==='dark',color=String(accent());
  const bytes=/^#[0-9a-f]{6}$/i.test(color)?color.slice(1).match(/../g).map(v=>parseInt(v,16)):[187,40,53];
  const g=ctx.createLinearGradient(-reach,-reach,w+reach,h+reach);
  g.addColorStop(0,dark?'rgba(255,255,255,.16)':'rgba(255,255,255,.70)');
  g.addColorStop(.38,'rgba('+bytes.join(',')+',.16)');
  g.addColorStop(.78,dark?'rgba(12,12,12,.06)':'rgba(120,130,140,.08)');
  g.addColorStop(1,dark?'rgba(255,255,255,.13)':'rgba(255,255,255,.45)');
  ctx.save();ctx.fillStyle=g;ctx.fillRect(-reach,-reach,w+2*reach,h+2*reach);ctx.restore();
 }
 return Object.freeze({drawDom(ctx,_root,{origin}){paint(ctx,origin);},drawAround(ctx,_root,box,reach){paint(ctx,box,Math.max(0,Number.isFinite(reach)?reach:0));}});
}
export function parseComputedColor(value){
 if(value==='transparent')return [0,0,0,0];
 const match=/^(rgba?|color)\(([^)]+)\)$/i.exec(String(value).trim());if(!match)return null;
 let body=match[2].trim(),scale=1;
 if(match[1].toLowerCase()==='color'){
  if(!/^srgb\s+/i.test(body))return null;
  body=body.replace(/^srgb\s+/i,'');scale=255;
 }
 const parts=body.split(/[\s,\/]+/).filter(Boolean);
 if(parts.length!==3&&parts.length!==4)return null;
 const component=(v,limit)=>v.endsWith('%')?Number(v.slice(0,-1))*limit/100:Number(v);
 const channels=parts.slice(0,3).map(v=>component(v,scale===255?1:255)*scale);
 const alpha=parts.length===4?component(parts[3],1):1;
 return channels.every(v=>Number.isFinite(v)&&v>=0&&v<=255)&&Number.isFinite(alpha)&&alpha>=0&&alpha<=1?[...channels,alpha]:null;
}
const rgb=parseComputedColor;
const luminance=color=>color.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
export function contrastRatio(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function opticalAlpha(ink,background){
 if(!ink||!background||ink[3]!==1||background[3]!==1||contrastRatio(ink,background)<4.5)return 0;
 const lighter=luminance(ink)>luminance(background),extreme=lighter?255:0;
 const safe=t=>{
  const mix=background.slice(0,3).map(v=>v*(1-t)+extreme*t);
  return (lighter?luminance(mix)<luminance(ink):luminance(mix)>luminance(ink))&&contrastRatio(ink,mix)>=4.5;
 };
 let lo=0,hi=.65;for(let i=0;i<16;i++){const mid=(lo+hi)/2;if(safe(mid))lo=mid;else hi=mid;}
 return Math.floor(lo*100)/100;
}
export function springCurve(step,spring,count=26){
 const state={x:0,v:0},samples=[];
 for(let i=0;i<count;i++){samples.push(state.x.toFixed(5));step(state,1,spring,.44/(count-1));}
 samples.push('1');return 'linear('+samples.join(',')+')';
}
export function arriveFrames(step,spring,{translate=false,seconds=.42}={}){
 const state={x:0,v:0},frames=[];
 for(let i=0;i<28;i++){
  const opacity=Math.min(1,.84+Math.max(0,state.x)*.16);
  frames.push(translate?{opacity,transform:'translateY('+((1-state.x)*5).toFixed(3)+'px) scale('+(.985+.015*state.x).toFixed(5)+')'}:{opacity});
  step(state,1,spring,seconds/27);
 }
 frames.push(translate?{opacity:1,transform:'none'}:{opacity:1});return frames;
}



// Same pinned press spring and stagger as the module navigation cards.
// The animated face is a transient contour, never the button or its ink.
export const CARD_CONTOUR_TARGET='#home button.tool[data-tool]';
// Public home commands only. No document surfaces, form inputs or nested
// interactive targets are ever eligible for the extra inset reflection.
export function isNativeCardLight(node){
 return Boolean(node?.matches?.(CARD_CONTOUR_TARGET)&&!node.closest(EXCLUDED)&&!node.matches(':disabled,[aria-disabled="true"]')&&!node.querySelector('input,textarea,select,button,a[href],iframe,[contenteditable],canvas:not([data-schola-optics-canvas])'));
}
// Match the existing home-tool contour's area budget; allow taller
// cards in the compact/mobile layout without adding another renderer.
export function touchEchoBounds(rect,card=false){
 if(!rect||![rect.width,rect.height].every(Number.isFinite)||rect.width<=2||rect.height<=2)return false;
 const [w,h,area]=card?[720,400,180000]:[420,100,42000];
 return rect.width<=w&&rect.height<=h&&rect.width*rect.height<=area;
}
export function cardLightOffsets(rect,x,y){
 const p=fieldLightOffsets(rect,x,y);
 return p?{x:p.x*5/3,y:p.y*2}:null;
}
export const CARD_CONTOUR_MS=520,CARD_CONTOUR_STAGGER=55,MAX_CARD_ARRIVALS=3;
export function cardContourFrames(step,spring,count=33){
 const state={x:0,v:0},frames=[];
 for(let i=0;i<count;i++){
  const t=i/(count-1),x=Math.max(0,Math.min(1.12,state.x));
  const opacity=Math.min(.85,.85*Math.sin(Math.PI*t)*Math.min(1,t*5));
  frames.push({transform:'scale('+(.955+.045*x).toFixed(5)+')',opacity:Math.max(0,opacity)});
  step(state,1,spring,(CARD_CONTOUR_MS/1000)/(count-1));
 }
 frames.push({transform:'none',opacity:0});return frames;
}
// GlassAccordion Tiles: upstream mass=1, stiffness=300, damping=20.
// A native read-only disclosure can animate its size; never clip an editor,
// actionable links, a form, media, or a private document/QR.
export const DISCLOSURE_SPRING=Object.freeze({omega:Math.sqrt(300),zeta:20/(2*Math.sqrt(300))});
export const TOAST_ARRIVE=Object.freeze({omega:16,zeta:.6});
// GlassSwap, attenuated as in the validated Syntaxis integration:
// exact public states only, no filename, page contents or document metadata.
export function layoutLabelState(text,pressed){
 if(text==='Vista simplificada'&&pressed==='true')return 'complete';
 if(text==='Vista completa'&&pressed==='false')return 'simple';
 return null;
}
export function glassSwapFrames(){return [{opacity:.93,transform:'translateY(2px)'},{opacity:1,transform:'none'}];}
// The original GlassPopover MORPH has two independent growth springs and a
// critically damped calm follow. Use them only for a clipped decorative rim;
// the real scrollable settings panel never scales, moves or blurs.
export function popoverRimFrames(step,morph,panel,anchor,count=40){
  const valid=[panel?.width,panel?.height,anchor?.width,anchor?.height].every(n=>Number.isFinite(n)&&n>0);
  if(!valid||!morph||![morph.openSpeed,morph.openDamping,morph.crossSpeed,morph.crossDamping,morph.calmSpeed,morph.openDelay].every(Number.isFinite)||count<2)return [];
  const tall=panel.height>=panel.width;
  const seedX=Math.min(1,anchor.width/panel.width),seedY=Math.min(1,anchor.height/panel.height);
  const lead={x:0,v:0},cross={x:0,v:0},calm={x:0,v:0},frames=[],seconds=.65,dt=seconds/(count-1);
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  for(let i=0;i<count;i++){
    const t=i*dt;
    const x=Math.min(1,Math.max(0,tall?cross.x:lead.x)),y=Math.min(1,Math.max(0,tall?lead.x:cross.x));
    const a=seedX+(1-seedX)*x,b=seedY+(1-seedY)*y;
    frames.push({transform:'scale('+a.toFixed(5)+','+b.toFixed(5)+')',opacity:Math.max(0,Math.min(1,.8*smooth(lead.x)*(1-smooth(calm.x))))});
    if(t>=morph.openDelay){
      step(lead,1,{omega:morph.openSpeed,zeta:morph.openDamping},dt);
      step(cross,1,{omega:morph.crossSpeed,zeta:morph.crossDamping},dt);
      step(calm,1,{omega:morph.calmSpeed,zeta:1},dt);
    }
  }
  frames.push({transform:'scale(1,1)',opacity:0});return frames;
}

export function readOnlyDisclosure(details){
 return Boolean(details?.matches('details')&&!details.querySelector('input,textarea,select,button,a[href],form,details,canvas,iframe,img,svg,[contenteditable],[tabindex],[role="button"],[role="textbox"],[aria-live]'));
}
export function disclosureCurve(step,count=32){
 const state={x:0,v:0},samples=[];
 for(let i=0;i<count;i++){
  samples.push(Math.min(1.11,Math.max(0,state.x)).toFixed(5));
  step(state,1,DISCLOSURE_SPRING,.65/(count-1));
 }
 samples.push('1');return 'linear('+samples.join(',')+')';
}

// The geometry belongs solely to the inert selection contour, never the
// PDF, page thumbnails, editor or the native radio's hit area.
export const SELECTION_MS=440;
export function localRimBox(group,button,{clientLeft=0,clientTop=0,scrollLeft=0,scrollTop=0}={}){
 const b=[button.left-group.left-clientLeft+scrollLeft,button.top-group.top-clientTop+scrollTop,button.width,button.height];
 return b.every(Number.isFinite)&&b[2]>2&&b[3]>2?b:null;
}
export function rimTransition(from,to){
 if(![from,to].every(b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[2]>2&&b[3]>2))return null;
 const x=from[0]-to[0],y=from[1]-to[1],sx=from[2]/to[2],sy=from[3]/to[3];
 return [x,y,sx,sy].every(Number.isFinite)?'translate('+x+'px,'+y+'px) scale('+sx+','+sy+')':null;
}
export function createStudioGlass(picker,{key=STYLE_KEY}={}){
 if(!picker)return null;
 const doc=document,root=doc.documentElement;
 const controller=new AbortController(),signal=controller.signal;
 const motion=matchMedia('(prefers-reduced-motion: reduce)'),transparency=matchMedia('(prefers-reduced-transparency: reduce)'),contrast=matchMedia('(prefers-contrast: more)'),forced=matchMedia('(forced-colors: active)');
 let choice='classic',suspended=false,active=false,enabled=false,disposed=false,frame=0,engine=null,enginePromise=null,curves=null,themeKey='',viewport='',gleam=null,gleamFrame=0,point=null,homeWasVisible=false,statusWasVisible=false;
 try{choice=readStyle(localStorage,key);}catch{}
 const supported=Boolean(window.CSS?.supports?.('backdrop-filter','blur(1px)')||window.CSS?.supports?.('-webkit-backdrop-filter','blur(1px)'));
 const requested=()=>wantsGlass(choice,{supported,motion:motion.matches,transparency:transparency.matches,contrast:contrast.matches,forced:forced.matches,suspended});
 const theme=()=>root.dataset.theme||'light',accent=()=>getComputedStyle(root).getPropertyValue('--accent').trim(),moving=()=>active&&!motion.matches&&!doc.hidden;
 const texture=studioSnapshot(theme,accent),records=new Map(),rims=new Map(),animations=new Map(),cardArrivals=new Map(),intents=new WeakMap();
 const layout=doc.querySelector('#layoutToggle'),brand=doc.querySelector('header .brand');
 let layoutState=null,swap=null,sweepTimer=0,appearanceKey='';
 const touchTap=createTouchTap();let pendingTap=null,touchRim=null;
 const motionAllowed=()=>moving()&&!doc.body.matches('.print-expanded,.annotation-expanded')&&!doc.querySelector('dialog[open]')&&!doc.activeElement?.matches('input:not([type="checkbox"]),textarea,[contenteditable]');
 function stopSwap(){
  const item=swap;if(!item)return;
  swap=null;item.animation?.cancel();
  if(item.label.parentNode===layout)item.label.replaceWith(...item.label.childNodes);
 }
 function refreshLayout(animateChange){
  if(!layout)return;
  if(swap&&(swap.label.parentNode!==layout||!motionAllowed()||!rect(layout)||layout.disabled))stopSwap();
  const state=layoutLabelState(layout.textContent.trim(),layout.getAttribute('aria-pressed')),previous=layoutState;
  layoutState=state;
  if(state===previous)return;
  stopSwap();
  if(!animateChange||!state||!previous||!motionAllowed()||!rect(layout)||layout.disabled||!layout.animate||
    animations.size+(popup?1:0)+(touchRim?1:0)>=MAX_MOTIONS||[...animations.keys()].some(n=>n.contains(layout)||layout.contains(n)))return;
  // No GPU surface is mounted on this text-only control. Its real label
  // is wrapped, never cloned, and immediately restored if geometry differs.
  if(layout.childNodes.length!==1||layout.firstChild.nodeType!==3)return;
  const w=layout.offsetWidth,h=layout.offsetHeight,label=doc.createElement('span');
  label.dataset.studioSwapLabel='';
  label.append(layout.firstChild);layout.append(label);
  if(layout.offsetWidth!==w||layout.offsetHeight!==h){label.replaceWith(...label.childNodes);return;}
  const item={label,animation:null};swap=item;
  try{
   const a=label.animate(glassSwapFrames(),{duration:380,easing:'cubic-bezier(.2,.8,.2,1)',fill:'none'});
   item.animation=a;a.finished.catch(()=>{}).finally(()=>{if(swap===item)stopSwap();});
  }catch{stopSwap();}
 }
 function stopSweep(){
  if(sweepTimer)clearTimeout(sweepTimer);sweepTimer=0;
  if(brand){delete brand.dataset.studioLocalSweep;delete brand.dataset.studioSweepStatic;}
 }
 function localSweep(){
  stopSweep();
  // A local, CSS-only light band inspired by GlassSweep's fallback:
  // no document screenshots, view transitions, or delayed native changes.
  if(!motionAllowed()||!rect(brand)||!['none','normal'].includes(getComputedStyle(brand,'::after').content))return;
  if(getComputedStyle(brand).position==='static')brand.dataset.studioSweepStatic='';
  brand.dataset.studioLocalSweep='';sweepTimer=setTimeout(stopSweep,760);
 }
 const session=createGlassSession({onStatus:s=>root.dataset.studioOptics=s,
  mount:(host,kind,gpu,api,_snapshot,options)=>mountGlassSurface(host,kind,gpu,api,texture,{...options,captureRoot:host})});
 function vars(node,names){return names.map(n=>[n,node.style.getPropertyValue(n),node.style.getPropertyPriority(n)]);}
 function restore(node,items){for(const [n,v,p] of items){if(v)node.style.setProperty(n,v,p);else node.style.removeProperty(n);}}

 const nativeSize=Boolean(window.CSS?.supports?.('selector(details::details-content)')&&window.CSS?.supports?.('interpolate-size','allow-keywords')&&window.CSS?.supports?.('transition-behavior','allow-discrete'));
 let disclosure=null,popup=null;
 function stopPopup(){
  const item=popup;popup=null;
  if(!item)return;
  item.animation?.cancel();item.clip.remove();delete item.node.dataset.studioPopupStatic;
 }
 function animatePopup(node){
  stopPopup();
  if(!motionAllowed()||!engine?.MORPH||!node.matches(POPUP_TARGETS)||!node.open||node.closest(EXCLUDED)||node.querySelector('#annotationStage,.document-stage,.page-card,#cropStage,#securityPanel,input[type="password"],canvas:not([data-schola-optics-canvas]),iframe')||
   animations.size+(swap?1:0)+(touchRim?1:0)>=MAX_MOTIONS||node.scrollTop!==0)return false;
  const summary=node.querySelector(':scope > summary'),p=rect(node),a=rect(summary);
  if(!p||!a||p.width>1000||p.height>720||p.width*p.height>300000||
    (node.contains(doc.activeElement)&&doc.activeElement!==summary))return false;
  const frames=popoverRimFrames(engine.stepSpring,engine.MORPH,p,a);
  if(!frames.length)return false;
  // Only decorative absolute positioning; abandon if the panel geometry changes.
  if(getComputedStyle(node).position==='static'){
   node.dataset.studioPopupStatic='';
   const q=node.getBoundingClientRect();
   if(['left','top','width','height'].some(k=>Math.abs(p[k]-q[k])>.5)){
    delete node.dataset.studioPopupStatic;return false;
   }
  }
  const clip=doc.createElement('span'),ring=doc.createElement('span');
  clip.dataset.studioPopupClip='';ring.dataset.studioPopupRing='';
  clip.inert=true;clip.setAttribute('aria-hidden','true');clip.setAttribute('data-glass-skip','');
  ring.style.transformOrigin=Math.max(0,Math.min(p.width,a.left+a.width/2-p.left)).toFixed(1)+'px 0px';
  clip.append(ring);node.append(clip);
  const item={node,clip,animation:null};popup=item;
  try{
   const a=ring.animate(frames,{duration:650,easing:'linear',fill:'none'});item.animation=a;
   a.finished.catch(()=>{}).finally(()=>{if(popup===item)stopPopup();});
   return true;
  }catch{stopPopup();return false;}
 }
 function stopDisclosure(){
  if(!disclosure)return;
  const {node,timer,saved}=disclosure;disclosure=null;clearTimeout(timer);
  delete node.dataset.studioDisclosure;restore(node,saved);
 }
 function startDisclosure(node){
  if(!nativeSize||!moving()||!engine||!readOnlyDisclosure(node)||!rect(node.querySelector(':scope > summary')))return false;
  if(disclosure?.node!==node){
   stopDisclosure();disclosure={node,saved:vars(node,['--studio-disclosure-easing']),timer:0};
  }else clearTimeout(disclosure.timer);
  node.dataset.studioDisclosure='native';
  const curve=disclosureCurve(engine.stepSpring);
  if(CSS.supports('transition-timing-function',curve))node.style.setProperty('--studio-disclosure-easing',curve);
  // Measure the closed/open starting style before the native click.
  // Never synthesize a click or hold the real open property.
  void getComputedStyle(node,'::details-content').blockSize;
  disclosure.timer=setTimeout(stopDisclosure,720);
  return true;
 }
 function rect(node){
  if(!node?.isConnected||node.closest('[hidden],[inert]'))return null;
  const r=node.getBoundingClientRect(),s=getComputedStyle(node);
  return r.width>2&&r.height>2&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&s.display!=='none'&&s.visibility!=='hidden'?r:null;
 }
 function selected(node){
  const choices=node.querySelectorAll('button[aria-checked="true"],button[aria-pressed="true"]');
  return choices.length===1?choices[0]:null;
 }
 function solidBackground(node){
  let base=theme()==='dark'?[0,0,0,1]:[244,244,239,1],layers=[];
  for(let n=node;n instanceof HTMLElement;n=n.parentElement){
   const style=getComputedStyle(n),c=rgb(style.backgroundColor);
   if(!c||style.backgroundImage!=='none'&&!n.hasAttribute('data-studio-gleam'))return null;
   if(c[3]>0)layers.push(c);
   if(c[3]===1)break;
  }
  for(const c of layers.reverse())base=[...base.slice(0,3).map((v,i)=>v*(1-c[3])+c[i]*c[3]),1];
  return base;
 }
 function alpha(host,kind){
  const nodes=kind==='filters'?[...host.querySelectorAll('button[aria-checked],button[aria-pressed]')]:
   kind==='panel'?[host,...host.querySelectorAll('strong,small')]:[host];
  return Math.min(...nodes.map(n=>opticalAlpha(rgb(getComputedStyle(n).color),solidBackground(n))));
 }
 function release(host){const item=records.get(host);if(!item)return;item.stop();delete host.dataset.studioOpticalTheme;restore(host,item.vars);records.delete(host);}
 function stopOptics(){if(enabled||records.size)session.setEnabled(false);enabled=false;for(const host of [...records.keys()])release(host);}
 function palette(){return {lightNeutral:'#fff8f8',darkNeutral:'#242024',lightAccent:accent(),darkAccent:accent(),lightBorder:accent(),darkBorder:accent()};}
 function updateOptics(key){
  // GPU and card movement stop while processing, editing a page, or
  // presenting a native dialog. Precise crop/annotation/drag stays native.
  if(!moving()||doc.body.matches('.print-expanded,.annotation-expanded')||doc.querySelector('dialog[open]')||doc.activeElement?.matches('input:not([type="checkbox"]),textarea')){
   stopOptics();root.dataset.studioOptics=motion.matches?'fallback':'suspended';return;
  }
  if(themeKey!==key){stopOptics();themeKey=key;}
  const options=[...[...doc.querySelectorAll('header .header-tools>button')].map(host=>({host,kind:'button'})),
   ...[...doc.querySelectorAll(GPU_GROUPS)].map(host=>({host,kind:'filters'})),
   ...[...doc.querySelectorAll('#home .tool')].map(host=>({host,kind:'panel'}))],next=[];
  let cards=0;
  for(const item of options){
   if(next.length>=MAX_OPTICS)break;
   const r=rect(item.host);
   if(!r||r.width>720||r.height>340||item.host.closest(EXCLUDED)||item.host.matches(':disabled,[aria-disabled="true"]')||
    item.kind==='filters'&&!selected(item.host)||item.kind==='panel'&&(cards>=MAX_CARDS||cardArrivals.has(item.host)||animations.has(item.host)))continue;
   const opacity=alpha(item.host,item.kind);
   if(!Number.isFinite(opacity)||opacity<.04)continue;
   next.push({...item,opacity});if(item.kind==='panel')cards++;
  }
  const keep=new Set(next.map(x=>x.host));
  for(const host of [...records.keys()])if(!keep.has(host))release(host);
  let changed=false;
  for(const {host,kind,opacity} of next){
   if(records.has(host)&&host.hasAttribute('data-schola-optics-host')&&!host.querySelector(':scope > [data-schola-optics-canvas]'))release(host);
   const item=records.get(host);
   if(item){if(item.opacity!==opacity){item.opacity=opacity;host.style.setProperty('--studio-optical-alpha',String(opacity));}continue;}
   const saved=vars(host,['--studio-optical-alpha','--glass-selected']);
   host.style.setProperty('--studio-optical-alpha',String(opacity));
   host.style.setProperty('--glass-selected','var(--soft)');
   try{const stop=session.register(host,kind,{theme,palette:palette(),captureRoot:host,cardMaterial:kind==='panel',touchFeedback:kind==='button'});host.dataset.studioOpticalTheme=theme();records.set(host,{stop,vars:saved,opacity});changed=true;}catch{restore(host,saved);}
  }
  if(records.size){if(changed||!enabled){enabled=true;session.setEnabled(true);}}
  else{stopOptics();root.dataset.studioOptics='fallback';}
 }
 function stopRim(item){item.animation?.cancel();item.animation=null;}
 function stopRimMotion(){for(const item of rims.values())stopRim(item);}
 function removeRim(node){const item=rims.get(node);if(!item)return;stopRim(item);item.clip.remove();restore(node,item.vars);delete node.dataset.studioRim;rims.delete(node);}
 function clearRims(){for(const node of [...rims.keys()])removeRim(node);viewport='';}
 function updateRims(){
  const size=innerWidth+'x'+innerHeight,resized=size!==viewport;viewport=size;
  const keep=new Set();
  for(const node of doc.querySelectorAll(GROUPS)){
   if(keep.size>=MAX_RIMS)break;
   if(node.closest(EXCLUDED))continue;
   const button=selected(node),g=rect(node),r=rect(button);
   if(!g||!r||node.querySelector('input,textarea,canvas:not([data-schola-optics-canvas])'))continue;
   if(/auto|scroll/.test(getComputedStyle(node).overflowX)&&node.scrollWidth>node.clientWidth+2)continue;
   const box=localRimBox(g,r,node);
   if(!box)continue;
   if(!rims.has(node)){
    const clip=doc.createElement('span'),ring=doc.createElement('span');
    clip.dataset.studioRimClip='';clip.setAttribute('aria-hidden','true');clip.setAttribute('data-glass-skip','');clip.inert=true;
    ring.dataset.studioRimRing='';clip.append(ring);
    rims.set(node,{clip,ring,vars:vars(node,VARS),box:null,button:null,animation:null,key:'',groupWidth:g.width,groupHeight:g.height});
    node.dataset.studioRim='';node.append(clip);
   }
   keep.add(node);const item=rims.get(node),key=theme()+'|'+accent();
   if(item.clip.parentNode!==node){stopRim(item);item.box=null;node.append(item.clip);}
   const layoutChanged=resized||Math.abs(item.groupWidth-g.width)>1||Math.abs(item.groupHeight-g.height)>1;
   if(layoutChanged||item.button!==button||!item.box||box.some((v,i)=>Math.abs(v-item.box[i])>.5)||item.key!==key){
    // Retarget from the currently painted geometry, before cancelling
    // the old animation or replacing its destination variables.
    const move=!layoutChanged&&motionAllowed()&&engine&&item.box&&item.button!==button&&item.key===key&&item.ring.animate;
    let from=move?item.box:null;
    if(move&&item.animation&&item.ring.isConnected&&item.ring.parentNode===item.clip){
     from=localRimBox(g,item.ring.getBoundingClientRect(),node)||from;
    }
    const start=rimTransition(from,box);
    stopRim(item);
    for(let i=0;i<4;i++)node.style.setProperty(VARS[i],box[i].toFixed(2)+'px');
    node.style.setProperty(VARS[4],getComputedStyle(button).borderTopLeftRadius);
    if(start&&box.some((v,i)=>Math.abs(v-from[i])>.25)){
     const curve=springCurve(engine.stepSpring,engine.SPRINGS.slide);
     const easing=CSS.supports('animation-timing-function',curve)?curve:'cubic-bezier(.2,.8,.2,1)';
     try{
      const animation=item.ring.animate([{transform:start},{transform:'none'}],{duration:SELECTION_MS,easing});
      item.animation=animation;
      animation.finished.catch(()=>{}).finally(()=>{if(item.animation===animation)item.animation=null;});
     }catch{}
    }
    item.box=box;item.button=button;item.key=key;
   }
   item.groupWidth=g.width;item.groupHeight=g.height;
  }
  for(const node of [...rims.keys()])if(!keep.has(node))removeRim(node);
 }
 function cancel(node){const a=animations.get(node);if(!a)return;animations.delete(node);a.cancel();delete node.dataset.studioMotion;}
 function clearCardArrival(host){
  const item=cardArrivals.get(host);if(!item)return;
  cardArrivals.delete(host);cancel(item.ring);item.clip.remove();delete host.dataset.studioCardArrivalStatic;
 }
 function clearCardArrivals(){for(const host of [...cardArrivals.keys()])clearCardArrival(host);}
 function startCardArrival(host,order){
  const r=rect(host);
  if(!motionAllowed()||!engine||!host.matches(CARD_CONTOUR_TARGET)||!r||r.width>720||r.height>340||r.width*r.height>180000||
   host.matches(':disabled,[aria-disabled="true"]')||host.contains(doc.activeElement)||host.closest(EXCLUDED)||
   host.querySelector('input,textarea,select,button,a[href],iframe,[contenteditable],canvas:not([data-schola-optics-canvas])')||
   cardArrivals.size>=MAX_CARD_ARRIVALS||animations.size+(swap?1:0)+(popup?1:0)+(touchRim?1:0)>=MAX_MOTIONS||
   [...animations.keys()].some(n=>n===host||n.contains(host)||host.contains(n)))return false;
  const css=getComputedStyle(host);
  if(css.display==='contents'||css.display==='inline'||css.position==='static'&&[...host.querySelectorAll(':scope > :not([data-schola-optics-canvas])')].some(n=>['absolute','fixed','sticky'].includes(getComputedStyle(n).position)))return false;
  // Do not run two optical owners on the same host during arrival.
  if(gleam?.node===host)removeGleam();
  if(pendingTap?.node===host||touchRim?.node===host)clearTouchFeedback();
  release(host);
  const clip=doc.createElement('span'),ring=doc.createElement('span');
  clip.dataset.studioCardArrivalClip='';clip.setAttribute('aria-hidden','true');clip.setAttribute('data-glass-skip','');clip.inert=true;
  ring.dataset.studioCardArrivalRing='';clip.append(ring);
  if(getComputedStyle(host).position==='static')host.dataset.studioCardArrivalStatic='';
  host.append(clip);
  const item={clip,ring};cardArrivals.set(host,item);
  try{
   const a=ring.animate(cardContourFrames(engine.stepSpring,engine.SPRINGS.press),{duration:CARD_CONTOUR_MS,delay:Math.min(MAX_CARD_ARRIVALS-1,order)*CARD_CONTOUR_STAGGER,easing:'linear',fill:'none'});
   animations.set(ring,a);ring.dataset.studioMotion='card-contour';
   a.finished.catch(()=>{}).finally(()=>{if(cardArrivals.get(host)===item)clearCardArrival(host);schedule();});
   return true;
  }catch{clearCardArrival(host);return false;}
 }
 function cancelAll(){clearTouchFeedback();stopPopup();stopSwap();stopSweep();stopDisclosure();clearCardArrivals();for(const node of [...animations.keys()])cancel(node);stopRimMotion();}
 function animate(node,kind,translate=false){
  if(!moving()||!engine||!node.animate||!rect(node)||animations.size+(swap?1:0)+(popup?1:0)+(touchRim?1:0)>=MAX_MOTIONS||node.closest(EXCLUDED)||node.querySelector(EXCLUDED)||node.contains(doc.activeElement)||[...animations.keys()].some(n=>n===node||n.contains(node)||node.contains(n)))return;
  try{
   const accordion=kind==='accordion',notice=kind==='notice';
   const seconds=accordion?.65:notice?.50:.42;
   const a=node.animate(arriveFrames(engine.stepSpring,accordion?DISCLOSURE_SPRING:notice?TOAST_ARRIVE:engine.SPRINGS.press,{translate,seconds}),{duration:Math.round(seconds*1000),easing:'linear',fill:'none'});
   animations.set(node,a);node.dataset.studioMotion=kind;
   a.finished.catch(()=>{}).finally(()=>{if(animations.get(node)===a){animations.delete(node);delete node.dataset.studioMotion;}schedule();});
  }catch{}
 }
 function removeGleam(){if(gleamFrame)cancelAnimationFrame(gleamFrame);gleamFrame=0;point=null;if(gleam){restore(gleam.node,gleam.vars);delete gleam.node.dataset.studioGleam;delete gleam.node.dataset.studioFieldGlint;delete gleam.node.dataset.studioCardGlint;delete gleam.node.dataset.studioCommandGlint;gleam=null;}}
 function commandLightEligible(node){
  return motionAllowed()&&isNativeCommandLight(node)&&!(swap&&node===layout);
 }
 function cancelTap(){pendingTap=null;touchTap.cancel();}
 function clearTouchRim(){
  const item=touchRim;touchRim=null;if(!item)return;
  item.animation?.cancel();item.clip.remove();delete item.node.dataset.studioTouchStatic;
 }
 function clearTouchFeedback(){cancelTap();clearTouchRim();}
 function touchEligible(node){
  if(!node||!node.isConnected||choice==='classic'||suspended||popup||
   !['webgl','fallback'].includes(root.dataset.studioOptics)||
   [motion,transparency,contrast,forced].some(q=>q.matches||matchMedia(q.media).matches))return false;
  const card=node.matches(CARD_CONTOUR_TARGET);
  if(card?(!motionAllowed()||!isNativeCardLight(node)||cardArrivals.has(node)||node.matches('[aria-busy="true"]')||
    doc.activeElement?.matches('select')||node.closest('[data-studio-motion],[data-studio-rim]')||node.querySelector('[data-schola-optics-host],[data-schola-optics-canvas]')):
    !commandLightEligible(node))return false;
  return touchEchoBounds(rect(node),card)&&!node.closest('[data-schola-optics-host],[data-schola-optics-ready]')&&
   ![...animations.keys()].some(n=>n===node||n.contains(node)||node.contains(n));
 }
 function animateTouchRim(node){
  if(!touchEligible(node)||!node.animate||animations.size+(swap?1:0)+(popup?1:0)>=MAX_MOTIONS)return false;
  const r=rect(node),style=getComputedStyle(node);
  if(!touchEchoBounds(r,node.matches(CARD_CONTOUR_TARGET))||style.display==='contents'||style.display==='inline')return false;
  if(style.position==='static'&&[...node.querySelectorAll('*')].some(n=>['absolute','fixed','sticky'].includes(getComputedStyle(n).position)))return false;
  clearTouchRim();
  if(style.position==='static'){
   node.dataset.studioTouchStatic='';
   const after=node.getBoundingClientRect();
   if(['left','top','width','height'].some(k=>Math.abs(r[k]-after[k])>.5)){delete node.dataset.studioTouchStatic;return false;}
  }
  const clip=doc.createElement('span'),ring=doc.createElement('span');
  clip.dataset.studioTouchClip='';ring.dataset.studioTouchRing='';
  clip.inert=true;clip.setAttribute('aria-hidden','true');clip.setAttribute('data-glass-skip','');
  clip.append(ring);node.append(clip);
  const item={node,clip,animation:null,key:theme()+'|'+accent()};touchRim=item;
  try{
   const a=ring.animate(touchRimFrames(),{duration:CSS_TOUCH_PULSE_MS,easing:'linear',fill:'none'});
   item.animation=a;a.finished.catch(()=>{}).finally(()=>{if(touchRim===item)clearTouchRim();});
   return true;
  }catch{clearTouchRim();return false;}
 }
 function startTap(event,node){
  if(event.pointerType!=='touch'||event.type!=='pointerdown'||event.button!==0||!touchEligible(node))return;
  const r=rect(node);if(!r)return;
  touchTap.begin(event.pointerId,event.clientX,event.clientY,r);
  pendingTap={node,id:event.pointerId,key:theme()+'|'+accent()};
 }
 function finishTap(event){
  const item=pendingTap;if(!item||item.id!==event.pointerId)return;
  pendingTap=null;const node=item.node,r=rect(node);
  const complete=event.type==='pointerup'&&event.pointerType==='touch'&&event.isPrimary&&r&&
   node.contains(event.target)&&item.key===theme()+'|'+accent()&&touchEligible(node)&&touchTap.finish(item.id,event.clientX,event.clientY,r);
  touchTap.cancel();
  if(complete)animateTouchRim(node);
 }
 function paintGleam(){
  gleamFrame=0;if(!moving()||!gleam||!point){removeGleam();return;}
  const r=rect(gleam.node);if(!r||!gleam.card&&gleam.node.dataset.scholaOpticsReady){removeGleam();return;}
  if(gleam.card){
   if(!motionAllowed()||!isNativeCardLight(gleam.node)||cardArrivals.has(gleam.node)){removeGleam();return;}
   const light=cardLightOffsets(r,point.x,point.y);
   if(!light){removeGleam();return;}
   gleam.node.style.setProperty(CARD_GLEAM[0],light.x.toFixed(2)+'px');
   gleam.node.style.setProperty(CARD_GLEAM[1],light.y.toFixed(2)+'px');
   gleam.node.dataset.studioCardGlint='';return;
  }
  if(gleam.command){
   if(!commandLightEligible(gleam.node)){removeGleam();return;}
   const light=cardLightOffsets(r,point.x,point.y);
   if(!light){removeGleam();return;}
   gleam.node.style.setProperty(COMMAND_GLEAM[0],light.x.toFixed(2)+'px');
   gleam.node.style.setProperty(COMMAND_GLEAM[1],light.y.toFixed(2)+'px');
   gleam.node.dataset.studioCommandGlint='';return;
  }
  if(gleam.field){
   if(!isNativeGlassField(gleam.node)||doc.querySelector('dialog[open]')||doc.body.matches('.print-expanded,.annotation-expanded')){removeGleam();return;}
   const light=fieldLightOffsets(r,point.x,point.y);
   if(!light){removeGleam();return;}
   gleam.node.style.setProperty(FIELD_GLEAM[0],light.x.toFixed(2)+'px');
   gleam.node.style.setProperty(FIELD_GLEAM[1],light.y.toFixed(2)+'px');
   gleam.node.dataset.studioFieldGlint='';return;
  }
  const pct=v=>Math.min(100,Math.max(0,v)).toFixed(1)+'%';
  gleam.node.style.setProperty(GLEAM[0],pct((point.x-r.left)*100/r.width));gleam.node.style.setProperty(GLEAM[1],pct((point.y-r.top)*100/r.height));gleam.node.dataset.studioGleam='';
 }
 function follow(event){
  if(event.type==='pointerdown')clearTouchFeedback();
  if(!moving()||!event.isPrimary)return;
  if(event.pointerType==='touch'&&event.type==='pointermove'){if(pendingTap?.id===event.pointerId)touchTap.move(event.pointerId,event.clientX,event.clientY);return;}
  if(event.pointerType==='touch'&&event.type==='pointerover')return;
  const field=event.target?.closest?.(FIELD_TARGETS),node=field||event.target?.closest?.(BUTTONS);
  const card=Boolean(!field&&node?.matches(CARD_CONTOUR_TARGET)),command=Boolean(!field&&!card&&node?.matches(COMMAND_LIGHT_TARGETS));
  if(!node||!rect(node)||node.closest(EXCLUDED)||!card&&node.dataset.scholaOpticsReady||node.matches(':disabled,[aria-disabled="true"]')||
   card&&(!motionAllowed()||!isNativeCardLight(node)||cardArrivals.has(node))||command&&!commandLightEligible(node)||
   field&&(!isNativeGlassField(field)||doc.querySelector('dialog[open]')||doc.body.matches('.print-expanded,.annotation-expanded'))){removeGleam();return;}
  if(event.type==='pointerdown'&&event.button!==0)return;
  if(gleam?.node!==node||gleam?.field!==Boolean(field)||gleam?.card!==card||gleam?.command!==command){
   removeGleam();if(!field&&!card&&!command&&getComputedStyle(node).backgroundImage!=='none')return;
   gleam={node,field:Boolean(field),card,command,vars:vars(node,field?FIELD_GLEAM:card?CARD_GLEAM:command?COMMAND_GLEAM:GLEAM)};
  }
  if(command||card)startTap(event,node);
  point={x:event.clientX,y:event.clientY};if(!gleamFrame)gleamFrame=requestAnimationFrame(paintGleam);
 }
 function leave(event){
  if(event.type==='pointerout'&&event.relatedTarget instanceof Node&&(gleam?.node.contains(event.relatedTarget)||pendingTap?.node.contains(event.relatedTarget)))return;
  if(event.type==='pointerup'&&event.pointerType==='mouse')return;
  if(pendingTap&&pendingTap.id!==event.pointerId)return;
  removeGleam();
  if(event.type==='pointerup'||event.type==='pointercancel')finishTap(event);
  else if(pendingTap?.id===event.pointerId)cancelTap();
 }
 function loadEngine(){if(!enginePromise)enginePromise=import('./engine.js').then(api=>{engine=api;schedule();return api;},()=>null);}
 function springVariables(){
  if(!engine||curves)return;
  curves=vars(root,['--studio-press-spring','--studio-switch-spring']);
  const curve=springCurve(engine.stepSpring,engine.SPRINGS.press),knob=switchCurve(engine.stepSpring);
  if(CSS.supports('transition-timing-function',curve))root.style.setProperty('--studio-press-spring',curve);
  if(CSS.supports('transition-timing-function',knob))root.style.setProperty('--studio-switch-spring',knob);
 }
 function render(){
  frame=0;if(disposed)return;
  active=requested();root.dataset.studioStyleChoice=choice;root.dataset.studioStyle=active?'glass':'classic';if(picker.value!==choice)picker.value=choice;
  if(!active||doc.hidden){
   stopOptics();cancelAll();clearRims();removeGleam();if(curves){restore(root,curves);curves=null;}
   refreshLayout(false);appearanceKey='';root.dataset.studioOptics='classic';themeKey='';homeWasVisible=false;statusWasVisible=false;return;
  }
  if(disclosure&&!disclosure.node.isConnected)stopDisclosure();
  const key=theme()+'|'+accent(),changed=Boolean(appearanceKey&&appearanceKey!==key);
  if(changed){clearTouchFeedback();clearCardArrivals();stopRimMotion();stopPopup();if(gleam?.field||gleam?.card||gleam?.command)removeGleam();stopSwap();localSweep();}
  if(gleam?.field&&(!rect(gleam.node)||!isNativeGlassField(gleam.node)||doc.querySelector('dialog[open]')||doc.body.matches('.print-expanded,.annotation-expanded')))removeGleam();
  if(gleam?.card&&(!rect(gleam.node)||!isNativeCardLight(gleam.node)||!motionAllowed()||cardArrivals.has(gleam.node)))removeGleam();
  if(gleam?.command&&(!rect(gleam.node)||!commandLightEligible(gleam.node)))removeGleam();
  appearanceKey=key;
  if(!motionAllowed()){clearCardArrivals();stopRimMotion();stopPopup();stopSwap();stopSweep();}
  if(popup&&(!popup.node.open||!rect(popup.node)||popup.clip.parentNode!==popup.node))stopPopup();
  // GlassSwap and a touch contour must never own the same label/host.
  if(touchRim?.node===layout&&layoutLabelState(layout.textContent.trim(),layout.getAttribute('aria-pressed'))!==layoutState)clearTouchRim();
  refreshLayout(!changed);
  if(pendingTap&&(!touchEligible(pendingTap.node)||!rect(pendingTap.node)))cancelTap();
  if(touchRim&&(!touchEligible(touchRim.node)||!rect(touchRim.node)||touchRim.key!==key||touchRim.clip.parentNode!==touchRim.node))clearTouchRim();
  if(motion.matches){cancelAll();removeGleam();}
  else{loadEngine();springVariables();}
  const home=doc.querySelector('#home'),status=doc.querySelector('#statusBar');
  const homeVisible=!!home&&!home.hidden,statusVisible=!!status&&!status.hidden;
  for(const [host,item] of cardArrivals)if(!homeVisible||!rect(host)||item.clip.parentNode!==host)clearCardArrival(host);
  if(homeVisible&&!homeWasVisible&&engine&&motionAllowed()){
   const visible=[...home.querySelectorAll('button.tool[data-tool]')].map(host=>({host,r:rect(host)})).filter(item=>item.r)
    .sort((a,b)=>Math.abs(a.r.top-b.r.top)>4?a.r.top-b.r.top:a.r.left-b.r.left);
   let order=0;
   for(const {host} of visible){if(order>=MAX_CARD_ARRIVALS)break;if(startCardArrival(host,order))order++;}
  }
  if(statusVisible&&!statusWasVisible&&['success','notice'].includes(status.dataset.kind))animate(status,'notice');
  if(!statusVisible&&status)cancel(status);
  homeWasVisible=homeVisible&&!!engine;statusWasVisible=statusVisible&&!!engine;
  updateRims();updateOptics(key);
  if(touchRim&&!touchEligible(touchRim.node))clearTouchRim();
 }
 function schedule(){if(!frame&&!disposed)frame=requestAnimationFrame(render);}
 const observer=new MutationObserver(changes=>{
  if(pendingTap&&(!touchEligible(pendingTap.node)||pendingTap.key!==theme()+'|'+accent())||touchRim&&(!touchEligible(touchRim.node)||touchRim.key!==theme()+'|'+accent()||touchRim.clip.parentNode!==touchRim.node))clearTouchFeedback();
  if(changes.some(change=>change.type==='attributes'||[...change.addedNodes,...change.removedNodes].some(n=>n.nodeType!==1||!n.matches('[data-studio-rim-clip],[data-schola-optics-canvas],[data-studio-card-arrival-clip],[data-studio-touch-clip]'))))schedule();
 });
 observer.observe(root,{attributes:true,attributeFilter:['data-theme']});
 observer.observe(doc.body,{attributes:true,attributeFilter:['class']});
 if(layout)observer.observe(layout,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-pressed','disabled','hidden']});
 // Observe stable option/control nodes only, not PDF/page thumbnail DOM.
 for(const node of doc.querySelectorAll('#home,#workspace,#wordWorkspace,#statusBar,header .header-tools>button,#home .tool,'+GROUPS+','+GROUPS.split(',').map(s=>s+'>button').join(',')+','+DISCLOSURES))
  observer.observe(node,{attributes:true,attributeFilter:['hidden','open','class','disabled','aria-disabled','aria-busy','aria-checked','aria-pressed','data-kind']});
 picker.addEventListener('change',()=>{clearTouchFeedback();if(gleam?.command)removeGleam();stopPopup();if(MODES.has(picker.value)){choice=picker.value;try{localStorage.setItem(key,choice);}catch{}}render();},{signal});
 for(const q of [motion,transparency,contrast,forced])q.addEventListener('change',()=>{clearTouchFeedback();schedule();},{signal});
 doc.addEventListener('click',event=>{
  if(touchRim&&!touchRim.node.contains(event.target))clearTouchRim();
  if(gleam?.command)removeGleam();
  const details=event.target?.closest?.('summary')?.parentElement;
  if(details?.matches(DISCLOSURES)&&!event.target?.closest?.('button,a,input,select,textarea,[contenteditable]')&&!event.defaultPrevented){
   if(details.matches(POPUP_TARGETS))stopPopup();
   intents.set(details,performance.now());
   if(details.matches('#exportHelp'))startDisclosure(details);
  }
  schedule();
 },{signal,capture:true,passive:true});
 doc.addEventListener('toggle',event=>{
  const details=event.target,time=intents.get(details);intents.delete(details);
  if(details.matches?.(POPUP_TARGETS)){
   if(details.open&&time!==undefined&&performance.now()-time<650)animatePopup(details);
   else if(popup?.node===details)stopPopup();
   schedule();return;
  }
  if(disclosure?.node===details){schedule();return;}
  if(details.matches?.(DISCLOSURES)&&details.open&&time!==undefined&&performance.now()-time<650){
   for(const node of [...details.children].filter(n=>!n.matches('summary')).slice(0,3))animate(node,'accordion');
  }
  schedule();
 },{signal,capture:true});
 function interrupt(event){if(gleam?.card&&!motionAllowed())removeGleam();for(const host of [...cardArrivals.keys()])if(host.contains(event.target))clearCardArrival(host);if(popup&&(popup.node.contains(event.target)||!motionAllowed()))stopPopup();if(swap&&layout?.contains(event.target))stopSwap();if(!motionAllowed()){clearCardArrivals();stopSwap();stopSweep();}if(disclosure?.node.contains(event.target)&&!event.target.closest('summary'))stopDisclosure();for(const node of [...animations.keys()])if(node.contains(event.target))cancel(node);schedule();}
 function touchFocus(event){if(pendingTap&&!pendingTap.node.contains(event.target)||touchRim&&!touchRim.node.contains(event.target))clearTouchFeedback();}
 doc.addEventListener('focusin',event=>{touchFocus(event);if(gleam?.command)removeGleam();interrupt(event);},{signal,capture:true});doc.addEventListener('focusout',event=>{if(pendingTap&&!pendingTap.node.contains(event.relatedTarget)||touchRim&&!touchRim.node.contains(event.relatedTarget))clearTouchFeedback();if(gleam?.command)removeGleam();schedule();},{signal,capture:true});doc.addEventListener('pointerdown',interrupt,{signal,capture:true,passive:true});
 for(const type of ['pointerover','pointermove','pointerdown'])doc.addEventListener(type,follow,{signal,capture:true,passive:true});
 for(const type of ['pointerout','pointerup','pointercancel'])doc.addEventListener(type,leave,{signal,capture:true,passive:true});
 doc.addEventListener('change',event=>{if(gleam?.field&&gleam.node===event.target)removeGleam();},{signal,capture:true});
 doc.addEventListener('scroll',()=>{clearTouchFeedback();clearCardArrivals();stopPopup();if(gleam?.field||gleam?.card||gleam?.command)removeGleam();},{signal,capture:true,passive:true});
 window.addEventListener('resize',()=>{clearTouchFeedback();clearCardArrivals();stopPopup();if(gleam?.field||gleam?.card||gleam?.command)removeGleam();stopSwap();stopSweep();stopDisclosure();stopRimMotion();schedule();},{signal,passive:true});
 window.addEventListener('scroll',()=>{clearTouchFeedback();clearCardArrivals();stopPopup();if(gleam?.field||gleam?.card||gleam?.command)removeGleam();stopSwap();stopSweep();schedule();},{signal,passive:true});
 for(const type of ['wheel','touchmove'])doc.addEventListener(type,()=>{clearTouchFeedback();if(gleam?.card||gleam?.command)removeGleam();},{signal,capture:true,passive:true});
 window.addEventListener('blur',()=>{clearTouchFeedback();clearCardArrivals();stopRimMotion();stopPopup();stopSwap();stopSweep();removeGleam();},{signal});doc.addEventListener('visibilitychange',()=>{if(doc.hidden)clearTouchFeedback();schedule();},{signal});
 window.addEventListener('storage',event=>{if(event.key===key){clearTouchFeedback();try{choice=readStyle(localStorage,key);}catch{}schedule();}},{signal});
 window.addEventListener('pagehide',()=>{stopOptics();cancelAll();clearRims();removeGleam();},{signal});
 window.addEventListener('pageshow',()=>{try{choice=readStyle(localStorage,key);}catch{}schedule();},{signal});
 render();
 return {suspend(value){suspended=Boolean(value);if(frame)cancelAnimationFrame(frame);frame=0;render();},invalidate(){if(themeKey!==theme()+'|'+accent())stopOptics();else session.invalidate();schedule();},
  dispose(){disposed=true;controller.abort();observer.disconnect();if(frame)cancelAnimationFrame(frame);stopOptics();cancelAll();clearRims();removeGleam();if(curves)restore(root,curves);session.dispose();delete root.dataset.studioStyle;delete root.dataset.studioStyleChoice;delete root.dataset.studioOptics;}};
}
