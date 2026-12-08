import test from "node:test";
import assert from "node:assert/strict";
import {convertWordBytes,withWordWorker} from "../studio/word-runtime.mjs";

// Real transfer semantics and a deterministic simulation of the pinned
// worker protocol, including the 70% saveAs stall observed in Chromium.
const times={load:1000,init:1000,filesystem:25,convert:25,drain:25,retryDelay:1};
const input=n=>new Uint8Array([80,75,n]);
function fixture(configs){
  const records=[],stages=[];let peak=0,live=0;
  const workerFactory=()=>{
    const config=configs[records.length]||{},r={inputs:[],messages:[],terminated:false};records.push(r);peak=Math.max(peak,++live);
    let converts=0;
    const worker={terminate(){if(!r.terminated){r.terminated=true;--live;}},postMessage(message,transfer=[]){
      const m=structuredClone(message,{transfer});r.messages.push(m.type);
      const emit=data=>queueMicrotask(()=>worker.onmessage?.({data:{id:m.id,...data}}));
      if(m.type==="init"){
        if(!m.sofficeJs){if(!config.drainStall)emit({type:"ready"});return;}
        if(config.initStall){emit({type:"progress",progress:{phase:"filesystem",percent:69}});return;}
        if(config.initError){emit({type:"error",error:"init failed"});return;}
        emit({type:"ready"});return;
      }
      if(m.type==="convert"){
        const seq=++converts;r.inputs.push(Array.from(m.inputData));
        if(config.stallAt===seq){emit({type:"progress",progress:{percent:70}});return;}
        if(config.badDoc){emit({type:"error",error:"DOCX invalid"});return;}
        emit({type:"result",data:new TextEncoder().encode(config.badPdf?"invalid":"%PDF-1.7\n"+m.inputData.at(-1))});return;
      }
      throw Error("Unexpected worker message: "+m.type);
    }};
    queueMicrotask(()=>worker.onmessage?.({data:{type:"loaded"}}));return worker;
  };
  return {records,stages,options:{workerOptions:{times,workerFactory},onState:s=>stages.push(s)},assertClosed(){assert.equal(peak,1,"never two native workers alive");assert.equal(live,0);assert.ok(records.every(r=>r.terminated));}};
}
const text=bytes=>new TextDecoder().decode(bytes);

test("recovers the actual saveAs timeout at 70% using the untouched DOCX",async()=>{
  const f=fixture([{stallAt:1},{}]),bytes=input(7),original=bytes.slice();
  assert.equal(text(await convertWordBytes(bytes,f.options)),"%PDF-1.7\n7");
  assert.deepEqual(bytes,original);assert.deepEqual(f.records.map(r=>r.inputs),[[[80,75,7]],[[80,75,7]]]);
  assert.deepEqual(f.records.map(r=>r.messages),[["init","convert"],["init","convert","init"]]);
  assert.deepEqual(f.stages.filter(s=>s.stage==="retry"),[{stage:"retry",attempt:1,phase:"convert"}]);
  assert.equal(f.stages.at(-1).drained,true);f.assertClosed();
});
test("comparison recovery repeats only the unfinished layout, not the callback or the completed PDF",async()=>{
  const f=fixture([{stallAt:2},{}]);let calls=0;
  const outputs=await withWordWorker(async session=>{
    calls++;const result=[];
    for(const n of [1,2,3]){assert.ok(session.isReady());result.push(text(await session.convert(input(n))));}
    return result;
  },f.options);
  assert.equal(calls,1);assert.deepEqual(outputs,["%PDF-1.7\n1","%PDF-1.7\n2","%PDF-1.7\n3"]);
  assert.deepEqual(f.records.map(r=>r.inputs),[[[80,75,1],[80,75,2]],[[80,75,2],[80,75,3]]]);
  assert.equal(f.stages.filter(s=>s.stage==="retry").length,1);f.assertClosed();
});
test("a second export timeout remains an explicit failure, never an infinite restart",async()=>{
  const f=fixture([{stallAt:1},{stallAt:1}]);
  await assert.rejects(convertWordBytes(input(3),f.options),{code:"WORD_CONVERT_TIMEOUT"});
  assert.equal(f.records.length,2);assert.equal(f.stages.filter(s=>s.stage==="retry").length,1);f.assertClosed();
});
test("startup and export share the same single recovery budget",async()=>{
  const f=fixture([{initStall:true},{stallAt:1}]);
  await assert.rejects(convertWordBytes(input(1),f.options),{code:"WORD_CONVERT_TIMEOUT"});
  assert.deepEqual(f.records.map(r=>r.inputs),[[],[[80,75,1]]]);
  assert.deepEqual(f.stages.filter(s=>s.stage==="retry"),[{stage:"retry",attempt:1,phase:"init"}]);f.assertClosed();
});
test("startup recovery still succeeds and drains the worker",async()=>{
  const f=fixture([{initStall:true},{}]);assert.equal(text(await convertWordBytes(input(2),f.options)),"%PDF-1.7\n2");
  assert.equal(f.stages.at(-1).drained,true);assert.equal(f.records.length,2);f.assertClosed();
});
test("a failed startup of the replacement worker cannot trigger a third attempt",async()=>{
  const f=fixture([{stallAt:1},{initStall:true}]);await assert.rejects(convertWordBytes(input(2),f.options),{code:"WORD_INIT_TIMEOUT"});
  assert.equal(f.records.length,2);f.assertClosed();
});
test("definitive document errors, invalid PDFs and startup errors are not retried",async()=>{
  for(const [config,pattern] of [[{badDoc:true},/DOCX invalid/],[{badPdf:true},/PDF v/],[{initError:true},/init failed/]]){
    const f=fixture([config,{}]);await assert.rejects(convertWordBytes(input(2),f.options),pattern);assert.equal(f.records.length,1);f.assertClosed();
  }
});
test("cancellation while saving prevents a restart",async()=>{
  const f=fixture([{stallAt:1},{}]),controller=new AbortController();
  await assert.rejects(convertWordBytes(input(1),{...f.options,signal:controller.signal,onProgress:p=>{if(p.percent===70)controller.abort();}}),{code:"WORD_CANCELLED"});
  assert.equal(f.records.length,1);f.assertClosed();
});
test("cancellation in the recovery pause never starts a replacement worker",async()=>{
  const f=fixture([{stallAt:1},{}]),controller=new AbortController();
  await assert.rejects(convertWordBytes(input(1),{...f.options,signal:controller.signal,onState:s=>{if(s.stage==="retry")controller.abort();}}),{code:"WORD_CANCELLED"});
  assert.equal(f.records.length,1);f.assertClosed();
});
test("an unconfirmed drain retains a valid PDF without another conversion",async()=>{
  const f=fixture([{drainStall:true}]);assert.equal(text(await convertWordBytes(input(3),f.options)),"%PDF-1.7\n3");
  assert.equal(f.stages.at(-1).drained,false);assert.equal(f.records.length,1);f.assertClosed();
});
test("parallel conversions cannot overlap in the same worker",async()=>{
  const f=fixture([{}]);await withWordWorker(async session=>{
    const first=session.convert(input(5));assert.equal(session.isReady(),false);await assert.rejects(session.convert(input(6)),/no est.*listo/);assert.equal(text(await first),"%PDF-1.7\n5");
  },f.options);assert.deepEqual(f.records[0].inputs,[[80,75,5]]);f.assertClosed();
});
