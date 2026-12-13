import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {STYLE_KEY,readStyle,wantsGlass,studioSnapshot,opticalAlpha,contrastRatio,parseComputedColor,DISCLOSURE_SPRING,TOAST_ARRIVE,readOnlyDisclosure,disclosureCurve,layoutLabelState,glassSwapFrames,popoverRimFrames,isNativeGlassField,fieldLightOffsets,SWITCH_SPRING,SWITCH_MS,switchCurve,CARD_CONTOUR_TARGET,isNativeCardLight,touchEchoBounds,COMMAND_LIGHT_TARGETS,isNativeCommandLight,CSS_TOUCH_PULSE_MS,touchRimFrames,cardLightOffsets,CARD_CONTOUR_MS,CARD_CONTOUR_STAGGER,MAX_CARD_ARRIVALS,cardContourFrames,SELECTION_MS,localRimBox,rimTransition,MAX_OPTICS,MAX_CARDS,MAX_RIMS,MAX_MOTIONS} from '../studio/glass/studio.js';
import {glassCardMaterial,readCardCorners,bindNativePress,createTouchTap,TOUCH_PULSE} from '../studio/glass/surface.js';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('fuentes ópticas originales y licencia MIT',()=>{
 const lock=JSON.parse(read('vendor/liquid-glass/upstream.json'));
 assert.equal(lock.revision,'bd3f6213581817b8f376e4183882c1b5e5683b1c');
 assert.equal(lock.files.length,3);
 for(const entry of lock.files){const bytes=read('vendor/liquid-glass/'+entry.name);assert.equal(createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),entry.gitBlob);}
 assert.match(read('studio/glass/surface.js').toString(),/button\[role="radio"\]\[aria-checked="true"\]/);
 assert.match(read('studio/glass/surface.js').toString(),/attributeFilter:\[.*'aria-checked'/);
});
test('preferencia visual aislada y suspensión durante procesamiento',()=>{
 assert.equal(readStyle(), 'classic');
 assert.equal(readStyle({getItem(){throw Error('disabled')}}),'classic');
 assert.equal(readStyle({getItem(key){assert.equal(key,STYLE_KEY);return 'glass';}}),'glass');
 assert.equal(readStyle({getItem(){return 'bad'}}),'classic');
 assert.equal(readStyle({getItem(key){assert.equal(key,'beta:style');return 'auto';}},'beta:style'),'auto');
 assert.equal(wantsGlass('classic'),false);
 assert.equal(wantsGlass('glass'),true);
 assert.equal(wantsGlass('auto',{motion:true}),false);
 assert.equal(wantsGlass('glass',{motion:true}),true);
 for(const key of ['transparency','contrast','forced','suspended'])assert.equal(wantsGlass('glass',{[key]:true}),false);
 assert.equal(wantsGlass('glass',{supported:false}),false);
});

test('material procedural sin leer páginas o documentos, contraste y límites',()=>{
 const denied=new Proxy({}, {get(){throw Error('Document DOM read');}});
 const ops=[],ctx={createLinearGradient(...args){ops.push(args);return {addColorStop(...stop){ops.push(stop)}}},save(){},restore(){},fillRect(...args){ops.push(args)}};
 const texture=studioSnapshot(()=> 'dark',()=> '#225588');
 texture.drawDom(ctx,denied,{origin:{width:120,height:44}});texture.drawAround(ctx,denied,{width:120,height:44},10);
 assert.ok(ops.some(x=>x.join(',')==='0,0,120,44'));
 assert.ok(ops.some(x=>x.join(',')==='-10,-10,140,64'));
 assert.deepEqual([MAX_OPTICS,MAX_CARDS,MAX_RIMS,MAX_MOTIONS],[6,2,5,6]);
 for(const [ink,bg] of [[[32,41,35,1],[255,255,255,1]],[[239,123,131,1],[0,0,0,1]],[[187,40,53,1],[255,255,255,1]]]){
  const a=opticalAlpha(ink,bg);assert.ok(a>0&&a<=.65);
  for(const extreme of [0,255])assert.ok(contrastRatio(ink,bg.slice(0,3).map(v=>v*(1-a)+extreme*a))>=4.5);
 }
 const css=read('studio/glass.css').toString(),js=read('studio/glass/studio.js').toString();
 assert.match(js,/clip\.inert=true/);assert.match(js,/mountGlassSurface\(host,kind,gpu,api,texture,/);
 assert.doesNotMatch(js,/fetch\(|\.innerHTML\s*=|startViewTransition\(|preventDefault\(/);
 assert.doesNotMatch(css,/background:transparent!important/);
 assert.match(css,/contain:paint;pointer-events:none/);
 assert.match(css,/background-position:right center/);
});

test('GlassCard material is radial, bounded and stationary in both themes',()=>{
 const l=glassCardMaterial(),d=glassCardMaterial(true);
 for(const m of [l,d]){
  assert.equal(m.refraction.radial,.065);assert.equal(m.refraction.blur,3);
  assert.equal(m.refraction.dispersion,0);assert.equal(m.refraction.blurMix,1);
  assert.deepEqual(m.tune,{bendCurve:12,bendDepth:.7,saturation:1.5,frostEdge:1});
  assert.equal(m.cursorLight,false);assert.equal(m.pointerLight,false);assert.equal(m.shadow,0);
 }
 assert.equal(l.refraction.frost,.85);assert.equal(d.refraction.frost,.62);
 assert.equal(l.borderAlpha,0);assert.equal(d.borderAlpha,.45);
 assert.deepEqual(d.outline,{color:[0,0,0],alpha:.17,width:.1});
 assert.match(read('studio/glass/studio.js').toString(),/cardMaterial:kind==='panel'/);
});

test('native card corner radii retain order, zero and bounded geometry',()=>{
 const css={borderTopLeftRadius:'12px',borderTopRightRadius:'20px',borderBottomRightRadius:'24px',borderBottomLeftRadius:'16px'};
 assert.deepEqual(readCardCorners(css,240,120,12),[12,20,24,16]);
 assert.deepEqual(readCardCorners({...css,borderTopLeftRadius:'0px',borderTopRightRadius:'80px',borderBottomRightRadius:'50%',borderBottomLeftRadius:'30px 8px'},240,120,12),[0,60,60,8]);
 assert.deepEqual(readCardCorners({},240,120,10),[10,10,10,10]);
});

test('CSSOM RGB and sRGB colors retain the contrast calculation',()=>{
assert.deepEqual(parseComputedColor('color(srgb 0.2 0.4 0.6 / 1)'),[51,102,153,1]);
assert.deepEqual(parseComputedColor('rgb(100% 0% 50% / 50%)'),[255,0,127.5,.5]);
assert.equal(parseComputedColor('color(display-p3 1 0 0)'),null);
assert.equal(parseComputedColor('rgb(0 0 0 / 2)'),null);

});


test('Native read-only accordion uses the measured GlassAccordion spring',()=>{
 assert.equal(DISCLOSURE_SPRING.omega,Math.sqrt(300));
 assert.equal(DISCLOSURE_SPRING.zeta,20/(2*Math.sqrt(300)));
 assert.deepEqual(TOAST_ARRIVE,{omega:16,zeta:.6});
 const node={matches:s=>s==='details',querySelector:()=>null};
 assert.equal(readOnlyDisclosure(node),true);assert.equal(readOnlyDisclosure({...node,querySelector:()=>({})}),false);
 assert.equal(readOnlyDisclosure({...node,matches:()=>false}),false);assert.equal(readOnlyDisclosure(null),false);
 let ticks=0;const curve=disclosureCurve((state,target,spring,dt)=>{assert.equal(spring,DISCLOSURE_SPRING);assert.ok(dt>0);state.x=++ticks===1?-.3:1.6},4);
 assert.equal(curve,'linear(0.00000,0.00000,1.11000,1.11000,1)');
 const css=read('studio/glass.css').toString();
 assert.ok(css.includes('details[data-studio-disclosure="native"]::details-content'));
 assert.ok(css.includes('interpolate-size:allow-keywords'));
});


test('native pointer ownership wakes only a changed optical button',()=>{
 const host=new EventTarget(),owner=new EventTarget(),controller=new AbortController(),states=[];
 let wakes=0,disabled=false;
 bindNativePress(host,owner,{signal:controller.signal,disabled:()=>disabled,update:(h,p)=>states.push([h,p]),wake:()=>wakes++});
 const event=(target,type,id=1,extra={})=>target.dispatchEvent(Object.assign(new Event(type),{pointerId:id,pointerType:'mouse',isPrimary:true,button:0,...extra}));
 for(let i=0;i<30;i++)event(owner,'pointerup',i);
 event(host,'pointerdown',1,{button:2});event(host,'pointerdown',2,{isPrimary:false});
 assert.equal(wakes,0);
 event(host,'pointerenter');event(host,'pointerenter');assert.equal(wakes,1);
 event(host,'pointerdown');event(host,'pointerdown');assert.deepEqual(states.at(-1),[true,true]);assert.equal(wakes,2);
 event(owner,'pointercancel',8);assert.equal(wakes,2);
 event(owner,'pointerup',1);event(owner,'pointerup',1);assert.deepEqual(states.at(-1),[true,false]);assert.equal(wakes,3);
 event(owner,'blur');event(owner,'blur');assert.deepEqual(states.at(-1),[false,false]);assert.equal(wakes,4);
 disabled=true;event(host,'pointerdown');event(host,'pointerenter');assert.equal(wakes,4);
 disabled=false;event(host,'pointerdown',3,{pointerType:'touch'});assert.deepEqual(states.at(-1),[false,true]);
 event(owner,'pointercancel',3);assert.deepEqual(states.at(-1),[false,false]);assert.equal(wakes,6);
 controller.abort();event(host,'pointerdown');assert.equal(wakes,6);
});

test('short touch candidates retain identity and cancel on drag or boundary',()=>{
 assert.equal(TOUCH_PULSE,.16);
 const tap=createTouchTap(),rect={left:0,top:0,right:44,bottom:44};
 tap.begin(1,20,20,rect);tap.move(2,100,100);assert.equal(tap.finish(2,20,20,rect),false);assert.equal(tap.finish(1,21,21,rect),true);
 assert.equal(tap.finish(1,21,21,rect),false);
 tap.begin(1,20,20,rect);tap.move(1,20,40);assert.equal(tap.finish(1,20,20,rect),false);
 tap.begin(1,20,20,rect);tap.cancel(1);assert.equal(tap.finish(1,20,20,rect),false);
 tap.begin(1,43,20,rect);assert.equal(tap.finish(1,45,20,rect),false);
 tap.begin(1,20,20,rect);tap.cancel();assert.equal(tap.finish(1,20,20,rect),false);
 tap.begin(1,NaN,20,rect);assert.equal(tap.finish(1,20,20,rect),false);
});

test('GlassSwap only accepts the actual public layout states',()=>{
 assert.equal(layoutLabelState('Vista simplificada','true'),'complete');assert.equal(layoutLabelState('Vista completa','false'),'simple');
 assert.equal(layoutLabelState('Vista completa','true'),null);assert.equal(layoutLabelState('Documento privado','false'),null);
 assert.deepEqual(glassSwapFrames(),[{opacity:.93,transform:'translateY(2px)'},{opacity:1,transform:'none'}]);
});

test('Native GlassInput reflection is bounded and limited to public Studio commands',()=>{
 const accepted='#home input#search[type="search"],header select:is(#accent,#glassStyle):not([multiple]):not([size])';
 const native={matches:s=>s===accepted,closest:()=>null};
 assert.equal(isNativeGlassField(native),true);assert.equal(isNativeGlassField({...native,closest:()=>({})}),false);
 assert.equal(isNativeGlassField({...native,matches:()=>false}),false);assert.equal(isNativeGlassField(null),false);
 const r={left:10,top:20,width:200,height:40};
 assert.deepEqual(fieldLightOffsets(r,10,20),{x:3,y:2});assert.deepEqual(fieldLightOffsets(r,210,60),{x:-3,y:-2});assert.deepEqual(fieldLightOffsets(r,110,40),{x:0,y:0});
 for(const [x,y] of [[9,40],[211,40],[110,19],[110,61],[NaN,40],[110,Infinity]])assert.equal(fieldLightOffsets(r,x,y),null);
 assert.equal(fieldLightOffsets({...r,width:0},10,40),null);assert.equal(fieldLightOffsets(null,10,20),null);
});
test('GlassSwitch position spring preserves the original 15/.7 profile',()=>{
 assert.deepEqual(SWITCH_SPRING,{omega:15,zeta:.7});assert.equal(SWITCH_MS,650);
 // Sample the closed-form step (same oscillator as the original engine).
 const step=(s,target,{omega,zeta},dt)=>{const d=s.x-target,wd=omega*Math.sqrt(1-zeta*zeta),b=(s.v+zeta*omega*d)/wd,e=Math.exp(-zeta*omega*dt),c=Math.cos(wd*dt),sin=Math.sin(wd*dt),x=(d*c+b*sin)*e;s.x=target+x;s.v=e*wd*(b*c-d*sin)-zeta*omega*x;};
 const values=switchCurve(step).slice(7,-1).split(',').map(Number);
 assert.equal(values.length,34);assert.equal(values[0],0);assert.equal(values.at(-1),1);assert.ok(Math.max(...values)>1.04&&Math.max(...values)<1.05);assert.ok(Math.abs(values.at(-2)-1)<.01);
 assert.match(read('studio/glass.css').toString(),/background-position 650ms var\(--studio-switch-spring/);
});

test('GlassPopover: bounded independent axes and exact native geometry at rest',()=>{
 const morph={openSpeed:14,openDamping:.6,crossSpeed:12,crossDamping:.7,calmSpeed:8,openDelay:.04},calls=[];
 const step=(state,target,spring,dt)=>{calls.push(spring);state.x+=Math.min(1,dt*spring.omega)*(target-state.x);};
 const a={width:160,height:24},p={width:320,height:200},frames=popoverRimFrames(step,morph,p,a);
 assert.equal(frames.length,41);assert.deepEqual(frames[0],{transform:'scale(0.50000,0.12000)',opacity:0});
 assert.deepEqual(frames.at(-1),{transform:'scale(1,1)',opacity:0});
 assert.ok(frames.some(f=>f.opacity>0));assert.ok(frames.every(f=>f.opacity>=0&&f.opacity<=.8));
 assert.deepEqual(calls.slice(0,3),[{omega:14,zeta:.6},{omega:12,zeta:.7},{omega:8,zeta:1}]);
 for(const f of frames){const m=f.transform.match(/^scale\(([\d.]+),([\d.]+)\)$/);assert.ok(m&&+m[1]>=.5&&+m[1]<=1&&+m[2]>=.12&&+m[2]<=1);}
 assert.equal(popoverRimFrames(step,morph,{width:200,height:320},a)[0].transform,'scale(0.80000,0.07500)');
 assert.deepEqual(popoverRimFrames(step,morph,{width:0,height:200},a),[]);
 assert.deepEqual(popoverRimFrames(step,null,p,a),[]);
});

test('GlassTabs y GlassFilters: continuidad geométrica del contorno nativo',()=>{
 assert.equal(SELECTION_MS,440);
 assert.deepEqual(localRimBox({left:10,top:20},{left:60,top:28,width:80,height:44},{clientLeft:1,clientTop:2}),[49,6,80,44]);
 assert.equal(localRimBox({left:10,top:20},{left:60,top:28,width:0,height:44}),null);
 const from=[20,10,80,44],to=[110,10,100,44];
 assert.equal(rimTransition(from,to),'translate(-90px,0px) scale(0.8,1)');
 assert.equal(rimTransition(to,to),'translate(0px,0px) scale(1,1)');
 for(const invalid of [null,[],[1,2,3],[NaN,0,80,44],[0,0,0,44],[0,0,80,Infinity]])assert.equal(rimTransition(invalid,to),null);
 assert.equal(rimTransition(from,[0,0,1,44]),null);
});

test('GlassCard: home-only decorative spring, three arrivals and fixed tool geometry',()=>{
 assert.equal(CARD_CONTOUR_TARGET,'#home button.tool[data-tool]');
 assert.equal(CARD_CONTOUR_MS,520);assert.equal(CARD_CONTOUR_STAGGER,55);assert.equal(MAX_CARD_ARRIVALS,3);
 const step=(s,target,{omega,zeta},dt)=>{const d=s.x-target,wd=omega*Math.sqrt(1-zeta*zeta),b=(s.v+zeta*omega*d)/wd,e=Math.exp(-zeta*omega*dt),c=Math.cos(wd*dt),sin=Math.sin(wd*dt),x=(d*c+b*sin)*e;s.x=target+x;s.v=e*wd*(b*c-d*sin)-zeta*omega*x;};
 const frames=cardContourFrames(step,{omega:18,zeta:.65});
 assert.equal(frames[0].opacity,0);assert.deepEqual(frames.at(-1),{transform:'none',opacity:0});
 assert.ok(frames.every(f=>f.opacity>=0&&f.opacity<=.85&&!f.transform.includes('NaN')));
 assert.ok(frames.some(f=>f.opacity>.6)&&frames.some(f=>f.transform.startsWith('scale(1.00')));
 const js=read('studio/glass/studio.js').toString(),css=read('studio/glass.css').toString();
 assert.match(js,/ring\.animate\(cardContourFrames\(engine\.stepSpring,engine\.SPRINGS\.press\)/);
 assert.match(js,/cards>=MAX_CARDS\|\|cardArrivals\.has\(item\.host\)/);
 assert.match(css,/#home \[data-studio-card-arrival-clip\]\{[^}]*contain:paint;pointer-events:none/);
 assert.doesNotMatch(js,/animate\(node,'tool',true\)/);
});

test('GlassCard: bounded directional reflection only for public home tools',()=>{
 const card={matches:s=>s===CARD_CONTOUR_TARGET,closest:()=>null,querySelector:()=>null};
 assert.equal(isNativeCardLight(card),true);
 assert.equal(isNativeCardLight({...card,closest:()=>({})}),false);
 assert.equal(isNativeCardLight({...card,querySelector:()=>({})}),false);
 assert.equal(isNativeCardLight({...card,matches:()=>false}),false);
 assert.equal(isNativeCardLight({...card,matches:s=>s===CARD_CONTOUR_TARGET||s===':disabled,[aria-disabled="true"]'}),false);
 assert.equal(isNativeCardLight(null),false);
 const r={left:10,top:20,width:200,height:100};
 assert.deepEqual(cardLightOffsets(r,10,20),{x:5,y:4});
 assert.deepEqual(cardLightOffsets(r,210,120),{x:-5,y:-4});
 assert.deepEqual(cardLightOffsets(r,110,70),{x:0,y:0});
 for(const [x,y] of [[9,70],[211,70],[110,19],[110,121],[NaN,70]])assert.equal(cardLightOffsets(r,x,y),null);
 assert.equal(cardLightOffsets({...r,width:0},10,20),null);
 const css=read('studio/glass.css').toString();
 assert.match(css,/#home button\.tool\[data-tool\]\[data-studio-card-glint\]/);
 assert.match(css,/box-shadow:var\(--st-card-light\),inset/);
});

test('GlassButton: fixed layout and page-group commands receive a bounded CSS-only rim',()=>{
 assert.equal(COMMAND_LIGHT_TARGETS,'#workspace button#layoutToggle,#navigation>button:is(#prev,#next)');
 const command={matches:s=>s===COMMAND_LIGHT_TARGETS,closest:()=>null,querySelector:()=>null};
 assert.equal(isNativeCommandLight(command),true);
 assert.equal(isNativeCommandLight(null),false);
 assert.equal(isNativeCommandLight({...command,matches:()=>false}),false);
 assert.equal(isNativeCommandLight({...command,matches:s=>s===COMMAND_LIGHT_TARGETS||s===':disabled,[aria-disabled="true"]'}),false);
 assert.equal(isNativeCommandLight({...command,closest:()=>({})}),false);
 assert.equal(isNativeCommandLight({...command,querySelector:()=>({})}),false);
 const css=read('studio/glass.css').toString();
 assert.match(css,/box-shadow:var\(--st-command-light\),inset 0 1px 0 var\(--st-shine\),0 2px 6px var\(--st-depth\)/);
 assert.match(css,/data-studio-command-glint/);
 assert.match(css,/--studio-command-light-x,0px/);
});

test('GlassButton: CSS echo of the upstream touch pulse uses only an inert bounded contour',()=>{
 assert.equal(CSS_TOUCH_PULSE_MS,Math.round(TOUCH_PULSE*1000));assert.equal(CSS_TOUCH_PULSE_MS,160);
 const frames=touchRimFrames();
 assert.deepEqual(frames.map(f=>f.offset),[0,.18,.50,1]);
 assert.deepEqual(frames.at(-1),{offset:1,opacity:0,transform:'none'});
 assert.ok(frames.every(f=>f.opacity>=0&&f.opacity<=.85));
 assert.ok(frames.slice(0,-1).every(f=>{const scale=Number(f.transform.match(/^scale\(([\d.]+)\)$/)[1]);return scale>=.985&&scale<=1.015;}));
 const css=read('studio/glass.css').toString();
 assert.match(css,/\[data-studio-touch-clip\]\{[^}]*contain:paint;pointer-events:none/);
 assert.match(css,/\[data-studio-touch-ring\]\{[^}]*opacity:0;pointer-events:none/);
 assert.match(css,/@media print\{[^}]*\[data-studio-touch-clip\][^}]*display:none!important/);
});


test('Home tool echo: bounded native cards and unchanged compact command budget',()=>{
 assert.equal(touchEchoBounds({width:420,height:100}),true);
 assert.equal(touchEchoBounds({width:420,height:101}),false);
 assert.equal(touchEchoBounds({width:400,height:321.46875},true),true);
 assert.equal(touchEchoBounds({width:720,height:250},true),true);
 assert.equal(touchEchoBounds({width:450,height:400},true),true);
 for(const r of [{width:721,height:80},{width:200,height:401},{width:451,height:400},{width:0,height:40},{width:NaN,height:50},null])assert.equal(touchEchoBounds(r,true),false);
 const source=read('studio/glass/studio.js').toString();
 assert.match(source,/if\(command\|\|card\)startTap\(event,node\)/);
 assert.match(source,/cardArrivals\.has\(node\)/);
});
