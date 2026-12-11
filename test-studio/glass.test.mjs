import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {STYLE_KEY,readStyle,wantsGlass,studioSnapshot,opticalAlpha,contrastRatio,MAX_OPTICS,MAX_CARDS,MAX_RIMS,MAX_MOTIONS} from '../studio/glass/studio.js';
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
