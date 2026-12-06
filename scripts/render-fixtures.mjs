import * as PDFLib from "pdf-lib";
import {generate} from "../src/pdf.mjs";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import fontkit from "@pdf-lib/fontkit";
const {PDFDocument,rgb,degrees}=PDFLib;
const dir=".qa";await mkdir(dir,{recursive:true});
const options={mode:"booklet",input:"double",paper:"original",range:"",cut:50,margin:0,gutter:0,signature:0,marks:false,manual:false,rtl:false};
const colors=[rgb(1,0,0),rgb(0,1,0),rgb(0,0,1),rgb(1,1,0),rgb(1,0,1),rgb(0,1,1),rgb(.4,.4,.4),rgb(1,.5,0)];
const save=async(name,doc,o)=>{await writeFile(dir+"/"+name+"-source.pdf",await doc.save());const [out]=await generate(PDFLib,[doc],o);await writeFile(dir+"/"+name+".pdf",out.bytes);};
const double=await PDFDocument.create();
for(let i=0;i<4;i++){const p=double.addPage([400,300]);for(let k=0;k<2;k++){p.drawRectangle({x:k*200,y:0,width:200,height:300,color:colors[2*i+k]});p.drawText(String(2*i+k+1),{x:k*200+50,y:150,size:25});}}
await save("double",double,options);
const single=await PDFDocument.create();
for(let i=0;i<8;i++){const p=single.addPage([200,300]);p.drawRectangle({x:0,y:0,width:200,height:300,color:colors[i]});p.drawText(String(i+1),{x:50,y:150,size:25});}
await save("single",single,{...options,input:"single"});
// In the visual frame, red is the left half, green the right half.
// The coloured boxes also verify non-zero CropBox and rotations.
for(const rot of [0,90,180,270]){
 const doc=await PDFDocument.create(),sw=rot%180?300:400,sh=rot%180?400:300;
 const p=doc.addPage([sw+40,sh+40]);p.setCropBox(20,20,sw,sh);p.setRotation(degrees(rot));
 for(let k=0;k<2;k++){let x=20,y=20,w=sw,h=sh;
 if(rot===0){x+=k*sw/2;w/=2;}if(rot===180){x+=(1-k)*sw/2;w/=2;}
 if(rot===90){y+=k*sh/2;h/=2;}if(rot===270){y+=(1-k)*sh/2;h/=2;}
 p.drawRectangle({x,y,width:w,height:h,color:colors[k]});}
 await save("rot-"+rot,doc,{...options,mode:"split"});
}

const numbered=await PDFDocument.create();
for(let i=0;i<6;i++)numbered.addPage([200,300]);
const fontBytes=new Uint8Array(await readFile(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf"));
await save("numbered",numbered,{...options,input:"single",preserveBack:true,numberPages:true,footerFont:"pagella",fontBytes,fontkit});
