import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {chromium,webkit} from "playwright";
import {PDFDocument,rgb} from "pdf-lib";
const root=resolve("dist"),types={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".wasm":"application/wasm",".otf":"font/otf"};
const build=JSON.parse(await readFile(resolve(root,"build-info.json"),"utf8"));
const newId="f".repeat(20)===build.build?"e".repeat(20):"f".repeat(20);
let revision=1;
const otherWorker='const KEY="other-app-test";self.addEventListener("install",e=>e.waitUntil(caches.open(KEY).then(c=>c.addAll(["./","./index.html","./manifest.webmanifest"]))));self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));self.addEventListener("fetch",e=>{if(e.request.mode==="navigate")e.respondWith(caches.open(KEY).then(c=>c.match("./index.html")));});';
const otherHtml='<!doctype html><meta charset="utf-8"><title>Otra PWA</title><link rel="manifest" href="./manifest.webmanifest"><h1>Otra PWA</h1><script>navigator.serviceWorker.register("./sw.js",{scope:"./"})</script>';
const otherManifest=JSON.stringify({name:"Otra PWA",id:"./other",start_url:"./",scope:"./",display:"standalone"});
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,"http://localhost");
    if(u.pathname.startsWith("/OtherApp/")){
      const rel=u.pathname.slice(10)||"index.html",files={"index.html":otherHtml,"sw.js":otherWorker,"manifest.webmanifest":otherManifest};
      if(!(rel in files)){res.writeHead(404).end();return;}
      res.writeHead(200,{"Content-Type":types[extname(rel)]||"text/plain","Cache-Control":"no-cache"});res.end(files[rel]);return;
    }
    if(!u.pathname.startsWith("/Libellus/")){res.writeHead(404).end();return;}
    let rel=decodeURIComponent(u.pathname.slice(10))||"index.html";
    if(revision===2&&rel.startsWith("assets/")){
      if(!rel.startsWith("assets/"+newId+"/")){res.writeHead(404).end();return;}
      rel=rel.replace("assets/"+newId+"/","assets/"+build.build+"/");
    }
    const path=resolve(root,rel);if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
    let bytes=await readFile(path);
    if(revision===2&&["index.html","sw.js","build-info.json"].includes(rel)){
      let s=bytes.toString().replaceAll(build.build,newId);
      if(rel==="index.html")s=s.replace("</footer>"," · Actualización de prueba</footer>");
      bytes=Buffer.from(s);
    }
    res.writeHead(200,{"Content-Type":types[extname(path)]||"application/octet-stream","Cache-Control":"no-cache"});res.end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+server.address().port+"/Libellus/";
const sample=await PDFDocument.create();
for(let i=0;i<4;i++){const p=sample.addPage([400,300]);p.drawRectangle({x:0,y:0,width:200,height:300,color:rgb(1,0,0)});if(i!==3)p.drawRectangle({x:200,y:0,width:200,height:300,color:rgb(0,1,0)});}
const file={name:"sample.pdf",mimeType:"application/pdf",buffer:Buffer.from(await sample.save())};
const single=await PDFDocument.create();for(let i=0;i<5;i++){const p=single.addPage([200,300]);p.drawText("Page "+(i+1),{x:20,y:80});}
const singleFile={name:"portrait.pdf",mimeType:"application/pdf",buffer:Buffer.from(await single.save())};
const numbered=await PDFDocument.create(),unnumbered=await PDFDocument.create();
for(let i=0;i<3;i++){
  const a=numbered.addPage([400,300]),b=unnumbered.addPage([400,300]);
  for(let k=0;k<2;k++){
    for(const p of [a,b])p.drawText("Texto del cuaderno para revisar",{x:k*200+15,y:160,size:9});
    a.drawText((i*2+k+1)+" | 6",{x:k*200+90,y:22,size:9});
  }
}
const auditFile=(doc,name)=>({name,mimeType:"application/pdf",buffer:null,doc});
const auditFiles=await Promise.all([auditFile(numbered,"numbered.pdf"),auditFile(unnumbered,"unnumbered.pdf")].map(async f=>({name:f.name,mimeType:f.mimeType,buffer:Buffer.from(await f.doc.save())})));
async function run(browserType,name){
  revision=1;
  const browser=await browserType.launch({headless:true}),context=await browser.newContext({viewport:{width:820,height:1180},acceptDownloads:true,colorScheme:"light"});
  const page=await context.newPage();const errors=[];const requests=[];
  page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>requests.push(r.url()));
  try{
    const sibling=await context.newPage(),otherURL=new URL("../OtherApp/",url).href;
    await sibling.goto(otherURL);
    await sibling.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:90000});
    assert.equal(await sibling.title(),"Otra PWA");
    await page.goto(url);
    const accent=()=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
    const initial=await accent();
    const headerTop=()=>page.locator("header").evaluate(e=>e.getBoundingClientRect().top);
    assert.ok(await headerTop()>=24,"Desktop header spacing");
    const assertOLED=async()=>{
      const colors=await page.evaluate(()=>({theme:document.documentElement.dataset.theme,meta:document.querySelector('meta[name="theme-color"]').content,root:getComputedStyle(document.documentElement).backgroundColor,body:getComputedStyle(document.body).backgroundColor,panel:getComputedStyle(document.querySelector(".panel")).backgroundColor,drop:getComputedStyle(document.querySelector("#drop")).backgroundColor,menu:getComputedStyle(document.querySelector(".accent-picker")).backgroundColor,control:getComputedStyle(document.querySelector("#accentSelect")).backgroundColor,soft:getComputedStyle(document.documentElement).getPropertyValue("--soft").trim()}));
      assert.deepEqual(colors,{theme:"dark",meta:"#000000",root:"rgb(0, 0, 0)",body:"rgb(0, 0, 0)",panel:"rgb(0, 0, 0)",drop:"rgb(0, 0, 0)",menu:"rgb(0, 0, 0)",control:"rgb(0, 0, 0)",soft:"#000000"});
    };
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),"rgb(244, 244, 239)");
    await page.locator("#accentMenu summary").click();
    await page.locator("#accentSelect").selectOption("red");
    assert.notEqual(await accent(),initial);
    await page.locator("#accentSelect").selectOption("custom");
    await page.locator("#accentCustom").evaluate(e=>{e.value="#0044ee";e.dispatchEvent(new Event("input",{bubbles:true}));});
    const customLight=await accent();
    assert.equal(await page.locator("#accentCustom").inputValue(),"#0044ee");
    await page.locator("#theme").click();
    const customDark=await accent();assert.notEqual(customDark,customLight);await assertOLED();
    await page.reload({waitUntil:"load"});
    assert.equal(await page.locator("#accentSelect").inputValue(),"custom");
    assert.equal(await page.locator("#accentCustom").inputValue(),"#0044ee");
    assert.equal(await accent(),customDark);await assertOLED();
    await page.locator("#accentMenu summary").click();
    await page.locator("#accentSelect").selectOption("blue");
    await page.keyboard.press("Escape");assert.equal(await page.locator("#accentMenu").evaluate(e=>e.open),false);
    await page.setViewportSize({width:320,height:740});
    assert.ok(await headerTop()>=36,"Mobile header needs 20 extra pixels");
    await page.locator("#accentMenu summary").click();
    const menu=await page.locator(".accent-picker").boundingBox();assert.ok(menu&&menu.x>=0&&menu.x+menu.width<=321,JSON.stringify(menu));
    await page.keyboard.press("Escape");await page.setViewportSize({width:820,height:1180});
    const touchContext=await browser.newContext({viewport:{width:820,height:1180},hasTouch:true,colorScheme:"dark"});
    try{const tablet=await touchContext.newPage();await tablet.goto(url);const info=await tablet.evaluate(()=>({coarse:matchMedia("(any-pointer:coarse)").matches,top:document.querySelector("header").getBoundingClientRect().top}));assert.ok(info.coarse&&info.top>=44,"Tablet header clearance: "+JSON.stringify(info));}finally{await touchContext.close();}
    await page.locator("#files").setInputFiles(auditFiles[0]);
    await page.waitForFunction(()=>document.querySelector("#numberAuditText").textContent.includes("Numeración detectada"),{},{timeout:60000});
    assert.match(await page.locator("#numberAuditText").innerText(),/6 con indicios/);
    assert.equal(await page.locator("#offerNumbers").isVisible(),false);
    await page.locator("#advancedOptions > summary").click();await page.locator("#numberPages").check();
    page.once("dialog",d=>d.dismiss());await page.locator("#generate").click();assert.equal(await page.locator("#downloads a[download]").count(),0);
    await page.locator("#numberPages").uncheck();await page.locator("#advancedOptions > summary").click();
    await page.locator(".file-row button").last().click();
    await page.locator("#files").setInputFiles(auditFiles[1]);
    await page.waitForFunction(()=>document.querySelector("#numberAuditText").textContent.includes("Sin numeración detectable"),{},{timeout:60000});
    assert.match(await page.locator("#numberAuditText").innerText(),/6 sin indicios/);
    await page.locator("#offerNumbers").click();
    assert.equal(await page.locator("#numberPages").isChecked(),true);
    await page.locator("#advancedOptions > summary").click();
    await page.locator(".file-row button").last().click();
    await page.locator("#files").setInputFiles(file);
    await page.locator("#generate").waitFor({state:"visible"});await page.waitForFunction(()=>!document.querySelector("#generate").disabled);
    assert.match(await page.locator("#fileList").innerText(),/8 págs/);
    await page.waitForFunction(()=>document.querySelector("#numberAuditText").textContent.includes("Numeración no verificable"),{},{timeout:60000});
    assert.equal(await page.locator("#offerNumbers").isVisible(),false);
    await page.locator("#preview").click();await page.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true] canvas").length===4,{},{timeout:60000});
    assert.equal(await page.locator(".page-label").first().innerText(),"8 | 1");
    assert.equal(await page.locator(".paper").first().evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(255, 255, 255)");
    const pixel=await page.locator(".paper canvas").first().evaluate(c=>Array.from(c.getContext("2d").getImageData(Math.floor(c.width*.75),Math.floor(c.height*.2),1,1).data));
    assert.ok(pixel[0]>240&&pixel[1]<20&&pixel[2]<20,JSON.stringify(pixel));
    assert.match(await page.locator("#verification").innerText(),/8 páginas en orden · 0 blancos añadidos · 2 hojas/);
    await page.locator("#readMode").click();await page.waitForFunction(()=>document.querySelectorAll(".fold-leaf canvas").length===1&&!document.querySelector("#next").disabled);
    assert.deepEqual(await page.locator(".fold-leaf .page-label").allTextContents(),["Exterior","1"]);
    await page.locator("#next").click();await page.waitForFunction(()=>document.querySelectorAll(".fold-leaf canvas").length===2&&!document.querySelector("#next").disabled);
    assert.deepEqual(await page.locator(".fold-leaf .page-label").allTextContents(),["2","3"]);
    const pixels=await page.locator(".fold-leaf canvas").evaluateAll(cs=>cs.map(c=>Array.from(c.getContext("2d").getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data)));
    assert.ok(pixels[0][1]>240&&pixels[0][0]<20,JSON.stringify(pixels));
    assert.ok(pixels[1][0]>240&&pixels[1][1]<20,JSON.stringify(pixels));
    await page.locator("#previewJump").fill("5");await page.locator("#previewJump").press("Enter");await page.locator("#previewJump").press("Tab").catch(()=>{});
    await page.waitForFunction(()=>document.querySelector(".fold-heading")?.textContent.includes("Contraportada")&&document.querySelectorAll(".fold-leaf canvas").length===1);
    assert.deepEqual(await page.locator(".fold-leaf .page-label").allTextContents(),["8","Exterior"]);
    await page.locator("#previewMode").click();await page.waitForFunction(()=>document.querySelectorAll(".paper canvas").length===0);
    await page.locator("#advancedOptions > summary").click();await page.locator("#scan").click();
    await page.locator("#blankPanel").waitFor({state:"visible",timeout:60000});
    assert.equal(await page.locator("#blankList input").count(),1);assert.match(await page.locator("#blankList").innerText(),/página 8/);
    assert.equal(await page.locator("#blankList input").first().isChecked(),false);
    await page.locator("#blankList input").first().check();await page.locator("#applyBlanks").click();
    assert.match(await page.locator("#blankSummary").innerText(),/1 página/);
    await page.locator("#preview").click();await page.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true]").length===4,{},{timeout:60000});
    assert.equal(await page.locator(".page-label").first().innerText(),"— | 1");
    assert.match(await page.locator("#verification").innerText(),/7 páginas en orden · 1 blancos añadidos/);
    await page.locator("#readMode").click();await page.waitForFunction(()=>document.querySelectorAll(".fold-leaf canvas").length===1&&!document.querySelector("#next").disabled);
    await page.locator("#previewJump").fill("5");await page.locator("#previewJump").press("Tab");
    await page.waitForFunction(()=>document.querySelector(".fold-heading")?.textContent.includes("Contraportada")&&document.querySelectorAll(".fold-leaf canvas").length===1);
    assert.deepEqual(await page.locator(".fold-leaf .page-label").allTextContents(),["Blanco añadido","Exterior"]);
    await page.locator("#preserveBack").check();
    await page.locator("#preview").click();await page.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true]").length===4&&!document.querySelector("#readMode").disabled);
    assert.equal(await page.locator(".page-label").first().innerText(),"7 | 1");
    await page.locator("#readMode").click();await page.waitForFunction(()=>document.querySelectorAll(".fold-leaf canvas").length===1&&!document.querySelector("#next").disabled);
    await page.locator("#zoomIn").click();await page.waitForFunction(()=>document.querySelector("#zoomReset").textContent==="125 %"&&!document.querySelector("#zoomIn").disabled);
    await page.locator("#expandPreview").click();assert.ok(await page.locator("#previewPanel").evaluate(e=>e.classList.contains("expanded")));
    await page.keyboard.press("Escape");assert.ok(!(await page.locator("#previewPanel").evaluate(e=>e.classList.contains("expanded"))));
    await page.locator("#previewJump").fill("5");await page.locator("#previewJump").press("Tab");
    await page.waitForFunction(()=>document.querySelector(".fold-heading")?.textContent.includes("Contraportada")&&document.querySelectorAll(".fold-leaf canvas").length===1&&!document.querySelector("#generate").disabled);
    assert.deepEqual(await page.locator(".fold-leaf .page-label").allTextContents(),["7","Exterior"]);
    await page.locator("#generate").click();await page.locator("#downloads a[download]").waitFor();
    assert.ok(await page.locator("#previewPanel").isVisible());
    await page.locator("#preserveBack").uncheck();
    await page.locator("#restoreBlanks").click();
    await page.locator("#numberPages").check();
    await page.locator("#generate").click();
    await page.waitForFunction(()=>document.querySelector("#info").textContent.includes("Carga Palatino Linotype"));
    await page.locator("#footerFont").selectOption("pagella");
    await page.locator("#preview").click();await page.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true]").length===4&&!document.querySelector("#generate").disabled);
    await page.locator("#generate").click();await page.locator("#downloads a[download]").waitFor();
    assert.ok(await page.locator("#previewPanel").isVisible());
    await page.locator("#footerFont").selectOption("palatino");await page.locator("#numberPages").uncheck();
    await page.locator(".subdetails summary").click();
    await page.locator("#profileName").fill("Aula");
    await page.locator("#saveProfile").click();assert.equal(await page.locator("#profile").inputValue(),"Aula");
    await page.locator("#paper").selectOption("a3");await page.locator("#applyProfile").click();assert.equal(await page.locator("#paper").inputValue(),"a4");
    await page.locator("#proofCount").selectOption("1");await page.locator("#proof").click();await page.locator("#downloads a[download]").waitFor();
    const trial=await page.locator("#downloads a[download]").evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())));
    assert.equal((await PDFDocument.load(Uint8Array.from(trial))).getPageCount(),2);
    await page.locator("#calibrate").click();await page.locator("#downloads a[download]").waitFor();
    const cal=await page.locator("#downloads a[download]").evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())));
    assert.equal((await PDFDocument.load(Uint8Array.from(cal))).getPageCount(),4);
    await page.locator("#generate").click();await page.locator("#downloads a[download]").waitFor();
    const bytes=await page.locator("#downloads a[download]").evaluate(async a=>Array.from(new Uint8Array(await (await fetch(a.href)).arrayBuffer())));
    assert.equal((await PDFDocument.load(Uint8Array.from(bytes))).getPageCount(),4);
    await page.locator("#signature").selectOption("4");await page.locator("#separateSignatures").check();
    await page.locator("#generate").click();await page.waitForFunction(()=>document.querySelectorAll("#downloads a[download]").length===3);
    await page.locator("#separateSignatures").uncheck();await page.locator("#signature").selectOption("0");
    await page.locator(".file-row button").last().click();
    await page.locator("#files").setInputFiles({name:"imposed.pdf",mimeType:"application/pdf",buffer:Buffer.from(bytes)});await page.waitForFunction(()=>!document.querySelector("#mode").disabled);
    await page.locator("#mode").selectOption("unbooklet");await page.locator("#paper").selectOption("original");
    await page.locator("#generate").click();await page.locator("#downloads a[download]").waitFor();
    const inverse=await page.locator("#downloads a[download]").evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())));
    assert.equal((await PDFDocument.load(Uint8Array.from(inverse))).getPageCount(),8);
    await page.locator(".file-row button").last().click();await page.locator("#mode").selectOption("booklet");await page.locator("#paper").selectOption("a4");
    await page.locator("#files").setInputFiles(singleFile);await page.waitForFunction(()=>!document.querySelector("#preview").disabled);
    await page.locator("#preview").click();await page.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true]").length===4,{},{timeout:60000});
    assert.equal(await page.locator(".page-label").first().innerText(),"— | 1");
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller),{},{timeout:90000});
    const scopes=await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).map(r=>r.scope));
    assert.ok(scopes.includes(url)&&scopes.includes(otherURL),JSON.stringify(scopes));
    const keys=await page.evaluate(()=>caches.keys());
    assert.ok(keys.includes("other-app-test")&&keys.some(k=>k.includes("archaiosmagister-libellus-")&&k.endsWith(build.build)),JSON.stringify(keys));
    const manifest=await page.evaluate(async()=>await (await fetch("./manifest.webmanifest")).json());
    assert.equal(new URL(manifest.id,url).href,new URL("./libellus",url).href);
    assert.equal(new URL(manifest.start_url,url).href,url);
    assert.ok(manifest.icons.some(i=>i.purpose==="maskable"&&i.sizes==="512x512"));
    for(const i of manifest.icons){assert.ok(i.src.includes("assets/"+build.build+"/"));const check=await page.evaluate(async src=>{const r=await fetch(src);return r.ok&&r.headers.get("content-type").includes("image/png");},i.src);assert.ok(check,i.src);}
    await context.setOffline(true);await page.reload({waitUntil:"load"});
    assert.equal(await page.locator("#accentSelect").inputValue(),"blue");await assertOLED();
    await sibling.reload({waitUntil:"load"});assert.equal(await sibling.title(),"Otra PWA");
    await page.locator("#files").setInputFiles(file);await page.waitForFunction(()=>!document.querySelector("#preview").disabled);
    await page.locator("#preview").click();await page.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true]").length===4,{},{timeout:60000});
    await page.locator("#readMode").click();await page.waitForFunction(()=>document.querySelectorAll(".fold-leaf canvas").length===1&&!document.querySelector("#next").disabled);
    assert.deepEqual(await page.locator(".fold-leaf .page-label").allTextContents(),["Exterior","1"]);
    await page.locator("#generate").click();await page.locator("#downloads a[download]").waitFor();
    await context.setOffline(false);
    const oldPage=await context.newPage(),oldErrors=[];oldPage.on("pageerror",e=>oldErrors.push(e.message));
    await oldPage.goto(url);
    await oldPage.locator("#files").setInputFiles(singleFile);
    await oldPage.waitForFunction(()=>!document.querySelector("#preview").disabled);
    revision=2;
    page.once("dialog",d=>d.dismiss());
    await page.locator("#update").click();
    await page.waitForFunction(()=>document.querySelector("#info").textContent.includes("Actualización pendiente"),{},{timeout:90000});
    assert.match(await page.locator("#fileList").innerText(),/sample\.pdf/);
    page.once("dialog",d=>d.accept());
    await page.locator("#update").click();
    await page.waitForFunction(()=>document.querySelector("footer")?.textContent.includes("Actualización de prueba"),{},{timeout:90000});
    assert.equal(await page.locator(".file-row").count(),0);
    await oldPage.waitForFunction(()=>document.querySelector("#update").textContent==="Recargar",{},{timeout:60000});
    assert.match(await oldPage.locator("#fileList").innerText(),/portrait\.pdf/);
    await oldPage.locator("#preview").click();
    await oldPage.waitForFunction(()=>document.querySelectorAll(".paper[data-rendered=true]").length===4,{},{timeout:60000});
    assert.equal(oldErrors.length,0,oldErrors.join("\n"));
    await oldPage.close();
    const cacheKeys=await page.evaluate(()=>caches.keys());
    assert.ok(cacheKeys.includes("other-app-test")&&cacheKeys.some(k=>k.endsWith(build.build))&&cacheKeys.some(k=>k.endsWith(newId)),JSON.stringify(cacheKeys));
    await context.setOffline(true);await sibling.reload({waitUntil:"load"});assert.equal(await sibling.title(),"Otra PWA");
    await page.reload({waitUntil:"load"});await page.locator("#files").setInputFiles(file);
    await page.waitForFunction(()=>!document.querySelector("#generate").disabled);
    await page.locator("#generate").click();await page.locator("#downloads a[download]").waitFor();
    assert.equal(errors.length,0,errors.join("\n"));
    assert.ok(requests.every(u=>u.startsWith(url)||u.startsWith("blob:")||u.startsWith("data:")),requests.filter(u=>!u.startsWith(url)).join("\n"));
    console.log(name+": import, preview pixels, blanks, folded booklet, export, offline, scoped sibling PWA and safe update passed");
  }finally{await browser.close();}
}
try{for(const [type,name] of [[chromium,"Chromium"],[webkit,"WebKit"]])await run(type,name);}finally{await new Promise(r=>server.close(r));}
