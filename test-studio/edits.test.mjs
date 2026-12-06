import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as PDFLib from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {geometry} from "../src/pdf.mjs";
import {compose} from "../studio/compose.mjs";
import {MM,editedDimensions,nextDimensions,paperSize} from "../studio/edits.mjs";
const fonts={pagella:{bytes:new Uint8Array(await readFile(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf")),fontkit}};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+" != "+b);
test("crop in visual coordinates, four rotations and nonzero source crop",async()=>{
  for(const angle of [0,90,180,270]){
    const src=await PDFLib.PDFDocument.create(),p=src.addPage([250,350]);p.setCropBox(10,20,220,300);p.setRotation(PDFLib.degrees(angle));p.drawText("TEST",{x:30,y:100});
    const g=geometry(p),op={type:"crop",left:3,right:7,top:5,bottom:2},pages=[{id:"p",source:"s",index:0,turn:0,ops:[op]}];
    const out=await compose(PDFLib,new Map([["s",{doc:src}]]),pages),pdf=await PDFLib.PDFDocument.load(await out.save()),q=geometry(pdf.getPage(0));
    near(q.width,g.width-10*MM);near(q.height,g.height-7*MM);assert.equal(q.rotation,angle);
    const raw=pdf.getPage(0).getMediaBox();assert.deepEqual(raw,pdf.getPage(0).getCropBox());assert.equal(p.getCropBox().width,220);
  }
});
test("resize preserves page order, crop, rotation and independent copies",async()=>{
  const src=await PDFLib.PDFDocument.create(),p=src.addPage([200,300]);p.drawRectangle({x:0,y:0,width:200,height:300,color:PDFLib.rgb(1,0,0)});
  const ops=[{type:"crop",left:4,right:6,top:5,bottom:2},{type:"rotate",angle:90},{type:"resize",width:210,height:297,margin:10}];
  const pages=[{id:"p1",source:"s",index:0,turn:0,ops},{id:"p2",source:"s",index:0,turn:90}];
  const out=await compose(PDFLib,new Map([["s",{doc:src}]]),pages),pdf=await PDFLib.PDFDocument.load(await out.save());
  assert.equal(pdf.getPageCount(),2);near(pdf.getPage(0).getWidth(),210*MM);near(pdf.getPage(0).getHeight(),297*MM);
  assert.equal(pdf.getPage(0).getRotation().angle,0);assert.equal(pdf.getPage(1).getRotation().angle,90);
  assert.deepEqual(editedDimensions(200,300,ops),[210*MM,297*MM]);
  assert.throws(()=>nextDimensions(20,20,{type:"crop",left:5,right:5,top:0,bottom:0}),/5 mm/);
  assert.deepEqual(paperSize("a4","landscape"),[297,210]);
});
test("custom font stamps, rotation and explicit font choice",async()=>{
  const src=await PDFLib.PDFDocument.create();src.addPage([220,300]);src.addPage([300,220]).setRotation(PDFLib.degrees(90));
  const sources=new Map([["s",{doc:src}]]),op={type:"watermark",text:"BORRADOR",size:32,angle:35,opacity:.2,color:"#666666"};
  const pages=[{id:"p1",source:"s",index:0,turn:0,ops:[op]},{id:"p2",source:"s",index:1,turn:0}];
  const pdf=await compose(PDFLib,sources,pages,{fonts,numbering:{font:"pagella",numbers:[2,4],total:5}});
  assert.equal((await PDFLib.PDFDocument.load(await pdf.save())).getPageCount(),2);
  await assert.rejects(()=>compose(PDFLib,sources,pages,{fonts,numbering:{font:"palatino",total:2}}),/Palatino/);
  await assert.rejects(()=>compose(PDFLib,sources,[{id:"p3",source:"s",index:0,turn:0,ops:[{...op,text:"😀"}]}],{fonts}),/carácter/);
});
