import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as PDFLib from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {Workspace} from "../studio/model.mjs";
import {compose} from "../studio/compose.mjs";
import {validateAnnotation,physicalRect,normalizeRect,arrowHead,textLines} from "../studio/annotation.mjs";
const base={type:"annotation",kind:"rect",rect:[.1,.2,.4,.5],color:"#dd2233",opacity:.8,stroke:2,fill:false};
const fonts={pagella:{bytes:new Uint8Array(await readFile(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf")),fontkit}};
test("annotation geometry, bounded inputs and text wrap",()=>{
  assert.deepEqual(normalizeRect([.4,.5],[.1,.2]),base.rect);
  const r=physicalRect(base.rect,200,300);assert.ok(Math.abs(r.x-20)<.001&&Math.abs(r.y-150)<.001&&Math.abs(r.width-60)<.001&&Math.abs(r.height-90)<.001);
  assert.throws(()=>validateAnnotation({...base,rect:[0,0,2,1]}));
  assert.throws(()=>validateAnnotation({...base,kind:"ink",points:[[0,0],[0,0]]}));
  assert.throws(()=>validateAnnotation({...base,kind:"text",font:"pagella",size:12,text:"A\tB"}));
  assert.deepEqual(textLines("abc def\nghi",s=>s.length,4),["abc","def","ghi"]);
  assert.throws(()=>textLines("abcdef",s=>s.length,4),/no cabe/);
  const [a,b]=arrowHead([0,0],[100,0],2);assert.ok(a[0]<100&&a[1]>0&&b[1]<0);
});
test("immutable marks and removing them independently of geometry, with history",()=>{
  const w=new Workspace();w.insert([{source:"A",count:2}]);const id=w.pages[0].id;
  const rect=[.1,.2,.4,.5];w.applyEdits([[id,{...base,rect}]]);rect[0]=.9;
  assert.equal(w.pages[0].ops[0].rect[0],.1);
  w.select([id]);w.rotate(90);w.duplicate();
  const copy=w.pages[1].id;w.removeAnnotation(copy,0);assert.equal(w.pages[0].ops.length,2);assert.deepEqual(w.pages[1].ops,[{type:"rotate",angle:90}]);
  w.undo();assert.equal(w.pages[1].ops.length,2);w.clearAnnotations(copy);assert.equal(w.pages[1].ops.length,1);w.undo();
  assert.throws(()=>w.removeAnnotation(copy,1),/no está disponible/);
});
test("vector annotations in all orientations, font validation and asset references",async()=>{
  const src=await PDFLib.PDFDocument.create();
  for(const angle of [0,90,180,270]){const p=src.addPage([300,400]);p.setCropBox(10,20,280,350);p.setRotation(PDFLib.degrees(angle));p.drawText("ORIGINAL",{x:40,y:100});}
  const marks=[
    base,{...base,kind:"ellipse",fill:true},{...base,kind:"highlight",color:"#ffff00",opacity:.35},
    {...base,kind:"text",rect:[.1,.1,.9,.4],text:"Nota del profesor\nSegunda línea",font:"pagella",size:12},
    ...["line","arrow","ink","underline"].map(kind=>({...base,kind,points:[[.2,.3],[.7,.5]]}))
  ];
  const pages=src.getPages().map((_,i)=>({id:"p"+i,source:"s",index:i,turn:0,ops:marks}));
  const sources=new Map([["s",{doc:src}]]),out=await compose(PDFLib,sources,pages,{fonts}),pdf=await PDFLib.PDFDocument.load(await out.save());
  assert.equal(pdf.getPageCount(),4);assert.deepEqual(pdf.getPages().map(p=>p.getRotation().angle),[0,90,180,270]);
  await assert.rejects(()=>compose(PDFLib,sources,[{...pages[0],ops:[{...base,kind:"image",asset:"i1"}]}]),/no está disponible/);
  await assert.rejects(()=>compose(PDFLib,sources,[{...pages[0],ops:[{...base,kind:"text",rect:[.1,.1,.11,.11],text:"Nota",font:"pagella",size:12}]}],{fonts}),/no cabe/);
});
