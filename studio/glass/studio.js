/* Studio's appearance only: no document, export or workspace state is owned here. */
import {createGlassSession} from './runtime.js';
export const STYLE_KEY='libellus-studio:v1:glass-style';
export const MODES=new Set(['classic','glass','auto']);
export function readStyle(storage,key=STYLE_KEY){
 try{const value=storage?.getItem(key);return MODES.has(value)?value:'classic';}catch{return 'classic';}
}
export function wantsGlass(choice,{supported=true,motion=false,transparency=false,contrast=false,forced=false,suspended=false}={}){
 return MODES.has(choice)&&choice!=='classic'&&supported&&!transparency&&!contrast&&!forced&&!suspended&&(choice==='glass'||!motion);
}
const palette={lightNeutral:'#fff8f8',darkNeutral:'#242024',lightAccent:'#f5d4d7',darkAccent:'#f2b8bf',lightBorder:'#ad6069',darkBorder:'#dca2aa'};
export function createStudioGlass(picker,{key=STYLE_KEY}={}){
 if(!picker)return null;
 const root=document.documentElement;
 const controller=new AbortController(),signal=controller.signal;
 const motion=matchMedia('(prefers-reduced-motion: reduce)'),transparency=matchMedia('(prefers-reduced-transparency: reduce)'),contrast=matchMedia('(prefers-contrast: more)'),forced=matchMedia('(forced-colors: active)');
 let choice='classic',suspended=false,active=false;
 try{choice=readStyle(localStorage,key);}catch{}
 picker.value=choice;
 const supported=Boolean(window.CSS?.supports?.('backdrop-filter','blur(1px)')||window.CSS?.supports?.('-webkit-backdrop-filter','blur(1px)'));
 const requested=()=>wantsGlass(choice,{supported,motion:motion.matches,transparency:transparency.matches,contrast:contrast.matches,forced:forced.matches,suspended});
 const session=createGlassSession({onStatus:status=>root.dataset.studioOptics=status});
 const records=new Map();
 // Only stable header controls and native single-selection option groups.
 // Never sample PDF pages, annotation canvases, inputs or decrypted documents.
 const candidates=[...document.querySelectorAll('header .header-tools > button')].map(host=>({host,kind:'button',captureRoot:host.closest('header')}));
 for(const host of document.querySelectorAll('[data-segments="printMode"],[data-segments="printInput"],[data-segments="splitMode"],[data-segments="editScope"],[data-segments="convertScope"],[data-segments="wordMode"],[data-segments="wordMargins"]')){
  candidates.push({host,kind:'filters',captureRoot:host});
 }
 const visible=new Set();
 function reconcile(){
  if(!active)return;
  // Limit visible optical surfaces; keep native styling elsewhere.
  const chosen=candidates.filter(item=>visible.has(item.host)&&item.host.getClientRects().length).slice(0,6);
  const hosts=new Set(chosen.map(item=>item.host));
  for(const [host,release] of records)if(!hosts.has(host)){release();records.delete(host);}
  for(const {host,kind,captureRoot} of chosen)if(!records.has(host)&&host.isConnected)
   records.set(host,session.register(host,kind,{palette,captureRoot,theme:()=>root.dataset.theme||'light'}));
 }
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
  for(const entry of entries){
   if(entry.isIntersecting&&entry.target.getClientRects().length)visible.add(entry.target);else visible.delete(entry.target);
  }
  reconcile();
 }):null;
 function apply(){
  root.dataset.studioStyleChoice=choice;
  const enabled=requested();
  root.dataset.studioStyle=enabled?'glass':'classic';
  picker.value=choice;
  if(enabled===active)return;
  active=enabled;
  if(!enabled){
   observer?.disconnect();visible.clear();session.setEnabled(false);
   for(const release of records.values())release();records.clear();
   return;
  }
  session.setEnabled(true);
  if(observer)for(const {host} of candidates)observer.observe(host);
  else{for(const {host} of candidates)if(host.getClientRects().length)visible.add(host);reconcile();}
 }
 picker.addEventListener('change',()=>{
  if(MODES.has(picker.value)){choice=picker.value;try{localStorage.setItem(key,choice);}catch{}}
  apply();
 },{signal});
 for(const query of [motion,transparency,contrast,forced])query.addEventListener('change',apply,{signal});
 apply();
 return {suspend(value){suspended=Boolean(value);apply();},invalidate(){session.invalidate();},
  dispose(){controller.abort();observer?.disconnect();for(const release of records.values())release();records.clear();session.dispose();delete root.dataset.studioStyle;delete root.dataset.studioStyleChoice;delete root.dataset.studioOptics;}};
}
