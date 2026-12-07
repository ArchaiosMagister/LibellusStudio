import test from "node:test";
import assert from "node:assert/strict";
import {allocateTableWidths} from "../studio/word-tables.mjs";
import {paper,summarize,actionFor,isA5Points,tableBudget,missingGlyphs,BOOKLET_OPTIONS} from "../studio/word-core.mjs";
test("detecta A4/A5 por ambas dimensiones, tolerancia y orientación",()=>{
  assert.equal(paper(11906,16838),"a4-portrait");
  assert.equal(paper(8391,11906),"a5-portrait");
  assert.equal(paper(8400,11900),"a5-portrait");
  assert.equal(paper(16838,11906),"a4-landscape");
  assert.equal(paper(11906,8391),"a5-landscape");
  assert.equal(paper(11906,16000),"other");
  assert.equal(paper(NaN,11906),"unknown");
  assert.equal(isA5Points(148*72/25.4,210*72/25.4),true);
  assert.equal(isA5Points(210*72/25.4,297*72/25.4),false);
});
test("A5 intacto, A4 adaptado, formatos ambiguos exigen elección",()=>{
  assert.equal(actionFor("a4-portrait"),"adapt");
  assert.equal(actionFor("a5-portrait"),"keep");
  for(const k of ["mixed","other","unknown","a4-landscape","a5-landscape"])assert.equal(actionFor(k),"choose");
  assert.equal(actionFor("mixed","adapt"),"adapt");
  assert.equal(actionFor("mixed","scale"),"scale");
  assert.equal(actionFor("a5-portrait","adapt"),"keep");
  assert.equal(summarize([{kind:"a4-portrait"},{kind:"a5-portrait"}]),"mixed");
  assert.equal(BOOKLET_OPTIONS.input,"single");
  assert.equal(BOOKLET_OPTIONS.paper,"a4");
  assert.equal(BOOKLET_OPTIONS.preserveBack,false);
});

test("las tablas anchas requieren decisión y el presupuesto respeta los márgenes",()=>{
  assert.equal(actionFor("a4-portrait","auto",12),"choose");
  assert.equal(actionFor("a5-portrait","auto",12),"keep");
  assert.equal(actionFor("a4-portrait","adapt",12),"adapt");
  assert.equal(tableBudget(11900,1701,1701,0,"adapt",16840),5993);
  assert.equal(tableBudget(11900,1701,1701,0,"keep",16840),4989);
});

test("conservación de griego politónico y ligaduras con normalización NFC",()=>{
  assert.deepEqual(missingGlyphs("Cæsar ἄνθρωπος prœlium","Cæsar α\u0313\u0301νθρωπος prœlium",true),[]);
  assert.deepEqual(missingGlyphs("ææ œ ἄ","æ œ α",true),[{glyph:"æ",missing:1},{glyph:"ἄ",missing:1}]);
});

test("márgenes de folleto: conserva la anchura de márgenes más estrechos",()=>{
  assert.equal(tableBudget(11900,1701,1701,0,"booklet",16840),6861);
  assert.equal(tableBudget(11900,600,600,0,"booklet",16840),7545);
});
test("el algoritmo respeta restricciones de celdas simples y combinadas",()=>{
  const constraints=[{start:0,end:1,min:900},{start:1,end:3,min:1700},{start:2,end:4,min:1800},{start:3,end:4,min:800}];
  const result=allocateTableWidths([1400,1300,1500,1000],constraints,4300);
  assert.ok(result.widths);assert.equal(result.widths.reduce((a,b)=>a+b,0),4300);
  for(const c of constraints)assert.ok(result.widths.slice(c.start,c.end).reduce((a,b)=>a+b,0)>=c.min);
  assert.equal(allocateTableWidths([1000,1000],[{start:0,end:1,min:1100},{start:1,end:2,min:1000}],2000).widths,null);
  assert.equal(allocateTableWidths([1000,1000],[{start:0,end:2,min:1800}],1800).widths.reduce((a,b)=>a+b,0),1800);
});
