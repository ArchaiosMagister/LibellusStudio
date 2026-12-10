import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {STYLE_KEY,readStyle,wantsGlass} from '../studio/glass/studio.js';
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
