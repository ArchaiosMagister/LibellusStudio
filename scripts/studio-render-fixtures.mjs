import {mkdir,writeFile,readFile} from "node:fs/promises";
import fontkit from "@pdf-lib/fontkit";
import {MM} from "../studio/edits.mjs";
import * as PDFLib from "pdf-lib";
import {Workspace} from "../studio/model.mjs";
import {compose} from "../studio/compose.mjs";
const dir=".qa-studio";await mkdir(dir,{recursive:true});
const a=await PDFLib.PDFDocument.create(),b=await PDFLib.PDFDocument.create();
const p=a.addPage([240,320]);p.setCropBox(20,30,200,260);
p.drawRectangle({x:20,y:30,width:100,height:260,color:PDFLib.rgb(1,0,0)});
p.drawRectangle({x:120,y:30,width:100,height:260,color:PDFLib.rgb(0,0,1)});
p.drawText("TEST",{x:40,y:180,size:14,color:PDFLib.rgb(1,1,1)});
const q=b.addPage([210,290]);q.drawRectangle({x:0,y:0,width:210,height:290,color:PDFLib.rgb(0,1,0)});
await writeFile(dir+"/a.pdf",await a.save());await writeFile(dir+"/b.pdf",await b.save());
const w=new Workspace();w.insert([{source:"a",count:1},{source:"b",count:1}]);w.select([w.pages[0].id]);w.duplicate();w.rotate(90);w.blank(200,260);
const out=await compose(PDFLib,new Map([["a",{doc:a}],["b",{doc:b}]]),w.pages);
await writeFile(dir+"/out.pdf",await out.save());

const fonts={pagella:{bytes:new Uint8Array(await readFile(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf")),fontkit}};
const sources=new Map([["a",{doc:a}],["b",{doc:b}]]);
const crop={type:"crop",left:10/MM,right:20/MM,top:15/MM,bottom:25/MM};
const resized={type:"resize",width:240/MM,height:300/MM,margin:20/MM};
const edited=await compose(PDFLib,sources,[{id:"p1",source:"a",index:0,turn:0,ops:[crop]},{id:"p2",source:"a",index:0,turn:90,ops:[crop,resized]}]);
await writeFile(dir+"/edited.pdf",await edited.save());
const numbered=await compose(PDFLib,new Map(),[0,90,180,270].map((turn,i)=>({id:"n"+i,source:null,width:turn%180?300:220,height:turn%180?220:300,turn,ops:[{type:"watermark",text:"BORRADOR",size:24,angle:0,opacity:.35,color:"#555555"}]})),{fonts,numbering:{font:"pagella",total:4}});
await writeFile(dir+"/numbered.pdf",await numbered.save());

const annotationSource=await PDFLib.PDFDocument.create();
for(const angle of [0,90,180,270]){
  const p=annotationSource.addPage(angle%180?[340,240]:[240,340]);
  p.setCropBox(10,20,angle%180?300:200,angle%180?200:300);
  p.setRotation(PDFLib.degrees(angle));
  // Original text remains a real text object.
  p.drawText("ORIGINAL",{x:40,y:40,size:9});
}
const mark={type:"annotation",color:"#ff0000",opacity:1,stroke:2};
const ops=[
  {...mark,kind:"rect",rect:[.1,.1,.3,.2],fill:true},
  {...mark,kind:"ellipse",rect:[.6,.1,.9,.2],color:"#0000ff",fill:true},
  {...mark,kind:"highlight",rect:[.1,.3,.4,.4],color:"#ffff00",opacity:.5},
  {...mark,kind:"underline",points:[[.1,.5],[.45,.5]],color:"#008000",stroke:3},
  {...mark,kind:"arrow",points:[[.6,.45],[.8,.55]],color:"#000000",stroke:2},
  {...mark,kind:"ink",points:[[.1,.6],[.2,.65],[.3,.6]],color:"#aa00aa",stroke:3},
  {...mark,kind:"text",rect:[.1,.72,.95,.9],text:"NOTA DEL PROFESOR\nSegunda linea",font:"pagella",size:12,color:"#000000"}
];
const marked=await compose(PDFLib,new Map([["s",{doc:annotationSource}]]),annotationSource.getPages().map((_,i)=>({id:"mark"+i,source:"s",index:i,turn:0,ops})),{fonts});
await writeFile(dir+"/annotated.pdf",await marked.save());
