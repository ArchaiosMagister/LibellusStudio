import test from "node:test";
import assert from "node:assert/strict";
import {paginate,selection,rawBoxForVisual,foldBooklet,unfoldHalves} from "../src/core.mjs";
test("8 páginas",()=>assert.deepEqual(paginate([1,2,3,4,5,6,7,8]).map(x=>x.slots),[[8,1],[2,7],[6,3],[4,5]]));
test("reconstrucción física exhaustiva",()=>{for(let n=1;n<=400;n++)for(const sig of [0,4,8,12,16,24,32]){const p=Array.from({length:n},(_,i)=>i+1),sides=paginate(p,"booklet",sig);assert.equal(sides.length,Math.ceil(n/4)*2);const reconstructed=[];for(const group of new Set(sides.map(s=>s.group))){const s=sides.filter(x=>x.group===group);for(let i=0;i<s.length;i+=2)reconstructed.push(s[i].slots[1],s[i+1].slots[0]);for(let i=s.length-2;i>=0;i-=2)reconstructed.push(s[i+1].slots[1],s[i].slots[0]);}assert.deepEqual(reconstructed.filter(x=>x!==null),p);}});
test("dos páginas y separación",()=>{assert.deepEqual(paginate([1,2,3],"two").map(x=>x.slots),[[1,2],[3,null]]);assert.deepEqual(paginate([1,2],"split").map(x=>x.slots),[[1],[2]]);});
test("intervalos",()=>{assert.deepEqual(selection("3-5,1,3",7),[2,3,4,0]);assert.throws(()=>selection("8",7));assert.throws(()=>selection("3-1",7));});
test("corte visual girado",()=>{const b={x:10,y:20,width:200,height:400};assert.deepEqual(rawBoxForVisual(b,90,[0,0,200,200]),{left:10,bottom:20,right:210,top:220});assert.deepEqual(rawBoxForVisual(b,270,[0,0,200,200]),{left:10,bottom:220,right:210,top:420});});

test("reconstrucción verificada: 5600 combinaciones, incluidos RTL y cuadernillos",()=>{
  for(let n=1;n<=400;n++)for(const sig of [0,4,8,12,16,24,32])for(const rtl of [false,true]){
    const p=Array.from({length:n},(_,i)=>({id:i+1})),s=paginate(p,"booklet",sig,rtl),r=foldBooklet(s,p,sig,rtl);
    assert.equal(r.pages,n);assert.equal(r.sheets,Math.ceil(n/4));assert.equal(r.padding,r.sheets*4-n);
    const refs=r.groups.flatMap(g=>g.spreads.flatMap(pair=>rtl?[...pair].reverse():pair)).filter(Boolean);
    assert.deepEqual(refs.filter(x=>x.item!==null).map(x=>x.item),p);
    for(const x of refs)assert.equal(s[x.faceIndex].slots[x.slot],x.item);
    for(const g of r.groups){assert.equal(g.spreads[0][rtl?1:0],null);assert.equal(g.spreads.at(-1)[rtl?0:1],null);}
  }
});
test("folleto de 8 páginas y referencias físicas",()=>{
  const p=[1,2,3,4,5,6,7,8],s=paginate(p),r=foldBooklet(s,p);
  assert.deepEqual(r.groups[0].spreads.map(pair=>pair.map(x=>x?.item??null)),[[null,1],[2,3],[4,5],[6,7],[8,null]]);
  assert.deepEqual(r.groups[0].spreads[1].map(x=>[x.faceIndex,x.slot]),[[1,0],[2,1]]);
});
test("verificación rechaza alteraciones de caras, duplicados, relleno y orden",()=>{
  const p=[1,2,3,4,5];
  for(const alter of [
    s=>s.pop(), s=>s.push(s[0]), s=>{[s[0],s[1]]=[s[1],s[0]];},
    s=>{s[0].slots[1]=2;},s=>{[s[0].slots[0],s[0].slots[1]]=[s[0].slots[1],s[0].slots[0]];},
    s=>{s[2].sheet=1;}
  ]){const s=paginate(p);alter(s);assert.throws(()=>foldBooklet(s,p),/Imposición incorrecta/);}
});

test("contraportada y operación inversa: 12.800 configuraciones",()=>{
  for(let n=1;n<=400;n++)for(const sig of [0,4,8,12,16,24,32,64])for(const rtl of [false,true])for(const preserveBack of [false,true]){
    const p=Array.from({length:n},(_,i)=>i+1),s=paginate(p,"booklet",sig,rtl,preserveBack),r=foldBooklet(s,p,sig,rtl,preserveBack);
    const recovered=unfoldHalves(s.flatMap(x=>x.slots),sig,rtl);
    assert.deepEqual(recovered,r.groups.flatMap(g=>g.reading.map(ref=>ref.item)));
    assert.deepEqual(recovered.filter(x=>x!==null),p);
    if(preserveBack&&n>1)assert.equal(recovered.at(-1),n);
  }
  assert.throws(()=>unfoldHalves([1,2]),/par de caras/);
});
test("contraportada conservada, seis páginas",()=>{
  const p=[1,2,3,4,5,6],s=paginate(p,"booklet",0,false,true);
  assert.deepEqual(s.map(x=>x.slots),[[6,1],[2,null],[null,3],[4,5]]);
  assert.deepEqual(unfoldHalves(s.flatMap(x=>x.slots)),[1,2,3,4,5,null,null,6]);
  assert.throws(()=>foldBooklet(s,p,0,false,false),/Imposición incorrecta/);
});

test("contraportada sola en último cuadernillo",()=>{
  const p=[1,2,3,4,5,6,7,8,9],s=paginate(p,"booklet",8,false,true);
  assert.deepEqual(unfoldHalves(s.flatMap(x=>x.slots),8),[1,2,3,4,5,6,7,8,null,null,null,9]);
  assert.equal(foldBooklet(s,p,8,false,true).groups.at(-1).reading.at(-1).item,9);
  assert.deepEqual(unfoldHalves(paginate([1],"booklet",8,false,true).flatMap(x=>x.slots),8),[1,null,null,null]);
});
