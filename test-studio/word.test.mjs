import test from "node:test";
import assert from "node:assert/strict";
import {convertWordBytes,withWordWorker,createWordWorker} from "../studio/word-runtime.mjs";
import {allocateTableWidths} from "../studio/word-tables.mjs";
import {semanticTextItems} from "../studio/pdf-actualtext.mjs";
import {patchActualText} from "../scripts/patch-pdfjs-actualtext.mjs";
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

test("ActualText conserva los acentos griegos declarados en el PDF, no los inventa",()=>{
  const text=str=>({str,transform:[12,0,0,12,100,100],width:6});
  const begin=actualText=>({type:"beginMarkedContentProps",actualText}),end={type:"endMarkedContent"};
  const result=semanticTextItems([text("λ"),begin("ό"),text("ο\u0006"),end,text("γῳ"),begin("ἄ"),begin("α"),text("α"),end,text("\u0006"),end,text("νθρωπος")]);
  assert.equal(result.items.map(x=>x.str).join(""),"λόγῳἄνθρωπος");
  assert.equal(result.items[1].rawStr,"ο\u0006");assert.deepEqual(result.items[1].transform,[12,0,0,12,100,100]);
  assert.equal(result.replaced,2);assert.deepEqual(result.warnings,[]);
  const broken=semanticTextItems([begin("ό"),text("ο\u0006")]);
  assert.equal(broken.items[0].str,"ο\u0006");assert.ok(broken.warnings.length);assert.equal(broken.replaced,0);
  const invisible=semanticTextItems([begin("ό"),end]);assert.ok(invisible.warnings.length);assert.equal(invisible.replaced,0);
  assert.deepEqual(semanticTextItems([text("ἄνθρωπος")]).items,[text("ἄνθρωπος")]);
});
test("el parche exige una versión y un ancla inequívocas",()=>{
  const source='function stringToPDFString(str){}\nif(args[1] instanceof Dict){mcid=args[1].get("MCID");}\ntextContent.items.push({type: "beginMarkedContentProps",id:null});';
  const fixed=patchActualText(source,"5.4.624");assert.match(fixed,/libellus-actualtext-v1/);assert.match(fixed,/properties.get\("ActualText"\)/);
  assert.throws(()=>patchActualText(source,"6.0.0"));
  assert.throws(()=>patchActualText(source+source,"5.4.624"));
});

test("la auditoría de presencia admite versalitas latinas sin degradar ligaduras ni griego",()=>{
  const options={latinCaseInsensitive:true};
  assert.deepEqual(missingGlyphs("Appendix grammaticæ","APPENDIX GRAMMATICÆ",false,options),[]);
  assert.deepEqual(missingGlyphs("Appendix grammaticæ","APPENDIX GRAMMATICÆ",true,options),[]);
  assert.deepEqual(missingGlyphs("æ œ ἄ ό ᾧ","AE OE α ο ω",true,options),[{glyph:"æ",missing:1},{glyph:"œ",missing:1},{glyph:"ἄ",missing:1},{glyph:"ό",missing:1},{glyph:"ᾧ",missing:1}]);
  assert.deepEqual(missingGlyphs("æ","Æ",true),[{glyph:"æ",missing:1}]);
});

test("la comparativa usa tres tratamientos distintos y no duplica documentos A5",async()=>{
  const {WORD_COMPARISONS,canCompareWord}=await import("../studio/word-core.mjs");
  assert.deepEqual(WORD_COMPARISONS.map(x=>[x.mode,x.margins]),[["scale","adapt"],["adapt","adapt"],["adapt","booklet"]]);
  assert.equal(new Set(WORD_COMPARISONS.map(x=>x.id)).size,3);
  assert.ok(canCompareWord("a4-portrait"));
  for(const k of ["a5-portrait","a4-landscape","mixed","unknown"])assert.equal(canCompareWord(k),false);
});

function fakeWordFactory(scenarios,records){
  return ()=>{
    const config=scenarios[records.length]||{},record={messages:[],terminated:false};records.push(record);
    const worker={
      terminate(){record.terminated=true;},
      postMessage(m){
        record.messages.push(m.type);
        const emit=data=>queueMicrotask(()=>{if(!record.terminated)worker.onmessage?.({data:{id:m.id,...data}});});
        if(m.type==="init"){
          if(!m.sofficeJs){
            record.barriers=(record.barriers||0)+1;
            if(!config.drainStall)emit({type:"ready"});
            return;
          }
          if(config.stall){emit({type:"progress",progress:{phase:"filesystem",percent:69}});return;}
          if(config.initError){emit({type:"error",error:"init error"});return;}
          emit({type:"ready"});
        }
        if(m.type==="convert"){
          if(config.convertError)emit({type:"error",error:"DOCX inválido"});
          else emit({type:"result",data:new TextEncoder().encode(config.badPdf?"invalid":"%PDF-1.7\n")});
        }
        if(m.type==="destroy")throw Error("The pinned upstream destroy API is unsafe");
      }
    };
    queueMicrotask(()=>worker.onmessage?.({data:{type:"loaded"}}));
    return worker;
  };
}
const shortWordTimes={load:1000,init:1000,filesystem:15,convert:1000,drain:15,retryDelay:1};
test("reinicia una sola vez el arranque bloqueado y vacía la cola antes de entregar el PDF",async()=>{
  const records=[],stages=[],input=new Uint8Array([80,75,1,2]),original=input.slice();
  const pdf=await convertWordBytes(input,{onState:s=>stages.push(s),workerOptions:{times:shortWordTimes,workerFactory:fakeWordFactory([{stall:true},{}],records)}});
  assert.equal(new TextDecoder().decode(pdf),"%PDF-1.7\n");
  assert.deepEqual(input,original);
  assert.deepEqual(records.map(r=>r.messages),[["init"],["init","convert","init"]]);
  assert.ok(records.every(r=>r.terminated));
  assert.equal(stages.filter(s=>s.stage==="retry").length,1);
  assert.equal(stages.at(-1).drained,true);
});
test("no repite un DOCX inválido ni un fallo definitivo de arranque",async()=>{
  for(const [scenarios,pattern,messages] of [
    [[{convertError:true}],/DOCX inválido/,[["init","convert","init"]]],
    [[{stall:true},{stall:true}],/bloqueado/,[["init"],["init"]]],
    [[{initError:true}],/init error/,[["init"]]]
  ]){
    const records=[];
    await assert.rejects(convertWordBytes(new Uint8Array([80,75]),{workerOptions:{times:shortWordTimes,workerFactory:fakeWordFactory(scenarios,records)}}),pattern);
    assert.deepEqual(records.map(r=>r.messages),messages);assert.ok(records.every(r=>r.terminated));
  }
});
test("una barrera de cola bloqueada conserva el PDF válido y termina el worker",async()=>{
  const records=[],stages=[];
  const pdf=await convertWordBytes(new Uint8Array([80,75]),{onState:s=>stages.push(s),workerOptions:{times:shortWordTimes,workerFactory:fakeWordFactory([{drainStall:true}],records)}});
  assert.match(new TextDecoder().decode(pdf),/^%PDF-/);
  assert.deepEqual(records[0].messages,["init","convert","init"]);
  assert.ok(records[0].terminated);assert.equal(stages.at(-1).drained,false);
});
test("cancelar un arranque no crea otro worker ni transfiere el DOCX",async()=>{
  const records=[],controller=new AbortController();
  const result=convertWordBytes(new Uint8Array([80,75]),{signal:controller.signal,onProgress:()=>controller.abort(),workerOptions:{times:shortWordTimes,workerFactory:fakeWordFactory([{stall:true}],records)}});
  await assert.rejects(result,/cancelada/);assert.deepEqual(records.map(r=>r.messages),[["init"]]);assert.ok(records[0].terminated);
});

test("una sesión de comparación procesa tres documentos secuencialmente y evita destroy",async()=>{
  const records=[],stages=[],sources=[new Uint8Array([80,75,1]),new Uint8Array([80,75,2]),new Uint8Array([80,75,3])];
  const result=await withWordWorker(async session=>{
    const pdfs=[];
    for(const source of sources){assert.ok(session.isReady());pdfs.push(await session.convert(source));}
    return pdfs;
  },{onState:s=>stages.push(s),workerOptions:{times:shortWordTimes,workerFactory:fakeWordFactory([{}],records)}});
  assert.equal(result.length,3);assert.equal(records.length,1);
  assert.deepEqual(records[0].messages,["init","convert","convert","convert","init"]);
  assert.equal(records[0].barriers,1);assert.ok(records[0].terminated);
  assert.equal(stages.filter(s=>s.stage==="convert").length,3);assert.equal(stages.at(-1).drained,true);
});
