import test from "node:test";
import assert from "node:assert/strict";
import * as PDFLib from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {readFile} from "node:fs/promises";
import {inspectFont,embeddingFlags} from "../src/fonts.mjs";
import {makePlan,generate,placement,generateProof,calibration} from "../src/pdf.mjs";
const opts={input:"single",mode:"booklet",paper:"a4",range:"",cut:50,margin:0,gutter:0,signature:0,marks:false,manual:false,rtl:false};
async function sample(n,landscape=false){const doc=await PDFLib.PDFDocument.create();for(let i=0;i<n;i++){const p=doc.addPage(landscape?[842,595]:[595,842]);p.drawText(String(i+1),{x:40,y:100});}return doc;}
test("salida vertical y relleno",async()=>{const doc=await sample(5);const [file]=await generate(PDFLib,[doc],opts);const out=await PDFLib.PDFDocument.load(file.bytes);assert.equal(out.getPageCount(),4);assert.ok(out.getPage(0).getWidth()>out.getPage(0).getHeight());assert.deepEqual(makePlan([doc],opts).sides.map(s=>s.slots.map(p=>p?.label??null)),[[null,1],[2,null],[null,3],[4,5]]);});
test("dobles, corte ajustable y separación",async()=>{const doc=await sample(3,true);const o={...opts,input:"double",mode:"split",paper:"original",cut:45};const plan=makePlan([doc],o);assert.equal(plan.items.length,6);assert.ok(Math.abs(plan.items[0].box.right-842*.45)<1e-8);assert.ok(Math.abs(plan.items[1].box.left-842*.45)<1e-8);const [file]=await generate(PDFLib,[doc],o);assert.equal((await PDFLib.PDFDocument.load(file.bytes)).getPageCount(),6);});
test("rotación y páginas vacías",async()=>{const doc=await PDFLib.PDFDocument.create();const p=doc.addPage([595,842]);p.setRotation(PDFLib.degrees(90));p.drawText("TEST",{x:100,y:100});doc.addPage([595,842]);const o={...opts,input:"double",manual:true};const files=await generate(PDFLib,[doc],o);assert.equal(files.length,2);for(const f of files)assert.equal((await PDFLib.PDFDocument.load(f.bytes)).getPageCount(),1);});

test("cuadernillos individuales y documento conjunto",async()=>{
  const doc=await sample(10),o={...opts,signature:8,separateSignatures:true,preserveBack:true};
  const files=await generate(PDFLib,[doc],o);
  assert.deepEqual(files.map(f=>f.suffix),["folleto","cuadernillo_01","cuadernillo_02"]);
  assert.deepEqual(await Promise.all(files.map(async f=>(await PDFLib.PDFDocument.load(f.bytes)).getPageCount())),[6,4,2]);
  const manual=await generate(PDFLib,[doc],{...o,manual:true,reverseBacks:true});
  assert.deepEqual(manual.map(f=>f.suffix),["anversos","reversos","cuadernillo_01_anversos","cuadernillo_01_reversos","cuadernillo_02_anversos","cuadernillo_02_reversos"]);
});
test("deshacer folleto conserva orden de mitades y blancos",async()=>{
  const source=await sample(10),o={...opts,signature:8,preserveBack:true};
  const [file]=await generate(PDFLib,[source],o),imposed=await PDFLib.PDFDocument.load(file.bytes);
  const inverse={...opts,mode:"unbooklet",paper:"original",signature:8};
  const plan=makePlan([imposed],inverse);
  assert.equal(plan.items.length,12);
  assert.deepEqual(plan.items.map(p=>[p.index,p.visual[0]]),[[0,.5],[1,0],[2,.5],[3,0],[3,.5],[2,0],[1,.5],[0,0],[4,.5],[5,0],[5,.5],[4,0]]);
  const [recovered]=await generate(PDFLib,[imposed],inverse);
  const pdf=await PDFLib.PDFDocument.load(recovered.bytes);
  assert.equal(pdf.getPageCount(),12);assert.ok(pdf.getPage(0).getHeight()>pdf.getPage(0).getWidth());
  await assert.rejects(()=>generate(PDFLib,[source],inverse),/horizontales/);
});

test("numeración opcional no admite sustitución silenciosa",async()=>{
  const doc=await sample(2);
  await assert.rejects(()=>generate(PDFLib,[doc],{...opts,numberPages:true,footerFont:"palatino"}),/Selecciona una fuente/);
});

test("giro selectivo no modifica la fuente y el orden permanece",async()=>{
  const doc=await sample(5),plan=makePlan([doc],{...opts,rotatePages:"2,4",rotateAngle:90});
  assert.deepEqual(plan.items.map(p=>p.rotation),[0,90,0,90,0]);assert.equal(doc.getPage(1).getRotation().angle,0);
  assert.equal(plan.items[1].width,842);assert.equal(plan.items[1].height,595);
  assert.throws(()=>makePlan([doc],{...opts,rotatePages:"6",rotateAngle:90}),/límites/);
});
test("creep progresivo hacia el pliegue sin recorte",async()=>{
  const doc=await sample(12),o={...opts,creep:2},p=makePlan([doc],o);
  const sides=p.sides.filter(s=>s.side==="Anverso");
  assert.deepEqual(sides.map(s=>Math.round(placement(p,o,s,0,s.slots[0]).shift*25.4/72)),[0,1,2]);
  const inner=sides.at(-1),a=placement(p,o,inner,0,inner.slots[0]),b=placement(p,o,inner,1,inner.slots[1]);
  assert.ok(a.x>=0&&a.x+a.scale*inner.slots[0].width<=p.w/2+1e-8);
  assert.ok(b.x>=p.w/2-1e-8&&b.x+b.scale*inner.slots[1].width<=p.w+1e-8);
});
test("prueba parcial y calibración",async()=>{
  const doc=await sample(20),[proof]=await generateProof(PDFLib,[doc],opts,2);
  assert.equal((await PDFLib.PDFDocument.load(proof.bytes)).getPageCount(),4);
  const [cal]=await calibration(PDFLib,opts);assert.equal((await PDFLib.PDFDocument.load(cal.bytes)).getPageCount(),4);
  const manual=await calibration(PDFLib,{...opts,manual:true});assert.equal(manual.length,2);
  for(const f of manual)assert.equal((await PDFLib.PDFDocument.load(f.bytes)).getPageCount(),2);
});

test("permisos de fuente y selección explícita de familia",async()=>{
  const bytes=new Uint8Array(await readFile(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf"));
  const info=inspectFont(bytes,fontkit,false);
  assert.match(info.name,/Pagella/i);
  assert.throws(()=>inspectFont(bytes,fontkit,true),/Palatino Linotype Regular/);
  const modified=bytes.slice(),v=new DataView(modified.buffer);
  for(let i=0;i<v.getUint16(4);i++){
    const p=12+i*16;if(v.getUint32(p)===0x4f532f32){v.setUint16(v.getUint32(p+8)+8,0x0002);break;}
  }
  assert.equal(embeddingFlags(modified),2);
  assert.throws(()=>inspectFont(modified,fontkit,false),/no permite/);
});

test("rechaza flags incompatibles incluso si indican también editable",async()=>{
  const bytes=new Uint8Array(await readFile(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf")),v=new DataView(bytes.buffer);
  for(let i=0;i<v.getUint16(4);i++){const p=12+i*16;if(v.getUint32(p)===0x4f532f32){v.setUint16(v.getUint32(p+8)+8,0x000a);break;}}
  assert.throws(()=>inspectFont(bytes,fontkit,false),/no permite/);
});
