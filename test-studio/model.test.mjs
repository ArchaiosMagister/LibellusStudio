import test from "node:test";
import assert from "node:assert/strict";
import {Workspace,splitPages,splitIntervals,splitParity,interleavePasses,inferFrontCount} from "../studio/model.mjs";
import {compose} from "../studio/compose.mjs";
import * as PDFLib from "pdf-lib";
import {generate} from "../src/pdf.mjs";
const labels=w=>w.pages.map(p=>p.source===null?"blank":p.source+":"+(p.index+1));
test("imports, inserts, deletes, duplicates and reversible history",()=>{
  const w=new Workspace();w.insert([{source:"A",count:3}]);w.select([w.pages[1].id]);w.insert([{source:"B",count:2}],true);
  assert.deepEqual(labels(w),["A:1","A:2","B:1","B:2","A:3"]);
  w.duplicate();assert.deepEqual(labels(w),["A:1","A:2","B:1","B:1","B:2","B:2","A:3"]);assert.equal(new Set(w.pages.map(p=>p.id)).size,7);
  w.rotate(90);assert.equal(w.chosen().length,2);assert.ok(w.chosen().every(p=>p.turn===90));
  w.remove();assert.deepEqual(labels(w),["A:1","A:2","B:1","B:2","A:3"]);assert.ok(w.undo());assert.equal(w.pages.length,7);assert.ok(w.redo());assert.equal(w.pages.length,5);
  w.all();w.remove();assert.equal(w.pages.length,0);assert.ok(w.undo());assert.equal(w.pages.length,5);
  w.blank(200,300);assert.equal(w.pages.at(-1).source,null);assert.ok(!w.redo());
});
test("multi-selection move and drag preserve identity and relative order",()=>{
  const w=new Workspace();w.insert([{source:"A",count:6}]);w.select([w.pages[1].id,w.pages[3].id]);w.step(-1);
  assert.deepEqual(labels(w),["A:2","A:1","A:4","A:3","A:5","A:6"]);
  w.moveTo(5);assert.deepEqual(labels(w),["A:1","A:3","A:5","A:6","A:2","A:4"]);
  w.moveBefore(w.pages[1].id);assert.deepEqual(labels(w),["A:1","A:2","A:4","A:3","A:5","A:6"]);
  assert.throws(()=>w.moveTo(0),/Posición/);
  w.reverse();assert.deepEqual(labels(w),["A:6","A:5","A:3","A:4","A:2","A:1"]);assert.deepEqual(splitPages(w.pages,4).map(a=>a.length),[4,2]);
});
test("vector composition, independent duplicate rotations, crop box, blank and booklet",async()=>{
  const a=await PDFLib.PDFDocument.create(),b=await PDFLib.PDFDocument.create();
  const p=a.addPage([200,300]);p.drawRectangle({x:0,y:0,width:200,height:300,color:PDFLib.rgb(1,0,0)});p.setCropBox(10,20,180,260);p.setRotation(PDFLib.degrees(90));
  b.addPage([210,310]).drawText("B");
  const w=new Workspace();w.insert([{source:"a",count:1},{source:"b",count:1}]);w.select([w.pages[0].id]);w.duplicate();w.rotate(90);w.blank(150,220);
  const sources=new Map([["a",{doc:a}],["b",{doc:b}]]);
  const out=await compose(PDFLib,sources,w.pages),reloaded=await PDFLib.PDFDocument.load(await out.save());
  assert.equal(reloaded.getPageCount(),4);
  assert.deepEqual(reloaded.getPages().map(p=>p.getRotation().angle),[90,180,0,0]);
  assert.deepEqual(reloaded.getPage(0).getCropBox(),{x:10,y:20,width:180,height:260});
  assert.deepEqual(reloaded.getPage(1).getCropBox(),reloaded.getPage(0).getCropBox());assert.equal(a.getPage(0).getRotation().angle,90);
  assert.equal(reloaded.getPage(2).getWidth(),150);assert.equal(reloaded.getPage(3).getWidth(),210);
  const [book]=await generate(PDFLib,[reloaded],{mode:"booklet",input:"single",paper:"a4",range:"",cut:50,margin:0,gutter:0,signature:0});
  assert.equal((await PDFLib.PDFDocument.load(book.bytes)).getPageCount(),2);
  await assert.rejects(()=>compose(PDFLib,sources,[]),/No hay páginas/);
});

test("interleave manual duplex scans without losing a page, including odd originals",()=>{
  for(let n=2;n<=201;n++){
    const w=new Workspace();w.insert([{source:"A",count:Math.ceil(n/2)},{source:"B",count:Math.floor(n/2)}]);
    const original=[...w.pages],front=Math.ceil(n/2);
    assert.equal(inferFrontCount(original),front);
    for(const reverseBacks of [false,true])for(const rotateBacks of [false,true]){
      const plan=interleavePasses(original,front,{reverseBacks,rotateBacks});
      assert.equal(plan.length,n);
      assert.equal(new Set(plan.map(p=>p.id)).size,n);
      assert.deepEqual(plan.filter(p=>p.source==="A").map(p=>p.index),Array.from({length:front},(_,i)=>i));
      assert.deepEqual(plan.filter(p=>p.source==="B").map(p=>p.index),Array.from({length:Math.floor(n/2)},(_,i)=>reverseBacks?Math.floor(n/2)-1-i:i));
      assert.ok(plan.every(p=>p.turn===(p.source==="B"&&rotateBacks?180:0)));
      if(n%2)assert.equal(plan.at(-1).source,"A");
      assert.ok(original.every(p=>p.turn===0));
    }
  }
  const w=new Workspace();w.insert([{source:"A",count:3},{source:"B",count:3}]);
  w.interleave(3,{reverseBacks:true,rotateBacks:true});
  assert.deepEqual(labels(w),["A:1","B:3","A:2","B:2","A:3","B:1"]);
  assert.deepEqual(w.pages.map(p=>p.turn),[0,180,0,180,0,180]);
  w.undo();assert.deepEqual(labels(w),["A:1","A:2","A:3","B:1","B:2","B:3"]);
  w.redo();assert.equal(w.pages[1].turn,180);
  assert.throws(()=>interleavePasses(w.pages,2),/anversos/);
  assert.throws(()=>interleavePasses(w.pages,5),/anversos/);
});
test("interleave a selection only, retaining the non-selected slots",()=>{
  const w=new Workspace();w.insert([{source:"A",count:8}]);
  const ids=w.pages.filter((p,i)=>[1,2,4,6].includes(i)).map(p=>p.id);w.select(ids);
  w.interleave(2,{scope:"selection",reverseBacks:true});
  assert.deepEqual(labels(w),["A:1","A:2","A:7","A:4","A:3","A:6","A:5","A:8"]);
  assert.equal(w.selected.size,4);w.undo();assert.deepEqual(labels(w),Array.from({length:8},(_,i)=>"A:"+(i+1)));
});
test("custom split intervals, explicit omitted count, no repeated pages",()=>{
  const p=Array.from({length:12},(_,i)=>i+1);
  assert.deepEqual(splitIntervals(p,"1-4; 5,7-8; 12,10"),{parts:[[1,2,3,4],[5,7,8],[12,10]],omitted:3});
  assert.deepEqual(splitIntervals(p,"1-6;7-12"),{parts:[p.slice(0,6),p.slice(6)],omitted:0});
  for(const bad of ["","1-4;4-6","1,1","1-13","0","2-1","1;","1,,2","x"])assert.throws(()=>splitIntervals(p,bad));
  assert.deepEqual(splitParity(p),[[1,3,5,7,9,11],[2,4,6,8,10,12]]);
  assert.deepEqual(splitParity([1]),[[1]]);
});
test("selection by source or parity, reverse selected and retain selected are reversible",()=>{
  const w=new Workspace();w.insert([{source:"A",count:4},{source:"B",count:3}]);w.selectParity("even");
  assert.deepEqual(w.chosen().map(p=>p.index),[1,3,1]);w.reverseSelected();
  assert.deepEqual(labels(w),["A:1","B:2","A:3","A:4","B:1","A:2","B:3"]);
  w.selectSource("B");w.keepSelected();assert.deepEqual(labels(w),["B:2","B:1","B:3"]);w.undo();
  assert.equal(w.pages.length,7);assert.equal(w.selected.size,3);w.none();assert.throws(()=>w.keepSelected());
});

test("auto-detection respects two unequal source blocks, rejects incompatible passes",()=>{
  for(const [front,back] of [[4,2],[2,4],[3,1],[1,3],[2,3]]){
    const w=new Workspace();w.insert([{source:"front",count:front},{source:"back",count:back}]);
    assert.equal(inferFrontCount(w.pages),front);
    const before=w.snapshot();
    assert.throws(()=>w.interleave(inferFrontCount(w.pages)),/anversos/);
    assert.deepEqual(w.snapshot(),before);
  }
  const w=new Workspace();w.insert([{source:"single",count:7}]);assert.equal(inferFrontCount(w.pages),4);
});

test("edits follow page instances through reorder, duplicate and subsequent rotation",()=>{
  const w=new Workspace();w.insert([{source:"A",count:2}]);const id=w.pages[0].id;w.select([id]);
  const op={type:"crop",left:1,right:2,top:3,bottom:4};w.applyEdits([[id,op]]);op.top=9;
  assert.equal(w.pages[0].ops[0].top,3);w.rotate(90);assert.equal(w.pages[0].turn,0);assert.deepEqual(w.pages[0].ops[1],{type:"rotate",angle:90});
  w.duplicate();assert.equal(w.pages[1].ops.length,2);w.clearEdits();assert.equal(w.pages[1].ops,undefined);assert.equal(w.pages[0].ops.length,2);
  w.undo();assert.equal(w.pages[1].ops.length,2);
});

test("workspace page limit is atomic across imports and duplication",()=>{
  const w=new Workspace();assert.throws(()=>w.insert([{source:"A",count:2001}]),/Máximo/);assert.equal(w.pages.length,0);
  w.insert([{source:"A",count:2000}]);assert.throws(()=>w.duplicate(),/Máximo/);assert.equal(w.pages.length,2000);
  assert.equal(w.past.length,1);w.undo();assert.equal(w.pages.length,0);
});

test("resource references include both history directions, but not abandoned branches",()=>{
  const w=new Workspace(2);w.insert([{source:"A",count:1}]);const a=w.pages[0].id;
  w.applyEdits([[a,{type:"annotation",kind:"image",asset:"i1"}]]);
  w.insert([{source:"B",count:1}]);assert.deepEqual([...w.resourceUsage().sources].sort(),["A","B"]);
  w.undo();assert.ok(w.resourceUsage().sources.has("B"));
  w.select([a]);w.remove();assert.ok(!w.resourceUsage().sources.has("B"));
  assert.ok(w.resourceUsage().images.has("i1"));
  w.undo();assert.ok(w.resourceUsage().images.has("i1"));
  w.clearAnnotations(a);assert.ok(w.resourceUsage().images.has("i1"));
  w.rotate(90);w.rotate(90);
  assert.ok(!w.resourceUsage().images.has("i1"));assert.deepEqual([...w.resourceUsage().sources],["A"]);
});
