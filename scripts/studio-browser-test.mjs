import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {resolve,extname,sep} from "node:path";
import {chromium,webkit} from "playwright";
import {PDFDocument,PDFOperator,PDFName,PDFHexString,rgb} from "pdf-lib";
import {zipSync,unzipSync} from "fflate";
import {testStudioGlass} from "./studio-glass-browser-test.mjs";

// Exercise the visible choice, not a hidden implementation detail.
async function selectStudioOption(page,id,value){
  const button=page.locator('[data-segments="'+id+'"] button[data-value="'+value+'"]');
  await button.click();
  assert.equal(await page.locator("#"+id).inputValue(),value,id+" native value");
  assert.equal(await button.getAttribute("aria-checked"),"true",id+" segment state");
}

const roots={"/LibellusStudio/":resolve("dist-studio"),"/Libellus/":resolve("dist")},types={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".css":"text/css",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".wasm":"application/wasm",".otf":"font/otf"};
const studioBuild=JSON.parse(await readFile(resolve(roots["/LibellusStudio/"],"build-info.json"),"utf8"));
const upgradeId=studioBuild.build==="f".repeat(20)?"e".repeat(20):"f".repeat(20);
let studioRevision=1;
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,"http://localhost"),prefix=Object.keys(roots).find(k=>u.pathname.startsWith(k));
    if(!prefix){res.writeHead(404).end();return;}
    const root=roots[prefix],upgrade=prefix==="/LibellusStudio/"&&studioRevision===2;
    let rel=decodeURIComponent(u.pathname.slice(prefix.length))||"index.html";
    if(upgrade&&rel.startsWith("assets/")){
      if(!rel.startsWith("assets/"+upgradeId+"/")){res.writeHead(404).end();return;}
      rel=rel.replace("assets/"+upgradeId+"/","assets/"+studioBuild.build+"/");
    }
    const path=resolve(root,rel);if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
    let bytes=await readFile(path);
    if(upgrade&&["index.html","sw.js","build-info.json","manifest.webmanifest","release-manifest.json"].includes(rel)){
      let content=bytes.toString().replaceAll(studioBuild.build,upgradeId);
      if(rel==="index.html")content=content.replace("</footer>","<span id=\"qaUpgradeMarker\">Actualización de prueba</span></footer>");
      bytes=Buffer.from(content);
    }
    res.writeHead(200,{"Content-Type":types[extname(path)]||"application/octet-stream","Cache-Control":"no-cache"});res.end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));const origin="http://127.0.0.1:"+server.address().port,url=origin+"/LibellusStudio/";
const sample=await PDFDocument.create();for(const [i,color] of [rgb(1,0,0),rgb(0,1,0),rgb(0,0,1)].entries()){const p=sample.addPage([200+i*10,300]);p.drawRectangle({x:0,y:0,width:p.getWidth(),height:p.getHeight(),color});}
const file={name:"sample.pdf",mimeType:"application/pdf",buffer:Buffer.from(await sample.save())};
const other=await PDFDocument.create();other.addPage([240,310]).drawText("Other");const otherFile={name:"other.pdf",mimeType:"application/pdf",buffer:Buffer.from(await other.save())};
const textDoc=await PDFDocument.create();
for(let i=0;i<2;i++){const p=textDoc.addPage([240,320]);p.drawText("Texto del cuaderno para revisar",{x:30,y:170,size:10});}
const textFile={name:"cuaderno.pdf",mimeType:"application/pdf",buffer:Buffer.from(await textDoc.save())};
async function run(browserType,name){
  studioRevision=1;
  const browser=await browserType.launch({headless:true,...(name==="Chromium"?{args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]}:{})}),context=await browser.newContext({viewport:{width:820,height:1180},colorScheme:"dark",acceptDownloads:true}),page=await context.newPage(),errors=[],requests=[];
  page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>requests.push(r.url()));
  try{
    await testStudioGlass({browser,url,file,name});
    const stable=await context.newPage();await stable.goto(origin+"/Libellus/");await stable.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:90000});assert.equal(await stable.title(),"Libellus");
    await page.goto(url);assert.equal(await page.title(),"Libellus Studio");
    assert.equal(await page.locator("#studioVersion").textContent(),"Procesamiento local · Studio "+studioBuild.version);
    if(studioBuild.wordDelivery==="local-package"){
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:120000});
      if(!await page.evaluate(()=>crossOriginIsolated))await page.reload();
      await page.waitForFunction(()=>crossOriginIsolated&&!!navigator.serviceWorker.controller,{},{timeout:120000});
    }
    await page.setViewportSize({width:320,height:780});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"home overflow at 320px");
    assert.ok(await page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector("main")).paddingTop)>=44),"safe-area clearance");
    await page.setViewportSize({width:820,height:1180});
    await page.locator("#search").fill("extraer texto");assert.equal(await page.locator("[data-tool]:visible").count(),1);await page.locator("#search").clear();

    {
    // Real regression for the PDF produced by LibreOffice: a glyph sequence
    // with an explicit replacement /ActualText. No engine download required.
    const semanticDoc=await PDFDocument.create(),semanticPage=semanticDoc.addPage([148*72/25.4,210*72/25.4]);
    const marked=semanticDoc.context.obj({ActualText:PDFHexString.fromText("ό")});
    semanticPage.pushOperators(PDFOperator.of("BDC",[PDFName.of("Span"),marked]));
    semanticPage.drawText("o",{x:50,y:500,size:12});
    semanticPage.pushOperators(PDFOperator.of("EMC"));
    semanticPage.drawText("APPENDIX GRAMMATICÆ",{x:50,y:470,size:12});
    const semanticBytes=Array.from(await semanticDoc.save());
    const report=await page.evaluate(async data=>{
      const build=await(await fetch("./build-info.json")).json(),base=new URL("./assets/"+build.build+"/",location.href);
      const {auditWordPDF}=await import(new URL("word-audit.mjs",base).href);
      return auditWordPDF(new Uint8Array(data),"ό Appendix grammaticæ");
    },semanticBytes);
    assert.deepEqual(report.warnings,[]);assert.equal(report.actualTextSpans,1);assert.equal(report.loss,0);
    // Real DOCX ZIP fixtures; both browser engines test detection and XML preservation.
    const wordNs="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    const xml=(s)=>new TextEncoder().encode(s);
    const wordFixture=(width,height,first="")=>Buffer.from(zipSync({
      "[Content_Types].xml":xml('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
      "word/document.xml":xml('<w:document xmlns:w="'+wordNs+'"><w:body>'+first+'<w:p><w:r><w:rPr><w:i/><w:sz w:val="22"/></w:rPr><w:t>prœlium · ἄνθρωπος</w:t></w:r></w:p><w:sectPr><w:pgSz w:w="'+width+'" w:h="'+height+'"/><w:pgMar w:left="1701" w:right="1417" w:top="1417" w:bottom="1417" w:header="709" w:footer="709"/></w:sectPr></w:body></w:document>'),
      "word/styles.xml":xml('<w:styles xmlns:w="'+wordNs+'"/>')
    }));
    const wordFile=(buffer)=>({name:"fixture.docx",mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",buffer});
    await page.locator('[data-tool="word"]').click();
    await page.waitForFunction(()=>!document.querySelector("#wordWorkspace").hidden&&document.querySelector("#wordFile").onchange);
    if(studioBuild.wordDelivery==="local-package"){
      assert.ok(await page.locator("#wordBetaLink").isHidden());
      await page.waitForFunction(()=>document.querySelector("#wordWorkspace").dataset.wordRuntimeStatus==="missing",{},{timeout:20000});
      assert.ok(await page.locator("#wordManual").evaluate(x=>!x.open));
      await page.locator("#wordManual summary").click();
    }
    const a4=wordFixture(11906,16838),a5=wordFixture(8391,11906);
    await page.locator("#wordFile").setInputFiles(wordFile(a4));
    await page.waitForFunction(()=>document.querySelector("#wordDetected").textContent.includes("A4 vertical"));
    assert.match(await page.locator("#wordFileLabel").textContent(),/\.docx$/i);
    const wordViewport=page.viewportSize();
    await page.setViewportSize({width:1024,height:768});
    assert.ok(await page.locator(".word-output").isVisible(),"Word output placeholder on wide screen");
    assert.ok(await page.locator(".word-split").evaluate(e=>e.querySelector(".word-output").getBoundingClientRect().left>e.querySelector(".word-inspector").getBoundingClientRect().right));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Word landscape overflow");
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.locator(".word-output").isHidden(),"no empty Word output panel on phone");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Word phone overflow");
    await page.setViewportSize(wordViewport);
    if(studioBuild.wordDelivery==="local-package"){assert.ok(await page.locator("#wordConvert").isEnabled());assert.ok(await page.locator("#wordCompare").isEnabled());}
    await page.locator("#wordPrepare").click();
    const [downloadWord]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").click()]);
    const adapted=unzipSync(new Uint8Array(await readFile(await downloadWord.path())));
    const adaptedXml=new TextDecoder().decode(adapted["word/document.xml"]);
    assert.match(adaptedXml,/w:w="8391"/);assert.match(adaptedXml,/w:h="11906"/);assert.match(adaptedXml,/w:footer="709"/);assert.match(adaptedXml,/w:val="22"/);assert.match(adaptedXml,/prœlium · ἄνθρωπος/);
    assert.deepEqual(adapted["word/styles.xml"],unzipSync(a4)["word/styles.xml"]);
    await page.locator("#wordFile").setInputFiles(wordFile(a5));
    await page.waitForFunction(()=>document.querySelector("#wordDetected").textContent.includes("A5 vertical"));
    await page.locator("#wordPrepare").click();
    const [downloadA5]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").click()]);
    assert.deepEqual(await readFile(await downloadA5.path()),a5);
    const source=await PDFDocument.create();for(let i=0;i<5;i++)source.addPage([148*72/25.4,210*72/25.4]).drawText("Page "+(i+1));
    await page.locator("#wordPDF").setInputFiles({name:"reading.pdf",mimeType:"application/pdf",buffer:Buffer.from(await source.save())});
    await page.waitForFunction(()=>document.querySelectorAll("#wordResults a").length===2);
    const [booklet]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").nth(1).click()]);
    const imposed=await PDFDocument.load(await readFile(await booklet.path()));assert.equal(imposed.getPageCount(),4);assert.ok(Math.abs(imposed.getPage(0).getWidth()-297*72/25.4)<.1);
    assert.match(await page.locator("#wordStatus").textContent(),/3 blancos/);
    const mixed=wordFixture(8391,11906,'<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:pPr></w:p>');
    await page.locator("#wordFile").setInputFiles(wordFile(mixed));
    await page.waitForFunction(()=>document.querySelector("#wordDetected").textContent.includes("mixtos"));
    assert.ok(await page.locator("#wordPrepare").isDisabled());
    await selectStudioOption(page,"wordMode","adapt");assert.ok(await page.locator("#wordPrepare").isEnabled());
    // Wide fixed table: auto cannot silently clip; explicit adaptation changes widths.
    const table='<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="8500"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="4250"/><w:gridCol w:w="4250"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="4250" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>amaveramus</w:t></w:r></w:p></w:tc><w:tc><w:tcPr><w:tcW w:w="4250" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>ἄνθρωπος</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
    await page.locator("#wordFile").setInputFiles(wordFile(wordFixture(11906,16838,table)));
    await page.waitForFunction(()=>document.querySelector("#wordDecision").textContent.includes("desbordar"));
    assert.ok(await page.locator("#wordPrepare").isDisabled());
    await selectStudioOption(page,"wordMode","adapt");
    await page.locator("#wordPrepare").click();
    const [adjustedWord]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").click()]);
    const adjustedXml=new TextDecoder().decode(unzipSync(new Uint8Array(await readFile(await adjustedWord.path())))["word/document.xml"]);
    assert.doesNotMatch(adjustedXml,/w:w="8500"/);assert.match(adjustedXml,/amaveramus/);assert.match(adjustedXml,/ἄνθρωπος/);
    const impossible=table.replace("amaveramus","supercalifragilisticoespialidoso".repeat(12));
    await page.locator("#wordFile").setInputFiles(wordFile(wordFixture(11906,16838,impossible)));
    await page.waitForFunction(()=>document.querySelector("#wordDecision").textContent.includes("desbordar"));
    await selectStudioOption(page,"wordMode","adapt");await selectStudioOption(page,"wordMargins","booklet");
    await page.locator("#wordPrepare").click();
    await page.waitForFunction(()=>document.querySelector("#wordStatus").textContent.includes("necesita aproximadamente"));
    assert.equal(await page.locator("#wordResults a").count(),0);
    await selectStudioOption(page,"wordMode","scale");assert.ok(await page.locator("#wordPrepare").isEnabled());
    await page.locator("#homeButton").click();

    // Native Word operations, tested independently of the external conversion package.
    const extraSection='<w:p><w:pPr><w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:left="1701" w:right="1417" w:top="1417" w:bottom="1417" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:pPr></w:p>';
    const nativeInput=wordFixture(8391,11906,extraSection+table),originalParts=unzipSync(nativeInput),decoder=new TextDecoder(),originalXML=decoder.decode(originalParts["word/document.xml"]);
    const openNative=async(tool,buffer=nativeInput)=>{
      await page.locator('[data-tool="'+tool+'"]').click();
      await page.waitForFunction(t=>document.querySelector("#wordWorkspace").dataset.wordTool===t&&!!document.querySelector("#wordFile").onchange,tool);
      await page.locator("#wordFile").setInputFiles(wordFile(buffer));
      await page.waitForFunction(()=>document.querySelector("#wordWorkspace").dataset.hasDocument==="true"&&!document.querySelector("#wordFile").disabled);
      assert.ok(await page.locator("#wordBookletOptions").isHidden());
      assert.ok(await page.locator("#wordConvert").isHidden());
    };
    const nativeChoice=async(name,value)=>{
      const b=page.locator('[data-word-choice="'+name+'"] [data-value="'+value+'"]');await b.click();assert.equal(await b.getAttribute("aria-pressed"),"true");
    };
    const saveNative=async()=>{
      await page.locator("#wordEditRun").click();
      await page.waitForFunction(()=>document.querySelectorAll("#wordResults a[download]").length===1&&!document.querySelector("#wordEditRun").disabled||document.querySelector("#wordStatus").textContent.startsWith("No se pudo completar"));
      assert.equal(await page.locator("#wordResults a").count(),1,await page.locator("#wordStatus").textContent());
      const [d]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").click()]);
      const parts=unzipSync(new Uint8Array(await readFile(await d.path()))),out=decoder.decode(parts["word/document.xml"]);
      for(const tag of ["t","rPr"]){const re=new RegExp("<w:"+tag+"(?:\\s[^>]*)?>[\\s\\S]*?<\\/w:"+tag+">","g");assert.deepEqual(out.match(re),originalXML.match(re),tag+" must be preserved");}
      assert.deepEqual(parts["word/styles.xml"],originalParts["word/styles.xml"]);
      return {parts,out};
    };
    const nativeViewport=page.viewportSize();
    const checkNativeLayout=async()=>{
      for(const width of [320,360,390,600,820,1024,1440]){
        await page.setViewportSize({width,height:900});
        for(let theme=0;theme<2;theme++){
          const bad=await page.evaluate(()=>{
            const root=document.querySelector("#wordWorkspace"),b=root.getBoundingClientRect(),bad=[];
            for(const e of root.querySelectorAll("button,input,select,.word-rule,.word-switch,.word-structure-row,.word-native-tools,.word-inspector,.word-output")){
              if(!e.getClientRects().length||e.hidden||!e.offsetWidth||!e.offsetHeight)continue;
              const r=e.getBoundingClientRect();if(r.left<b.left-3||r.right>b.right+3||(!["INPUT","SELECT"].includes(e.tagName)&&e.scrollWidth>e.clientWidth+4))bad.push(e.id||e.textContent.slice(0,50));
            }
            if(document.documentElement.scrollWidth>innerWidth+2)bad.push("document overflow");return bad;
          });assert.deepEqual(bad,[],name+" native layout "+width);
          await page.locator("#theme").click();
        }
      }
      await page.setViewportSize(nativeViewport);
    };
    await openNative("wordpage");
    await page.locator("#wordSectionScope").selectOption("2");await nativeChoice("format","a4");await nativeChoice("orientation","landscape");
    await page.locator("#wordMarginLeft").fill("20");await page.locator("#wordPageTools details summary").click();await page.locator("#wordMarginFooter").fill("12.5");
    const pageCopy=await saveNative();assert.match(pageCopy.out,/w:w="11906" w:h="16838"/);assert.match(pageCopy.out,/w:w="16838" w:h="11906" w:orient="landscape"/);assert.match(pageCopy.out,/w:left="1134"/);
    await checkNativeLayout();await page.locator("#homeButton").click();
    await openNative("wordtables");await page.locator("#wordNoSplit").check();await page.locator("#wordRepeatHeader").check();
    const tablesCopy=await saveNative();assert.match(tablesCopy.out,/w:cantSplit/);assert.match(tablesCopy.out,/w:tblHeader/);assert.doesNotMatch(tablesCopy.out,/w:w="8500"/);
    await checkNativeLayout();await page.locator("#homeButton").click();
    await openNative("wordnumber");await page.locator("#wordSkipFirst").check();
    const numberCopy=await saveNative();assert.equal((numberCopy.out.match(/<w:footerReference /g)||[]).length,6);
    assert.equal((numberCopy.out.match(/<w:titlePg /g)||[]).length,1);assert.equal((numberCopy.out.match(/w:start="/g)||[]).length,1);
    const footerParts=Object.keys(numberCopy.parts).filter(k=>/^word\/footer\d+\.xml$/.test(k));assert.equal(footerParts.length,2);
    assert.equal(footerParts.filter(k=>decoder.decode(numberCopy.parts[k]).includes('w:instr=" PAGE "')).length,1);
    assert.ok(numberCopy.parts["word/_rels/document.xml.rels"]);await checkNativeLayout();
    // Import the numbered copy: an existing footer must never be overwritten.
    await page.locator("#wordFile").setInputFiles(wordFile(Buffer.from(zipSync(numberCopy.parts))));
    await page.waitForFunction(()=>document.querySelector("#wordNumberBlock").textContent.includes("ya tiene pies"));
    assert.ok(await page.locator("#wordEditRun").isDisabled());
    await page.locator("#wordClear").click();assert.ok(await page.locator("#wordNumberTools").isHidden());
    await page.locator("#homeButton").click();
    }

    const openFocused=async tool=>{
      if(await page.locator("#homeButton").isVisible())await page.locator("#homeButton").click();
      await page.locator('[data-tool="'+tool+'"]').click();
      await page.waitForFunction(t=>document.querySelector("#workspace").dataset.activeTool===t&&!document.querySelector("#layoutToggle").disabled,tool);
    };
    const visiblePanels=async()=>page.locator("#toolSettings > .tool-panel:visible").evaluateAll(els=>els.map(e=>e.id));
    await mkdir(".qa-studio/ui",{recursive:true});
    const captureOptions=async(label)=>page.screenshot({path:".qa-studio/ui/"+name+"-"+label+".png",fullPage:true,animations:"disabled"});
    const checkOptions=async(label)=>{
      const result=await page.evaluate(()=>{
        const workspace=document.querySelector("#workspace"),boundary=workspace.getBoundingClientRect(),problems=[];
        const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden";
        for(const e of workspace.querySelectorAll(".fields>label,.segmented-field,.stack-label,.checks>label.check,.option-group,.action-row")){
          if(!visible(e))continue;
          const r=e.getBoundingClientRect();
          if(r.left<boundary.left-2||r.right>boundary.right+2||e.scrollWidth>e.clientWidth+3)problems.push((e.id||e.textContent.trim().slice(0,44))+" overflow");
        }
        for(const e of workspace.querySelectorAll(".fields select,.fields input:not([type=checkbox]),.segments>button,.action-row>button,.checks>label.check,.annotation-tools button,.page-nav-arrow")){
          if(visible(e)&&e.getBoundingClientRect().height<40)problems.push((e.id||e.textContent.trim().slice(0,44))+" too small");
        }
        for(const group of workspace.querySelectorAll("[data-segments]")){
          if(!visible(group))continue;
          const select=document.getElementById(group.dataset.segments),buttons=Array.from(group.querySelectorAll("button"));
          const active=buttons.filter(b=>b.getAttribute("aria-checked")==="true"),enabled=buttons.filter(b=>!b.disabled);
          if(!select||!select.hidden||group.getAttribute("role")!=="radiogroup"||!document.getElementById(group.getAttribute("aria-labelledby")))problems.push(group.dataset.segments+" missing accessible group");
          if(active.length!==1||active[0]?.dataset.value!==select?.value)problems.push(group.dataset.segments+" state mismatch");
          if(buttons.filter(b=>b.tabIndex===0).length!==(enabled.length?1:0))problems.push(group.dataset.segments+" keyboard tab stop mismatch");
          if(buttons.some(b=>!b.getAttribute("aria-label")||b.disabled!==(select.disabled||Array.from(select.options).find(o=>o.value===b.dataset.value).disabled)))problems.push(group.dataset.segments+" disabled/name mismatch");
        }
        // Toolbar commands and standalone switches can overflow without
        // causing document-level scrolling (for example a flex-shrunk primary).
        for(const e of workspace.querySelectorAll("button:not(.thumbnail):not(.handle):not(.crop-handle),.page-top,.download,.check")){
          if(!visible(e))continue;
          const r=e.getBoundingClientRect();
          if(!r.width||!r.height)continue;
          if(r.left<boundary.left-3||r.right>boundary.right+3||e.scrollWidth>e.clientWidth+4)problems.push((e.id||e.textContent.trim().slice(0,44))+" clipped");
        }
        return {problems,width:document.documentElement.scrollWidth,inner:innerWidth};
      });
      assert.deepEqual(result.problems,[],label+" option layout");assert.ok(result.width<=result.inner+2,label+" page overflow");
    };

    const checkDocumentSplit=async(panel,sideBySide)=>{
      const result=await page.locator("#"+panel+" .document-split").evaluate(e=>{
        const a=e.querySelector(".workspace-inspector").getBoundingClientRect(),b=e.querySelector(".document-stage").getBoundingClientRect();
        return {a:{left:a.left,right:a.right,top:a.top,bottom:a.bottom},b:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},width:document.documentElement.scrollWidth,inner:innerWidth};
      });
      if(sideBySide)assert.ok(result.b.left>=result.a.right+6,panel+" preview must be beside settings");
      else assert.ok(result.b.top>=result.a.bottom-1,panel+" preview must follow settings");
      assert.ok(result.width<=result.inner+2,panel+" document split overflow");
    };
    const focusedTools={
      organize:null,extract:null,split:"splitPanel",interleave:"interleavePanel",booklet:"bookletPanel",
      crop:"editPanel",resize:"editPanel",watermark:"editPanel",number:"numberPanel",annotate:"annotationPanel",
      imagepdf:null,pdfimages:"conversionPanel",compress:"conversionPanel",grayscale:"conversionPanel",extracttext:"conversionPanel",extractimages:"conversionPanel",
      ocr:"ocrPanel",metadata:"metadataPanel",bookmarks:"bookmarkPanel",protect:"securityPanel"
    };
    const direct=new Set(["split","booklet","pdfimages","compress","grayscale","extracttext","extractimages","ocr","protect"]);
    const protectionEnabled=await page.locator('[data-tool="protect"]').isVisible();
    for(const [tool,panel] of Object.entries(focusedTools)){
      if(tool==="protect"&&!protectionEnabled)continue;
      await openFocused(tool);
      assert.equal(await page.locator("#workspace").getAttribute("data-layout"),"focused");
      assert.deepEqual(await visiblePanels(),panel?[panel]:[],tool+" has unrelated options");
      if(panel)assert.ok(await page.locator("#"+panel).evaluate(e=>e.open));
      assert.equal(await page.locator("#normalExport").isHidden(),direct.has(tool),tool+" wrong export action");
      if(["crop","resize","watermark"].includes(tool))assert.ok(await page.locator("#editKind").isHidden());
      if(panel==="conversionPanel")assert.ok(await page.locator("#convertKind").isHidden());
      await page.setViewportSize({width:320,height:780});
      await checkOptions(tool+" mobile");
      await page.setViewportSize({width:820,height:1180});
      await checkOptions(tool+" tablet");
    }
    await openFocused("compress");
    await page.locator("#files").setInputFiles(file);
    await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===3);
    // Real loaded document, including conditional and narrow-inspector layouts.
    // The full engine/output assertions below remain unchanged.
    for(const [tool,panel] of Object.entries(focusedTools)){
      if(tool==="protect"&&!protectionEnabled)continue;
      await openFocused(tool);
      if(tool==="annotate")await page.waitForFunction(()=>!document.querySelector("#annotationViewport").hidden&&!document.querySelector("#layoutToggle").disabled,{},{timeout:60000});
      assert.equal(await page.locator(".page-card").count(),3,tool+" retained document");
      assert.deepEqual(await visiblePanels(),panel?[panel]:[],tool+" loaded unrelated options");
      for(const size of [{width:320,height:780},{width:360,height:800},{width:390,height:844},{width:600,height:900},{width:700,height:900},{width:900,height:768},{width:1024,height:768}]){
        await page.setViewportSize(size);
        await checkOptions(tool+" loaded "+size.width+" dark");
      }
      await page.setViewportSize({width:390,height:844});
      await page.locator("#theme").click();
      await checkOptions(tool+" loaded phone light");
      await page.locator("#theme").click();
    }
    await page.setViewportSize({width:820,height:1180});
    await openFocused("compress");
    assert.ok(!(await page.locator("#pageSelectionPanel").evaluate(e=>e.open)));
    assert.ok(await page.locator("#pages").isHidden());assert.ok(await page.locator("#convertRun").isVisible());
    assert.equal(await page.locator("#compressionFields").evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(0, 0, 0)");
    assert.equal(await page.locator("#compressionMode").evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(0, 0, 0)");
    assert.equal(await page.locator("#compressionMode").evaluate(e=>getComputedStyle(e).appearance),"none");
    await captureOptions("compress-dark-tablet");
    await page.locator("#theme").click();assert.equal(await page.locator("html").getAttribute("data-theme"),"light");
    assert.notEqual(await page.locator("#compressionFields").evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(0, 0, 0)");
    await captureOptions("compress-light-tablet");
    await page.setViewportSize({width:320,height:780});await checkOptions("compress light mobile");await captureOptions("compress-light-phone");
    await page.setViewportSize({width:820,height:1180});await page.locator("#theme").click();assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
    await page.locator('[data-segments="convertScope"] button[data-value="all"]').focus();await page.keyboard.press("ArrowRight");
    assert.equal(await page.locator("#convertScope").inputValue(),"selection");assert.equal(await page.locator('[data-segments="convertScope"] button[data-value="selection"]').getAttribute("aria-checked"),"true");
    assert.ok(await page.locator("#pageSelectionPanel").evaluate(e=>e.open));assert.ok(await page.locator("#organizerActions").isHidden());
    await selectStudioOption(page,"convertScope","all");assert.ok(!(await page.locator("#pageSelectionPanel").evaluate(e=>e.open)));
    await selectStudioOption(page,"convertScope","selection");assert.ok(await page.locator("#pageSelectionPanel").evaluate(e=>e.open));
    await page.locator("#none").click();await page.locator(".page-card input").nth(1).check();
    await page.locator("#convertRun").click();await page.waitForFunction(()=>!document.querySelector("#convertRun").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    const readFocused=async()=>PDFDocument.load(Uint8Array.from(await page.locator("#downloads a[download]").first().evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())))));
    assert.equal((await readFocused()).getPageCount(),1);
    // A selected result must not remain available for a changed selection.
    await page.locator(".page-card input").nth(0).check();
    assert.equal(await page.locator("#downloads a[download]").count(),0);
    await page.locator(".page-card input").nth(0).uncheck();
    const idsBefore=await page.locator(".page-card").evaluateAll(els=>els.map(e=>e.dataset.id));
    await openFocused("extract");
    assert.equal(await page.locator("#downloads a[download]").count(),0,"previous tool output must not remain in the new tool");
    assert.ok(await page.locator("#exportAll").isHidden());assert.ok(await page.locator("#exportSelected").isVisible());
    await page.locator("#exportSelected").click();await page.waitForFunction(()=>!document.querySelector("#exportSelected").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    assert.equal((await readFocused()).getPageCount(),1);
    await page.locator(".page-card input").nth(2).check();assert.equal(await page.locator("#downloads a[download]").count(),0);
    await page.locator(".page-card input").nth(2).uncheck();
    await openFocused("crop");
    assert.ok(await page.locator("#cropOptions").isVisible());assert.ok(await page.locator("#resizeOptions").isHidden());assert.ok(await page.locator("#watermarkOptions").isHidden());
    await captureOptions("crop-dark-tablet");
    await selectStudioOption(page,"editScope","selection");await page.locator("#cropLeft").fill("5");await page.locator("#editPreview").click();
    await page.waitForFunction(()=>document.querySelector("#editAfter canvas")&&!document.querySelector("#editPreview").disabled);
    await page.setViewportSize({width:1024,height:768});await checkDocumentSplit("editPanel",true);await checkOptions("crop landscape");await captureOptions("crop-dark-landscape");
    await page.setViewportSize({width:390,height:844});await checkDocumentSplit("editPanel",false);await checkOptions("crop phone");
    await page.setViewportSize({width:820,height:1180});
    await page.locator("#cropLeft").fill("6");
    assert.equal(await page.locator("#editAfter canvas").count(),0);assert.equal(await page.locator("#editBefore canvas").count(),1);
    assert.match(await page.locator("#editAfterState").innerText(),/Ajustes modificados/);
    await page.locator("#cropLeft").fill("5");await page.locator("#applyEdit").click();
    await page.waitForFunction(()=>!document.querySelector("#applyEdit").disabled&&document.querySelectorAll(".page-source")[1].textContent.includes("editada"));
    await page.locator("#exportAll").click();await page.waitForFunction(()=>!document.querySelector("#exportAll").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    const croppedFocused=await readFocused();assert.equal(croppedFocused.getPage(0).getWidth(),200);assert.ok(Math.abs(croppedFocused.getPage(1).getWidth()-(210-5*72/25.4))<.01);
    await openFocused("booklet");assert.ok(await page.locator("#printCutRow").isHidden());
    await page.setViewportSize({width:1024,height:768});await checkDocumentSplit("bookletPanel",true);await checkOptions("booklet landscape");
    await page.setViewportSize({width:820,height:1180});
    assert.ok(!(await page.locator("#printAdvanced").evaluate(e=>e.open)));
    assert.ok(await page.locator("#backRow").isVisible());assert.ok(await page.locator("#marksRow").isVisible());
    await selectStudioOption(page,"printInput","double");assert.ok(await page.locator("#printCutRow").isVisible());
    await page.locator("#printCut").fill("");
    await selectStudioOption(page,"printInput","single");assert.ok(await page.locator("#printCutRow").isHidden());
    await page.locator("#bookletExport").click();await page.waitForFunction(()=>!document.querySelector("#bookletExport").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    assert.equal((await readFocused()).getPageCount(),2);
    await selectStudioOption(page,"printMode","split");assert.ok(await page.locator("#printInputRow").isHidden());assert.ok(await page.locator("#printCutRow").isVisible());
    await page.locator("#bookletExport").click();await page.waitForFunction(()=>!document.querySelector("#bookletExport").disabled);
    assert.match(await page.locator("#status").innerText(),/Revisa los valores/);assert.equal(await page.locator("#downloads a[download]").count(),0);
    await page.locator("#printCut").fill("50");await selectStudioOption(page,"printMode","booklet");
    await page.locator("#printAdvanced > summary").click();
    await page.locator("#margin").fill("0.3");await page.locator("#bookletExport").click();await page.waitForFunction(()=>!document.querySelector("#bookletExport").disabled);
    assert.match(await page.locator("#status").innerText(),/Revisa los valores/);assert.equal(await page.locator("#downloads a[download]").count(),0);
    // Calibration overrides margins/cut, so unrelated invalid draft inputs
    // must not prevent generating the independent calibration sheet.
    await page.locator("#calibrate").click();await page.waitForFunction(()=>!document.querySelector("#calibrate").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    assert.equal((await readFocused()).getPageCount(),4);await page.locator("#margin").fill("0");
    await page.locator("#printManual").check();assert.ok(await page.locator("#printReverseRow").isVisible());
    const checkStyle=await page.locator("#printManualRow").evaluate(e=>{const input=e.querySelector("input"),style=getComputedStyle(input);return {checked:input.checked,appearance:style.appearance,track:style.backgroundColor,accent:style.accentColor,background:getComputedStyle(e).backgroundColor};});
    assert.equal(checkStyle.checked,true);assert.equal(checkStyle.appearance,"none");assert.equal(checkStyle.track,checkStyle.accent);assert.equal(checkStyle.background,"rgb(0, 0, 0)");assert.equal(await page.locator("#printManual").getAttribute("role"),"switch");
    await captureOptions("booklet-advanced-dark-tablet");
    await page.locator("#printManual").uncheck();assert.ok(await page.locator("#printReverseRow").isHidden());
    await openFocused("ocr");await checkOptions("OCR tablet");
    await page.locator("#theme").click();await captureOptions("ocr-light-tablet");
    await page.setViewportSize({width:320,height:780});await checkOptions("OCR light mobile");await captureOptions("ocr-light-phone");
    await page.setViewportSize({width:820,height:1180});await page.locator("#theme").click();
    await openFocused("metadata");await selectStudioOption(page,"metaMode","strip");assert.match(await page.locator("#exportSettingsText").innerText(),/Metadatos: eliminar/);
    await openFocused("number");assert.ok(await page.locator("#exportAll").isDisabled());await page.locator("#numberPages").check();assert.match(await page.locator("#exportSettingsText").innerText(),/Numeración activada/);assert.ok(!(await page.locator("#exportAll").isDisabled()));await page.locator("#numberPages").uncheck();
    await openFocused("organize");assert.deepEqual(await page.locator(".page-card").evaluateAll(els=>els.map(e=>e.dataset.id)),idsBefore);
    await page.setViewportSize({width:1024,height:768});assert.ok(await page.locator("#editor").evaluate(e=>e.querySelector(".page-grid-stage").getBoundingClientRect().left>e.querySelector(".commands").getBoundingClientRect().right));await checkOptions("organize landscape");
    await page.setViewportSize({width:820,height:1180});
    assert.ok((await page.locator(".page-source").nth(1).innerText()).includes("editada"));await page.locator("#undo").click();
    assert.ok(!(await page.locator(".page-source").nth(1).innerText()).includes("editada"));
    // Mixed imports: reject damaged/empty PDFs without disturbing earlier
    // documents, and keep a valid source through undo/redo.
    const bad={name:"dañado.pdf",mimeType:"application/pdf",buffer:Buffer.from("not a PDF")};
    const empty=await PDFDocument.create();
    const emptyFile={name:"vacío.pdf",mimeType:"application/pdf",buffer:Buffer.from(await empty.save({addDefaultPage:false}))};
    await page.locator("#files").setInputFiles([bad,otherFile,emptyFile]);
    await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===4);
    assert.match(await page.locator("#status").innerText(),/dañado\.pdf/);assert.match(await page.locator("#status").innerText(),/vacío\.pdf/);
    assert.ok(await page.locator("#statusBar").isVisible());assert.equal(await page.locator("#statusBar").getAttribute("data-kind"),"notice");
    await page.locator("#dismissStatus").click();assert.ok(await page.locator("#statusBar").isHidden());
    await page.locator("#undo").click();assert.equal(await page.locator(".page-card").count(),3);assert.match(await page.locator("#counts").innerText(),/2 documento/);
    await page.locator("#redo").click();assert.equal(await page.locator(".page-card").count(),4);
    await page.locator("#undo").click();await page.locator("#all").click();await page.locator("#right").click();
    assert.match(await page.locator("#counts").innerText(),/1 documento/);assert.ok(await page.locator("#redo").isDisabled());
    await page.locator("#undo").click();assert.equal(await page.locator(".page-card").count(),3);
    await openFocused("ocr");
    await page.locator('input[name="ocrLang"][value="spa"]').uncheck();
    assert.ok(await page.locator("#ocrRun").isDisabled());assert.match(await page.locator("#ocrAvailability").innerText(),/uno y tres/);
    await page.locator('input[name="ocrLang"][value="spa"]').check();
    // Reset settings intentionally modified by this focused test before the
    // independent end-to-end suite. Closing documents does not reset tool UI.
    await openFocused("crop");await selectStudioOption(page,"editScope","all");await page.locator("#cropLeft").fill("0");
    await openFocused("compress");await selectStudioOption(page,"convertScope","all");
    await openFocused("organize");page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    // The second page is deliberately too small for the watermark. An
    // apparently successful first page must never commit a broken operation.
    const awkward=await PDFDocument.create();awkward.addPage([240,300]);awkward.addPage([8,8]);
    await openFocused("watermark");await page.locator("#files").setInputFiles({name:"mixed-sizes.pdf",mimeType:"application/pdf",buffer:Buffer.from(await awkward.save())});
    await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===2);
    await selectStudioOption(page,"editScope","all");await page.locator("#watermarkText").fill("BORRADOR DE PRUEBA");
    await page.locator("#applyEdit").click();await page.waitForFunction(()=>!document.querySelector("#applyEdit").disabled);
    assert.match(await page.locator("#status").innerText(),/marca de agua no cabe/);
    assert.ok((await page.locator(".page-source").allTextContents()).every(x=>!x.includes("editada")));
    await page.locator("#exportAll").click();await page.waitForFunction(()=>!document.querySelector("#exportAll").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    assert.equal((await readFocused()).getPageCount(),2);
    await page.locator("#watermarkText").fill("");await openFocused("organize");page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    console.log(name+": regression checks for stale selections, preview invalidation, disabled/irrelevant inputs and atomic edits");
    await page.locator("#layoutToggle").click();
    assert.equal(await page.locator("#workspace").getAttribute("data-layout"),"complete");
    assert.ok(await page.locator("#splitPanel > summary").isVisible());assert.ok(await page.locator("#bookletPanel > summary").isVisible());
    console.log(name+": focused tool routes, export actions, conditional settings, selection, state preservation and 320px layout passed");
    await page.locator("#files").setInputFiles(file);
    await page.waitForFunction(()=>document.querySelectorAll(".thumbnail[data-rendered=true]").length===3&&!document.querySelector("#exportAll").disabled,{},{timeout:60000});
    assert.match(await page.locator("#counts").innerText(),/3 páginas/);
    const labels=()=>page.locator(".page-source").allTextContents();
    assert.deepEqual(await labels(),["sample.pdf · p. 1","sample.pdf · p. 2","sample.pdf · p. 3"]);
    await page.locator("#none").click();await page.locator(".page-card input").nth(1).check();await page.locator("#duplicate").click();
    assert.deepEqual(await labels(),["sample.pdf · p. 1","sample.pdf · p. 2","sample.pdf · p. 2","sample.pdf · p. 3"]);
    await page.locator("#right").click();await page.locator("#up").click();await page.locator("#undo").click();await page.locator("#redo").click();
    await page.locator("#insertAfter").check();await page.locator("#files").setInputFiles(otherFile);
    await page.waitForFunction(()=>document.querySelectorAll(".page-card").length===5&&!document.querySelector("#exportAll").disabled);
    assert.deepEqual(await labels(),["sample.pdf · p. 1","sample.pdf · p. 2","other.pdf · p. 1","sample.pdf · p. 2","sample.pdf · p. 3"]);
    await page.locator("#none").click();await page.locator("#pages").evaluate(e=>e.scrollIntoView({block:"start"}));
    const h=page.locator(".handle").last(),target=page.locator(".page-card").first();
    const from=await h.boundingBox(),to=await target.boundingBox();await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();await page.mouse.move(to.x+to.width*.2,to.y+to.height*.45,{steps:10});await page.mouse.up();
    assert.deepEqual(await labels(),["sample.pdf · p. 3","sample.pdf · p. 1","sample.pdf · p. 2","other.pdf · p. 1","sample.pdf · p. 2"]);
    const loadOutput=async()=>PDFDocument.load(Uint8Array.from(await page.locator("#downloads a[download]").first().evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())))));
    const ready=async count=>page.waitForFunction(n=>!document.querySelector("#exportAll").disabled&&document.querySelectorAll("#downloads a[download]").length===n,count);
    await page.locator("#exportAll").click();await ready(1);
    const out=await loadOutput();assert.deepEqual(out.getPages().map(p=>p.getWidth()),[220,200,210,240,210]);assert.deepEqual(out.getPages().map(p=>p.getRotation().angle),[0,0,90,0,0]);
    const pixels=await page.locator("#downloads a[download]").first().evaluate(async a=>{const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href),doc=await r.openRendered(await(await fetch(a.href)).arrayBuffer());try{const colors=[];for(let i=0;i<3;i++){const c=await r.renderCanvas(doc,i,200);colors.push(Array.from(c.getContext("2d").getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data));r.disposeCanvas(c);}return colors;}finally{await doc.destroy();}});
    assert.ok(pixels[0][2]>240&&pixels[0][0]<15);assert.ok(pixels[1][0]>240&&pixels[1][1]<15);assert.ok(pixels[2][1]>240&&pixels[2][0]<15);
    await page.locator("#all").click();await page.locator("#delete").click();assert.equal(await page.locator(".page-card").count(),0);await page.locator("#undo").click();assert.equal(await page.locator(".page-card").count(),5);
    await page.locator("#none").click();await page.locator(".page-card input").first().check();await page.locator("#exportSelected").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),1);
    await page.locator("#splitPanel summary").click();await page.locator("#splitSize").fill("2");await page.locator("#splitExport").click();await ready(3);
    const lengths=await Promise.all((await page.locator("#downloads a[download]").all()).map(async a=>(await PDFDocument.load(Uint8Array.from(await a.evaluate(async el=>Array.from(new Uint8Array(await(await fetch(el.href)).arrayBuffer())))))).getPageCount()));assert.deepEqual(lengths,[2,2,1]);
    await selectStudioOption(page,"splitMode","intervals");await page.locator("#splitIntervals").fill("1-2;2-4");assert.ok(await page.locator("#splitExport").isDisabled());
    await page.locator("#splitIntervals").fill("1,3; 5,2");assert.match(await page.locator("#splitInfo").innerText(),/1 página no incluida/);
    page.once("dialog",d=>d.dismiss());await page.locator("#splitExport").click();assert.equal(await page.locator("#downloads a[download]").count(),0);
    page.once("dialog",d=>d.accept());await page.locator("#splitExport").click();await ready(2);
    assert.deepEqual((await loadOutput()).getPages().map(p=>p.getWidth()),[220,210]);
    await selectStudioOption(page,"splitMode","parity");await page.locator("#splitExport").click();await ready(2);
    assert.deepEqual(await page.locator("#downloads a[download]").allTextContents(),["Libellus_impares.pdf","Libellus_pares.pdf"]);
    assert.equal((await loadOutput()).getPageCount(),3);
    await page.locator("#selectOdd").click();assert.equal(await page.locator(".page-card input:checked").count(),3);
    await page.locator("#reverseSelected").click();assert.deepEqual(await labels(),["sample.pdf · p. 2","sample.pdf · p. 1","sample.pdf · p. 2","other.pdf · p. 1","sample.pdf · p. 3"]);
    await page.locator("#undo").click();
    await page.locator("#selectEven").click();assert.equal(await page.locator(".page-card input:checked").count(),2);
    await page.locator("#keepSelected").click();assert.deepEqual(await labels(),["sample.pdf · p. 1","other.pdf · p. 1"]);
    await page.locator("#undo").click();assert.equal(await page.locator(".page-card").count(),5);
    await page.locator("#selectSource").selectOption({label:"other.pdf"});assert.equal(await page.locator(".page-card input:checked").count(),1);
    assert.equal(await page.locator(".page-card.selected .page-source").innerText(),"other.pdf · p. 1");assert.equal(await page.locator("#selectSource").inputValue(),"");
    await page.locator("#bookletPanel > summary").click();await page.locator("#bookletExport").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),4);
    page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    await page.locator("#homeButton").click();await page.locator('[data-tool="interleave"]').click();
    await page.locator("#files").setInputFiles(file);await page.waitForFunction(()=>document.querySelectorAll(".page-card").length===3&&!document.querySelector("#files").disabled);
    await page.locator("#files").setInputFiles(otherFile);await page.waitForFunction(()=>document.querySelectorAll(".page-card").length===4&&!document.querySelector("#files").disabled);
    assert.equal(await page.locator("#frontCount").getAttribute("placeholder"),"Automático: 3");assert.ok(await page.locator("#applyInterleave").isDisabled());
    await page.locator("#undo").click();assert.equal(await page.locator(".page-card").count(),3);
    await page.locator("#files").setInputFiles({name:"backs.pdf",mimeType:"application/pdf",buffer:file.buffer});
    await page.waitForFunction(()=>document.querySelectorAll(".page-card").length===6&&!document.querySelector("#files").disabled);
    await page.locator("#frontCount").fill("2");assert.ok(await page.locator("#applyInterleave").isDisabled());
    await page.locator("#frontCount").fill("3");await page.locator("#rotateBacks").check();
    await page.locator("#applyInterleave").click();assert.deepEqual(await labels(),["sample.pdf · p. 1","backs.pdf · p. 3","sample.pdf · p. 2","backs.pdf · p. 2","sample.pdf · p. 3","backs.pdf · p. 1"]);
    await page.locator("#exportAll").click();await ready(1);
    const interleaved=await loadOutput();assert.deepEqual(interleaved.getPages().map(p=>p.getWidth()),[200,220,210,210,220,200]);assert.deepEqual(interleaved.getPages().map(p=>p.getRotation().angle),[0,180,0,180,0,180]);
    await page.locator("#undo").click();assert.deepEqual(await labels(),["sample.pdf · p. 1","sample.pdf · p. 2","sample.pdf · p. 3","backs.pdf · p. 1","backs.pdf · p. 2","backs.pdf · p. 3"]);
    await page.locator("#redo").click();assert.equal((await labels())[1],"backs.pdf · p. 3");
    page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    await page.locator("#homeButton").click();await page.locator('[data-tool="crop"]').click();
    await page.locator("#files").setInputFiles(textFile);await page.waitForFunction(()=>document.querySelectorAll(".page-card").length===2&&!document.querySelector("#files").disabled);
    await page.locator("#cropLeft").fill("5");await page.locator("#cropRight").fill("5");await page.locator("#editPreview").click();
    await page.waitForFunction(()=>document.querySelectorAll("#editVisual canvas").length===2&&!document.querySelector("#applyEdit").disabled);
    assert.ok(await page.locator("#cropRect").isVisible());
    await page.locator("#applyEdit").click();await page.waitForFunction(()=>document.querySelectorAll(".thumbnail[data-rendered=true]").length===2&&!document.querySelector("#exportAll").disabled);
    await page.locator("#exportAll").click();await ready(1);const cropped=await loadOutput();assert.ok(Math.abs(cropped.getPage(0).getWidth()-(240-10*72/25.4))<.01);
    await selectStudioOption(page,"editKind","resize");await selectStudioOption(page,"resizePaper","a5");await page.locator("#applyEdit").click();await page.waitForFunction(()=>!document.querySelector("#applyEdit").disabled);
    await selectStudioOption(page,"editKind","watermark");await page.locator("#watermarkText").fill("BORRADOR");await page.locator("#applyEdit").click();await page.waitForFunction(()=>!document.querySelector("#applyEdit").disabled);
    await page.locator("#numberPanel summary").click();await page.waitForFunction(()=>document.querySelector("#numberAudit").textContent.includes("Sin numeración detectable"),{},{timeout:60000});
    await page.locator("#offerNumbers").click();await page.locator("#footerFont").selectOption("pagella");await page.locator("#numberPreview").click();await page.waitForFunction(()=>document.querySelectorAll("#numberVisual canvas").length===1&&!document.querySelector("#numberPreview").disabled);
    await page.locator("#exportAll").click();await ready(1);const finalPDF=await loadOutput();assert.ok(Math.abs(finalPDF.getPage(0).getWidth()-148*72/25.4)<.01);
    const finalText=await page.locator("#downloads a[download]").first().evaluate(async a=>{const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href),doc=await r.openRendered(await(await fetch(a.href)).arrayBuffer());try{const p=await doc.getPage(1);return (await p.getTextContent()).items.map(x=>x.str||"").join(" ");}finally{await doc.destroy();}});
    assert.match(finalText,/BORRADOR/);assert.match(finalText,/1\s*\|\s*2/);
    await page.locator("#numberPages").uncheck();await page.locator("#bookletPanel > summary").click();await page.locator("#printPreview").click();
    await page.waitForFunction(()=>document.querySelectorAll("#printVisual canvas").length===1&&!document.querySelector("#printView").disabled);
    await selectStudioOption(page,"printView","read");await page.waitForFunction(()=>document.querySelector(".fold-spread")&&!document.querySelector("#printNext").disabled);
    await page.locator("#printNext").click();await page.waitForFunction(()=>document.querySelectorAll(".fold-spread canvas").length===2&&!document.querySelector("#printView").disabled);
    await page.locator("#printZoomIn").click();await page.waitForFunction(()=>document.querySelector("#printZoomReset").textContent==="125 %"&&!document.querySelector("#printView").disabled);
    await page.locator("#printExpand").click();assert.ok(await page.locator("#printPreviewPanel").evaluate(e=>e.classList.contains("expanded")));await page.keyboard.press("Escape");
    await selectStudioOption(page,"printView","scheme");await page.waitForFunction(()=>document.querySelector(".print-scheme")&&!document.querySelector("#printView").disabled);
    await page.locator(".printer-profiles summary").click();await page.locator("#profileName").fill("Aula");await page.locator("#profileSave").click();assert.equal(await page.locator("#printProfile").inputValue(),"Aula");
    await selectStudioOption(page,"paper","a3");await page.locator("#profileApply").click();assert.equal(await page.locator("#paper").inputValue(),"a4");assert.equal(await page.locator('[data-segments="paper"] button[data-value="a4"]').getAttribute("aria-checked"),"true");
    assert.equal(await page.locator("#statusBar").getAttribute("data-kind"),"success");await page.waitForFunction(()=>document.querySelector("#statusBar").hidden,{},{timeout:9000});
    await page.locator("#printProof").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),2);
    await page.locator("#calibrate").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),4);

    // Exercise every conversion via the real browser and local export URLs.
    page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    await page.locator("#homeButton").click();await page.locator('[data-tool="imagepdf"]').click();
    const images=await page.evaluate(async()=>{
      const c=document.createElement("canvas");c.width=640;c.height=480;const ctx=c.getContext("2d"),im=ctx.createImageData(640,480);
      let seed=127;
      for(let i=0;i<im.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;im.data[i]=seed>>>24;im.data[i+1]=(seed>>>16)&255;im.data[i+2]=(seed>>>8)&255;im.data[i+3]=255;}
      ctx.putImageData(im,0,0);
      const blob=await new Promise(r=>c.toBlob(r,"image/jpeg",1)),jpg=Array.from(new Uint8Array(await blob.arrayBuffer()));
      c.width=120;c.height=200;const p=c.getContext("2d");p.clearRect(0,0,120,200);p.fillStyle="rgb(255,0,0)";p.fillRect(0,0,60,200);
      const png=await new Promise(r=>c.toBlob(r,"image/png"));return {jpg,png:Array.from(new Uint8Array(await png.arrayBuffer()))};
    });
    const jpgFile={name:"foto.jpg",mimeType:"image/jpeg",buffer:Buffer.from(images.jpg)},pngFile={name:"dibujo.png",mimeType:"image/png",buffer:Buffer.from(images.png)};
    await selectStudioOption(page,"imagePaper","original");await selectStudioOption(page,"imageDpi","150");await page.locator("#files").setInputFiles([jpgFile,pngFile]);
    await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".thumbnail[data-rendered=true]").length===2,{},{timeout:60000});
    assert.deepEqual(await labels(),["foto.jpg · p. 1","dibujo.png · p. 1"]);
    await page.locator("#exportAll").click();await ready(1);const imgPDF=await loadOutput();
    assert.equal(imgPDF.getPageCount(),2);assert.ok(Math.abs(imgPDF.getPage(0).getWidth()-640*72/150)<.01);assert.ok(Math.abs(imgPDF.getPage(1).getHeight()-200*72/150)<.01);
    const outputBytes=async()=>Uint8Array.from(await page.locator("#downloads a[download]").first().evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer()))));
    const readStoredZip=bytes=>{
      const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),items=[];let off=0;
      while(off+30<=bytes.length&&v.getUint32(off,true)===0x04034b50){const size=v.getUint32(off+18,true),len=v.getUint16(off+26,true),extra=v.getUint16(off+28,true),start=off+30+len+extra;
        items.push({name:new TextDecoder().decode(bytes.slice(off+30,off+30+len)),data:bytes.slice(start,start+size)});off=start+size;}
      assert.equal(v.getUint32(off,true),0x02014b50);assert.equal(v.getUint32(bytes.length-22,true),0x06054b50);return items;
    };
    await page.locator("#homeButton").click();await page.locator('[data-tool="pdfimages"]').click();
    await selectStudioOption(page,"convertDpi","150");await selectStudioOption(page,"convertFormat","png");await page.locator("#convertRun").click();await ready(1);
    assert.equal(await page.locator("#downloads a[download]").first().innerText(),"Libellus_paginas.zip");
    const pngs=readStoredZip(await outputBytes());assert.deepEqual(pngs.map(x=>x.name),["pagina_0001.png","pagina_0002.png"]);
    const dims=pngs.map(x=>{const v=new DataView(x.data.buffer,x.data.byteOffset,x.data.byteLength);assert.equal(v.getUint32(0),0x89504e47);return [v.getUint32(16),v.getUint32(20)];});
    assert.deepEqual(dims,[[640,480],[120,200]]);
    const pngPixel=await page.evaluate(async data=>{const blob=new Blob([new Uint8Array(data)],{type:"image/png"}),url=URL.createObjectURL(blob);try{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url;});const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext("2d");ctx.drawImage(img,0,0);return [Array.from(ctx.getImageData(20,50,1,1).data),Array.from(ctx.getImageData(100,50,1,1).data)];}finally{URL.revokeObjectURL(url);}},Array.from(pngs[1].data));
    assert.deepEqual(pngPixel,[[255,0,0,255],[255,255,255,255]]);
    await selectStudioOption(page,"convertFormat","jpeg");await page.locator("#convertRun").click();await ready(1);const jpgs=readStoredZip(await outputBytes());assert.equal(jpgs.length,2);assert.deepEqual([...jpgs[0].data.slice(0,3)],[255,216,255]);
    await selectStudioOption(page,"convertKind","embedded");await page.locator("#convertRun").click();await ready(1);const extracted=readStoredZip(await outputBytes());assert.equal(extracted.length,2);assert.ok(extracted.every(x=>/imagen_\d+\.png$/.test(x.name)));
    await selectStudioOption(page,"convertKind","gray");page.once("dialog",d=>d.dismiss());await page.locator("#convertRun").click();assert.equal(await page.locator("#downloads a[download]").count(),0);
    page.once("dialog",d=>d.accept());await page.locator("#convertRun").click();await ready(1);const grayPDF=await loadOutput();assert.equal(grayPDF.getPageCount(),2);
    assert.ok(Math.abs(grayPDF.getPage(0).getWidth()-640*72/150)<.01);
    const grayPixel=await page.locator("#downloads a[download]").first().evaluate(async a=>{const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href),doc=await r.openRendered(await(await fetch(a.href)).arrayBuffer());try{const canvas=await r.renderCanvas(doc,1,200),p=Array.from(canvas.getContext("2d").getImageData(20,50,1,1).data);r.disposeCanvas(canvas);return p;}finally{await doc.destroy();}});
    assert.ok(Math.max(...grayPixel.slice(0,3))-Math.min(...grayPixel.slice(0,3))<=2,JSON.stringify(grayPixel));assert.ok(grayPixel[0]>35&&grayPixel[0]<80);
    // Compose an actual text+JPEG PDF, not a fully rasterized input.
    const mixed=await PDFDocument.create();const image=await mixed.embedJpg(jpgFile.buffer);const mixedPage=mixed.addPage([320,400]);mixedPage.drawImage(image,{x:10,y:100,width:300,height:225});mixedPage.drawText("Texto seleccionable de prueba",{x:30,y:50,size:12});
    const mixedFile={name:"mixto.pdf",mimeType:"application/pdf",buffer:Buffer.from(await mixed.save())};
    page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    await page.locator("#files").setInputFiles(mixedFile);await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===1);
    await selectStudioOption(page,"convertKind","compress");await selectStudioOption(page,"compressionMode","vector");await selectStudioOption(page,"compressionLevel","small");
    // A previous independent export is not a byte-exact baseline: its
    // generated Info timestamps (and hence compressed xref offsets) differ.
    // Test against the actual bytes fed to this invocation of the optimizer.
    const compressionSizes=async()=>page.locator("#conversionResult").evaluate(el=>({input:Number(el.dataset.inputBytes),output:Number(el.dataset.outputBytes)}));
    await page.locator("#convertRun").click();await ready(1);const compressed=await outputBytes(),sizes=await compressionSizes(),before=sizes.input;
    assert.ok(Number.isSafeInteger(before)&&before>0);assert.equal(compressed.length,sizes.output);assert.ok(compressed.length<=before);
    const getOutputText=async()=>page.locator("#downloads a[download]").first().evaluate(async a=>{const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href),doc=await r.openRendered(await(await fetch(a.href)).arrayBuffer());try{return (await(await doc.getPage(1)).getTextContent()).items.map(x=>x.str||"").join(" ");}finally{await doc.destroy();}});
    assert.match(await getOutputText(),/Texto seleccionable de prueba/);
    const report=await page.locator("#conversionResult").innerText();assert.match(report,/JPEG recomprimidos/);
    console.log(name+": compresión conservadora "+before+" -> "+compressed.length+" bytes · "+report);
    await selectStudioOption(page,"compressionMode","raster");page.once("dialog",d=>d.accept());await page.locator("#convertRun").click();await ready(1);
    const rasterBytes=await outputBytes(),rasterSizes=await compressionSizes();assert.ok(Number.isSafeInteger(rasterSizes.input)&&rasterSizes.input>0);assert.equal(rasterBytes.length,rasterSizes.output);assert.ok(rasterBytes.length<=rasterSizes.input);
    const rasterName=await page.locator("#downloads a[download]").first().innerText();
    if(rasterName==="Libellus_comprimido.pdf")assert.equal((await getOutputText()).trim(),"");
    else{assert.equal(rasterName,"Libellus_sin_rasterizar.pdf");assert.match(await getOutputText(),/Texto seleccionable de prueba/);}
    await selectStudioOption(page,"convertKind","text");await page.locator("#convertRun").click();await ready(1);assert.match(new TextDecoder().decode(await outputBytes()),/Texto seleccionable de prueba/);
    assert.match(await page.locator("#conversionResult").innerText(),/1 de 1 páginas/);

    // Draw real annotations over the rendered PDF; inspect the exported text
    // and pixels rather than relying solely on the workspace counters.
    page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    await page.locator("#homeButton").click();await page.locator('[data-tool="annotate"]').click();
    await page.locator("#files").setInputFiles(textFile);
    const annotationReady=async()=>page.waitForFunction(()=>document.querySelector("#annotationPreview canvas")&&!document.querySelector("#annotationViewport").hidden&&!document.querySelector("#annotationOpen").disabled,{},{timeout:60000});
    await annotationReady();
    const dragMark=async(a,b)=>{
      const overlay=page.locator("#annotationOverlay");
      await overlay.scrollIntoViewIfNeeded();
      // The preview may be taller than the viewport. Restrict gestures to the
      // visible part after entering full-screen or zooming.
      const box=await overlay.boundingBox();assert.ok(box&&box.width>0&&box.height>0);
      await page.mouse.move(box.x+box.width*a[0],box.y+box.height*a[1]);await page.mouse.down();
      await page.mouse.move(box.x+box.width*b[0],box.y+box.height*b[1],{steps:6});await page.mouse.up();
    };
    const markCount=async n=>page.waitForFunction(n=>document.querySelectorAll("#annotationList .annotation-list-row").length===n&&!!document.querySelector("#annotationPreview canvas")&&!document.querySelector("#annotationOpen").disabled,n,{timeout:60000});
    await page.locator("#annotationExpand").click();assert.ok(await page.locator("#annotationPanel").evaluate(e=>e.classList.contains("annotation-expanded")));
    // Keep the whole paper visible during the browser's synthetic gestures.
    await page.setViewportSize({width:820,height:1800});
    await page.locator('[data-mark="rect"]').click();assert.equal(await page.locator("#annotationOptionHeading").textContent(),"Rectángulo");await page.locator("#markFill").check();
    await page.locator("#markColor").fill("#ff0000");
    await dragMark([.1,.1],[.3,.2]);await markCount(1);
    await page.locator('[data-mark="highlight"]').click();await dragMark([.1,.28],[.4,.36]);await markCount(2);
    await page.locator('[data-mark="text"]').click();await page.locator("#markText").fill("NOTA VISIBLE");
    await dragMark([.1,.4],[.9,.55]);await markCount(3);
    await page.locator('[data-mark="image"]').click();await page.locator("#markImage").setInputFiles(pngFile);
    await page.waitForFunction(()=>document.querySelector("#markImageName").textContent.includes("dibujo.png")&&!document.querySelector("#markImage").disabled);
    await dragMark([.6,.1],[.9,.35]);await markCount(4);
    await page.locator("#markImage").setInputFiles({name:"incorrecta.png",mimeType:"image/png",buffer:Buffer.from("not an image")});
    await page.waitForFunction(()=>!document.querySelector("#markImage").disabled&&document.querySelector("#markImageName").textContent==="Sin imagen seleccionada.");
    await dragMark([.1,.7],[.3,.8]);assert.match(await page.locator("#annotationMessage").innerText(),/Selecciona una imagen/);
    assert.equal(await page.locator("#annotationList .annotation-list-row").count(),4);
    // The old image must remain available to undo/redo and in exported PDF.
    await page.locator("#annotationUndo").click();await markCount(3);await page.locator("#annotationRedo").click();await markCount(4);
    await page.locator('[data-mark="ink"]').click();await dragMark([.12,.62],[.44,.70]);await markCount(5);
    await page.locator("#annotationUndo").click();await markCount(4);await page.locator("#annotationRedo").click();await markCount(5);
    await page.keyboard.press("Escape");assert.ok(!(await page.locator("#annotationPanel").evaluate(e=>e.classList.contains("annotation-expanded"))));
    await page.locator("#annotationListPanel > summary").click();await page.locator('#annotationList button[aria-label^="Quitar trazo"]').click();await markCount(4);
    await page.locator("#annotationUndo").click();await markCount(5);
    await page.locator("#annotationNext").click();await annotationReady();assert.equal(await page.locator("#annotationList .annotation-list-row").count(),0);
    await page.locator("#annotationPrev").click();await markCount(5);
    await page.locator("#exportAll").click();await ready(1);const markPDF=await loadOutput();assert.equal(markPDF.getPageCount(),2);
    const markText=await getOutputText();assert.match(markText,/Texto del cuaderno para revisar/);assert.match(markText,/NOTA VISIBLE/);
    const markPixels=await page.locator("#downloads a[download]").first().evaluate(async a=>{const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href),doc=await r.openRendered(await(await fetch(a.href)).arrayBuffer());try{const c=await r.renderCanvas(doc,0,600),ctx=c.getContext("2d");const pixel=(x,y)=>Array.from(ctx.getImageData(Math.round(c.width*x),Math.round(c.height*y),1,1).data);return [pixel(.2,.15),pixel(.25,.32),pixel(.68,.22),pixel(.82,.22)];}finally{await doc.destroy();}});
    assert.ok(markPixels[0][0]>245&&markPixels[0][1]<10&&markPixels[0][2]<10,JSON.stringify(markPixels));
    assert.ok(markPixels[1][0]>245&&markPixels[1][2]<220,JSON.stringify(markPixels));
    assert.ok(markPixels[2][0]>240&&markPixels[2][1]<20,JSON.stringify(markPixels));
    assert.ok(markPixels[3].slice(0,3).every(v=>v>240),JSON.stringify(markPixels));
    await page.setViewportSize({width:820,height:1180});
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:90000});
    const info=await page.evaluate(async()=>({manifest:await(await fetch("./manifest.webmanifest")).json(),scopes:(await navigator.serviceWorker.getRegistrations()).map(r=>r.scope),keys:await caches.keys(),bg:getComputedStyle(document.body).backgroundColor}));assert.equal(info.manifest.id,"./libellus-studio");assert.ok(info.scopes.includes(url)&&info.scopes.includes(origin+"/Libellus/"));assert.ok(info.keys.some(k=>k.startsWith("archaiosmagister-libellus-studio-")));assert.ok(info.keys.some(k=>k.startsWith("archaiosmagister-libellus-"+origin+"/Libellus/")));assert.equal(info.bg,"rgb(0, 0, 0)");
    await page.locator("#accent").selectOption("blue");page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    await page.waitForFunction(()=>document.querySelector("#offlineStatus").textContent.includes("todos los recursos guardados"),{},{timeout:20000});
    await context.setOffline(true);await page.reload({waitUntil:"load"});assert.equal(await page.locator("#studioVersion").textContent(),"Procesamiento local · Studio "+studioBuild.version);assert.equal(await page.locator("#accent").inputValue(),"blue");await page.locator('[data-tool="organize"]').click();assert.equal(await page.locator("#workspace").getAttribute("data-layout"),"focused");await page.locator("#layoutToggle").click();await page.locator("#files").setInputFiles(file);await page.waitForFunction(()=>document.querySelectorAll(".thumbnail[data-rendered=true]").length===3&&!document.querySelector("#exportAll").disabled,{},{timeout:60000});
    await page.locator("#exportAll").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),3);
    await page.locator("#bookletPanel > summary").click();await page.locator(".printer-profiles summary").click();assert.ok(await page.locator("#printProfile option").filter({hasText:"Aula"}).count());
    await page.locator("#conversionPanel > summary").click();await selectStudioOption(page,"convertKind","text");await page.locator("#convertRun").click();await ready(1);assert.match(await page.locator("#conversionResult").innerText(),/0 de 3 páginas/);
    await page.locator("#homeButton").click();await page.locator('[data-tool="annotate"]').click();await annotationReady();
    await page.locator('[data-mark="line"]').click();await page.setViewportSize({width:820,height:1800});await dragMark([.1,.2],[.4,.2]);await markCount(1);
    await page.locator("#exportAll").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),3);

    // Exercise document-level output and a real OCR scan without a network.
    await page.locator("#homeButton").click();await page.locator('[data-tool="bookmarks"]').click();
    await page.locator("#bookmarkPage").fill("2");await page.locator("#bookmarkPage").press("Tab");
    await page.locator("#bookmarkTitle").fill("Unidad II · ἄνθρωπος");await page.locator("#bookmarkSave").click();
    assert.match(await page.locator("#bookmarkInfo").innerText(),/1 marcadores/);
    await page.locator("#reverse").click();assert.match(await page.locator("#bookmarkList").innerText(),/2 · Unidad II/);
    await page.locator("#homeButton").click();await page.locator('[data-tool="metadata"]').click();
    await page.locator("#metaSource").selectOption({label:"sample.pdf"});await page.waitForFunction(()=>!document.querySelector("#metaCopy").disabled);
    await selectStudioOption(page,"metaMode","edit");await page.locator("#metaTitle").fill("Cuaderno de griego");await page.locator("#metaAuthor").fill("Profesor");
    await page.locator("#exportAll").click();await ready(1);
    let metaPDF=await PDFDocument.load(await outputBytes(),{updateMetadata:false});assert.equal(metaPDF.getTitle(),"Cuaderno de griego");assert.equal(metaPDF.getAuthor(),"Profesor");
    const outline=await page.locator("#downloads a[download]").first().evaluate(async a=>{
      const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href),doc=await r.openRendered(await(await fetch(a.href)).arrayBuffer());
      try{const items=await doc.getOutline();return await Promise.all(items.map(async item=>({title:item.title,index:await doc.getPageIndex(item.dest[0])})));}finally{await doc.destroy();}
    });
    assert.deepEqual(outline,[{title:"Unidad II · ἄνθρωπος",index:1}]);
    await selectStudioOption(page,"metaMode","strip");await page.locator("#exportAll").click();await ready(1);
    metaPDF=await PDFDocument.load(await outputBytes(),{updateMetadata:false});assert.equal(metaPDF.context.trailerInfo.Info,undefined);
    page.once("dialog",d=>d.accept());await page.locator("#reset").click();await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===0);
    const scanData=await page.evaluate(async()=>{
      const c=document.createElement("canvas");c.width=1600;c.height=550;
      const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle="#111";ctx.font="80px serif";
      ctx.fillText("ROMA EST URBS",100,170);ctx.fillText("PUELLA ROSAS PORTAT",100,310);
      const blob=await new Promise(r=>c.toBlob(r,"image/png"));return Array.from(new Uint8Array(await blob.arrayBuffer()));
    });
    const scanned=await PDFDocument.create(),pic=await scanned.embedPng(Uint8Array.from(scanData));
    const sp=scanned.addPage([600,260]);sp.drawImage(pic,{x:10,y:15,width:580,height:199.375});
    const native=scanned.addPage([300,200]);native.drawText("Texto nativo existente",{x:30,y:100,size:14});
    const scanFile={name:"escaneo.pdf",mimeType:"application/pdf",buffer:Buffer.from(await scanned.save())};
    await page.locator("#homeButton").click();await page.locator('[data-tool="ocr"]').click();await page.locator("#files").setInputFiles(scanFile);
    await page.waitForFunction(()=>!document.querySelector("#files").disabled&&document.querySelectorAll(".page-card").length===2);
    await page.locator("#exportAll").click();await ready(1);
    const baseline=await outputBytes();
    await page.locator('input[name="ocrLang"][value="spa"]').uncheck();await page.locator('input[name="ocrLang"][value="lat"]').check();await selectStudioOption(page,"ocrPsm","6");
    // Cancel once the local recognition engine starts loading, not just
    // before entering the operation. Then run the same scan successfully.
    const cancelled=await page.evaluate(()=>new Promise((resolve,reject)=>{
      const result=document.querySelector("#ocrResult"),button=document.querySelector("#ocrCancel");
      const observer=new MutationObserver(()=>{
        if(/Cargando modelos locales|Reconociendo texto|Preparando OCR/.test(result.textContent)&&!button.disabled){observer.disconnect();clearTimeout(timer);button.click();resolve(true);}
      });
      const timer=setTimeout(()=>{observer.disconnect();reject(Error("OCR did not reach a cancellable phase"));},60000);
      observer.observe(result,{childList:true,subtree:true,characterData:true});
      document.querySelector("#ocrRun").click();
    }));
    assert.equal(cancelled,true);await page.waitForFunction(()=>!document.querySelector("#ocrRun").disabled,{},{timeout:60000});
    assert.match(await page.locator("#ocrResult").innerText(),/OCR cancelado/);
    assert.equal(await page.locator("#downloads a[download]").count(),0);
    assert.equal(await page.locator(".page-card").count(),2);
    await page.locator("#ocrRun").click();
    await page.waitForFunction(()=>!document.querySelector("#ocrRun").disabled,{},{timeout:240000});
    const ocrReport=await page.locator("#ocrResult").innerText();assert.match(ocrReport,/1 páginas reconocidas · 1 con texto existente/);
    assert.equal(await page.locator("#downloads a[download]").count(),2);
    const txt=await page.locator('#downloads a[download="Libellus_OCR.txt"]').evaluate(async a=>(await fetch(a.href)).text());
    assert.match(txt,/ROMA\s+EST\s+URBS/i);assert.match(txt,/PUELLA\s+ROSAS\s+PORTAT/i);assert.match(txt,/Texto nativo existente/);
    const ocrCheck=await page.locator('#downloads a[download="Libellus_OCR.pdf"]').evaluate(async(a,original)=>{
      const build=await(await fetch("./build-info.json")).json(),r=await import(new URL("./assets/"+build.build+"/renderer.mjs",location.href).href);
      const before=await r.openRendered(Uint8Array.from(original)),after=await r.openRendered(await(await fetch(a.href)).arrayBuffer());
      try{
        const p=await after.getPage(1),text=(await p.getTextContent()).items.map(x=>x.str||"").join(" ");
        const p2=await after.getPage(2),native=(await p2.getTextContent()).items.map(x=>x.str||"").join(" ");
        const x=await r.renderCanvas(before,0,800),y=await r.renderCanvas(after,0,800);
        const first=x.getContext("2d").getImageData(0,0,x.width,x.height).data,second=y.getContext("2d").getImageData(0,0,y.width,y.height).data;
        let different=0;for(let i=0;i<first.length;i+=4)if(Math.max(Math.abs(first[i]-second[i]),Math.abs(first[i+1]-second[i+1]),Math.abs(first[i+2]-second[i+2]))>5)different++;
        r.disposeCanvas(x);r.disposeCanvas(y);
        return {text,native,different,pixels:first.length/4,count:after.numPages};
      }finally{await before.destroy();await after.destroy();}
    },Array.from(baseline));
    assert.equal(ocrCheck.count,2);assert.match(ocrCheck.text,/ROMA\s+EST\s+URBS/i);assert.match(ocrCheck.text,/PUELLA\s+ROSAS\s+PORTAT/i);
    assert.equal(ocrCheck.native,"Texto nativo existente");assert.ok(ocrCheck.different/ocrCheck.pixels<.0001,JSON.stringify(ocrCheck));
    console.log(name+": OCR latín offline, texto buscable, página original conservada, omisión de texto nativo y marcadores/metadatos comprobados");

    const buildInfo=await page.evaluate(async()=>await(await fetch("./build-info.json")).json());
    if(buildInfo.qpdf){
      assert.equal(buildInfo.qpdf,"12.4.3");
      await page.locator("#homeButton").click();await page.locator('[data-tool="protect"]').click();
      await page.locator("#protectPassword").fill("Test-password-42");await page.locator("#protectConfirm").fill("does-not-match");
      await page.locator("#protectRun").click();assert.match(await page.locator("#protectResult").innerText(),/no coinciden/);
      await page.locator("#protectConfirm").fill("Test-password-42");
      // Cancel synchronously after entering the operation (before the
      // composed PDF can finish). No plaintext or stale ciphertext may leak.
      await page.evaluate(()=>{document.querySelector("#protectRun").click();document.querySelector("#protectCancel").click();});
      await page.waitForFunction(()=>!document.querySelector("#protectPassword").disabled,{},{timeout:60000});
      assert.match(await page.locator("#protectResult").innerText(),/Cifrado cancelado/);
      assert.equal(await page.locator("#downloads a[download]").count(),0);
      assert.equal(await page.locator("#protectPassword").inputValue(),"");assert.equal(await page.locator(".page-card").count(),2);
      await page.locator("#protectPassword").fill("Test-password-42");await page.locator("#protectConfirm").fill("Test-password-42");await page.locator("#protectRun").click();
      await page.waitForFunction(()=>!document.querySelector("#protectPassword").disabled,{},{timeout:130000});
      assert.match(await page.locator("#protectResult").innerText(),/AES-256 verificado/);
      assert.equal(await page.locator("#downloads a[download]").count(),1);
      assert.equal(await page.locator("#downloads a[download]").innerText(),"Libellus_protegido.pdf");
      assert.equal(await page.locator("#protectPassword").inputValue(),"");assert.equal(await page.locator("#protectConfirm").inputValue(),"");
      const secured=await outputBytes();await assert.rejects(()=>PDFDocument.load(secured),/encrypted/i);
      await page.locator("#files").setInputFiles({name:"protegido.pdf",mimeType:"application/pdf",buffer:Buffer.from(secured)});
      await page.waitForFunction(()=>!document.querySelector("#files").disabled);
      assert.match(await page.locator("#status").innerText(),/PDF cifrado: abre una copia autorizada/);assert.doesNotMatch(await page.locator("#status").innerText(),/estructura dañada/);assert.equal(await page.locator(".page-card").count(),2);assert.match(await page.locator("#counts").innerText(),/1 documento/);
      assert.equal(await page.locator("#downloads a[download]").count(),1);
      await mkdir(".qa-studio",{recursive:true});const path=".qa-studio/secured-"+name+".pdf",plain=".qa-studio/unlocked-"+name+".pdf";
      await writeFile(path,secured);
      const cmd=(...args)=>execFileSync("qpdf",args,{encoding:"utf8"});
      const enc=cmd("--password=Test-password-42","--show-encryption",path);
      assert.match(enc,/R = 6/);assert.match(enc,/AESv3/);
      assert.throws(()=>cmd("--password=incorrect-password","--check",path));
      assert.throws(()=>cmd("--check",path));
      cmd("--password=Test-password-42","--decrypt",path,plain);
      const unlocked=await PDFDocument.load(await readFile(plain),{updateMetadata:false});assert.equal(unlocked.getPageCount(),2);
      assert.match(execFileSync("pdftotext",[plain,"-"],{encoding:"utf8"}),/Texto nativo existente/);
      assert.ok(await page.evaluate(()=>!Object.values(localStorage).some(v=>v.includes("Test-password-42"))));
      console.log(name+": AES-256 R6 offline, password required, independent native qpdf decryption and text preservation passed");
    }else{
      assert.ok(await page.locator('[data-tool="protect"]').isHidden());assert.ok(await page.locator("#securityPanel").isHidden());
      console.log(name+": no password tool without verified QPDF build");
    }
    await page.waitForFunction(()=>document.querySelector("#offlineStatus").textContent.includes("todos los recursos guardados"),{},{timeout:20000});
    // Real two-tab service-worker upgrade. The fixture server switches to
    // a different immutable asset prefix and removes the old one from the
    // network. The existing tab must still use its cached, matching assets.
    await context.setOffline(false);
    const oldPage=await context.newPage(),oldErrors=[];oldPage.on("pageerror",e=>oldErrors.push(e.message));
    await oldPage.goto(url);
    await oldPage.locator('[data-tool="organize"]').click();await oldPage.locator("#files").setInputFiles(file);
    await oldPage.waitForFunction(()=>!document.querySelector("#exportAll").disabled&&document.querySelectorAll(".page-card").length===3);
    await page.waitForFunction(()=>!document.querySelector("#update").disabled);
    const pageCountBefore=await page.locator(".page-card").count();assert.equal(pageCountBefore,2);
    const cacheBefore=await page.evaluate(()=>caches.keys());
    studioRevision=2;
    const dismissed=page.waitForEvent("dialog").then(async d=>{assert.match(d.message(),/Actualizar cerrará/);await d.dismiss();});
    await page.locator("#update").click();await dismissed;
    await page.waitForFunction(async()=>!document.querySelector("#update").disabled&&!!(await navigator.serviceWorker.getRegistration("./"))?.waiting,{},{timeout:130000});
    assert.equal(await page.locator(".page-card").count(),pageCountBefore);
    const accepted=page.waitForEvent("dialog").then(async d=>{assert.match(d.message(),/Actualizar cerrará/);await d.accept();});
    await page.locator("#update").click();await accepted;
    await page.locator("#qaUpgradeMarker").waitFor({timeout:90000});
    assert.equal(await page.locator("#studioVersion").textContent(),"Procesamiento local · Studio "+studioBuild.version);
    assert.equal(await page.locator(".page-card").count(),0);
    await page.waitForFunction(()=>document.querySelector("#offlineStatus").textContent.includes("todos los recursos guardados"),{},{timeout:20000});
    await oldPage.waitForFunction(()=>document.querySelector("#update").textContent==="Recargar",{},{timeout:60000});
    assert.equal(await oldPage.locator(".page-card").count(),3);
    await oldPage.locator("#exportAll").click();await oldPage.waitForFunction(()=>!document.querySelector("#exportAll").disabled&&document.querySelectorAll("#downloads a[download]").length===1);
    const preserved=await PDFDocument.load(Uint8Array.from(await oldPage.locator("#downloads a[download]").first().evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())))));
    assert.equal(preserved.getPageCount(),3);assert.deepEqual(oldErrors,[]);
    // The sibling PWA's cache must survive both installation and activation.
    const cacheAfter=await page.evaluate(()=>caches.keys());
    const stableCaches=cacheBefore.filter(k=>k.includes("archaiosmagister-libellus-")&&!k.includes("archaiosmagister-libellus-studio-"));
    assert.ok(stableCaches.length>0&&stableCaches.every(k=>cacheAfter.includes(k)));
    assert.ok(cacheAfter.some(k=>k.includes("archaiosmagister-libellus-studio-")&&k.endsWith(studioBuild.build)));
    assert.ok(cacheAfter.some(k=>k.includes("archaiosmagister-libellus-studio-")&&k.endsWith(upgradeId)));
    // Close the other tab without forcing a beforeunload reload.
    await oldPage.close({runBeforeUnload:false});
    await context.setOffline(true);
    await page.reload({waitUntil:"load"});await page.locator("#qaUpgradeMarker").waitFor();
    await page.locator('[data-tool="organize"]').click();await page.locator("#files").setInputFiles(file);
    await page.waitForFunction(()=>!document.querySelector("#exportAll").disabled&&document.querySelectorAll(".page-card").length===3);
    await page.locator("#exportAll").click();await ready(1);assert.equal((await loadOutput()).getPageCount(),3);
    console.log(name+": real Studio update, dismissal preserves pages, confirmed reload, old tab cache, sibling isolation and new offline export passed");
    await stable.reload({waitUntil:"load"});assert.equal(await stable.title(),"Libellus");assert.deepEqual(errors,[]);assert.ok(requests.every(r=>r.startsWith(origin)||r.startsWith("blob:")||r.startsWith("data:")));
    console.log(name+": organizer, independent copies, rendered PDF, extraction, split, booklet, OLED, isolation and offline passed");
  }finally{await browser.close();}
}
try{await run(chromium,"Chromium");await run(webkit,"WebKit");}finally{await new Promise(r=>server.close(r));}
