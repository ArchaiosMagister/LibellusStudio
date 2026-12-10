import {mountGlassSurface} from './surface.js';

/* A local, app-owned session. No shared storage, network service or routing. */
const KINDS=new Set(['button','button-group','navigation','control','panel','tabs','filters']);
const owners=new WeakMap();
const INVALID_HOST='area,base,br,col,embed,hr,img,input,link,meta,param,source,track,wbr,select,textarea,option,optgroup';
const defaultLoad=()=>Promise.all([import('./engine.js'),import('./dom-snapshot.js')]);
export function createGlassSession({enabled=false,onStatus=()=>{},load=defaultLoad,mount=mountGlassSurface}={}){
  const root=document.documentElement;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const accessible=['(prefers-reduced-transparency: reduce)','(prefers-contrast: more)','(forced-colors: active)'].map(q=>matchMedia(q));
  const controller=new AbortController(),signal=controller.signal;
  const records=new Map();
  let requested=Boolean(enabled),disposed=false,failed=false,revision=0,status='',pending,modules,engine;
  const allows=()=>requested&&!accessible.some(q=>q.matches);
  function report(next){if(status!==next){status=next;onStatus(next);}}
  function unmount(record){
    const surface=record.surface;record.surface=null;record.ready=false;
    if(surface)surface.dispose();
  }
  function forget(host,record){
    unmount(record);delete host.dataset.scholaGlassActive;records.delete(host);
    if(owners.get(host)===record)owners.delete(host);
  }
  function prune(){
    let changed=false;
    for(const [host,record] of records){
      if(!host.isConnected||host.ownerDocument!==document){forget(host,record);changed=true;}
    }
    return changed;
  }
  function clear(css){
    for(const [host,record] of records){
      unmount(record);
      if(css)host.dataset.scholaGlassActive=record.kind;
      else delete host.dataset.scholaGlassActive;
    }
  }
  function fail(){
    if(disposed||failed)return;
    failed=true;
    // The upstream engine may be iterating its views during context loss.
    queueMicrotask(()=>{if(!disposed)void reconcile();});
  }
  async function reconcile(){
    const ticket=++revision;
    if(disposed)return;
    prune();
    if(!allows()||!records.size){clear(false);report('classic');return;}
    for(const [host,record] of records)host.dataset.scholaGlassActive=record.kind;
    if(failed||motion.matches||!window.ResizeObserver||!window.IntersectionObserver){clear(true);report('fallback');return;}
    try{
      if(!modules){
        report('loading');pending??=Promise.resolve().then(load);
        const loaded=await pending;
        if(ticket!==revision||disposed)return;
        if(!Array.isArray(loaded)||typeof loaded[0]?.getGlassEngine!=='function')throw Error('Liquid Glass modules');
        modules=loaded;
      }
      engine??=modules[0].getGlassEngine();
      if(!engine)throw Error('WebGL2 unavailable');
      for(const [host,record] of records){
        if(record.surface)continue;
        const surface=mount(host,record.kind,engine,modules[0],modules[1],{
          ...record.options,onFailure:fail,onReady:()=>{
            if(disposed||failed||records.get(host)!==record||!allows()||motion.matches)return;
            record.ready=true;report('webgl');
          }
        });
        if(!surface)throw Error('Cannot mount Liquid Glass surface');
        record.surface=surface;
      }
      report([...records.values()].some(r=>r.ready)?'webgl':'loading');
    }catch{if(ticket===revision&&!disposed){failed=true;clear(true);report('fallback');}}
  }
  function register(host,kind='button',options={}){
    if(disposed)throw Error('Glass session disposed');
    if(!(host instanceof HTMLElement)||host.ownerDocument!==document||!host.isConnected)throw Error('Register a connected HTML element in this document');
    if(host.matches(INVALID_HOST))throw Error('Register a container, not a native input or void element');
    if(!KINDS.has(kind))throw Error('Unknown surface: '+kind);
    if(owners.has(host)||host.hasAttribute('data-schola-optics-host')||host.hasAttribute('data-schola-glass-active'))throw Error('Surface already registered');
    const record={kind,options,surface:null,ready:false};records.set(host,record);owners.set(host,record);
    void reconcile();
    return ()=>{
      if(records.get(host)!==record)return;
      forget(host,record);void reconcile();
    };
  }
  for(const query of [motion,...accessible])query.addEventListener('change',()=>void reconcile(),{signal});
  const observer=new MutationObserver(()=>{
    for(const record of records.values())record.surface?.invalidate();
  });
  observer.observe(root,{attributes:true,attributeFilter:['data-theme','class']});
  // Batch DOM removals; moving a still-connected host does not recreate its lens.
  const removals=new MutationObserver(changes=>{
    if(changes.some(change=>change.removedNodes.length)&&prune())void reconcile();
  });
  removals.observe(root,{subtree:true,childList:true});
  void reconcile();
  return Object.freeze({register,setEnabled(value){if(disposed)return;requested=Boolean(value);void reconcile();},
    getStatus:()=>status,invalidate(){for(const record of records.values())record.surface?.invalidate();},
    dispose(){if(disposed)return;disposed=true;revision++;controller.abort();observer.disconnect();removals.disconnect();
      for(const [host,record] of records)forget(host,record);report('disposed');}
  });
}
