import test from "node:test";
import assert from "node:assert/strict";
import {paper,summarize,actionFor,isA5Points,BOOKLET_OPTIONS} from "../studio/word-core.mjs";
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
