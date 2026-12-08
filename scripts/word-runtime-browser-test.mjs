// No private documents or proprietary fonts in CI. A genuine minimal OPC
// document contains fields, a wide table, Latin ligatures and polytonic Greek.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {execFileSync} from "node:child_process";
import {chromium,webkit} from "playwright";
import {PDFDocument} from "pdf-lib";
import {zipSync,unzipSync} from "fflate";
const clientWord=process.env.LIBELLUS_WORD_CLIENT==="1",wordStable=clientWord&&process.env.LIBELLUS_WORD_STABLE==="1",wordBeta=clientWord&&!wordStable,root=resolve(wordBeta?"dist-word-beta":"dist-studio"),prefix=wordBeta?"/LibellusStudio/word-beta/":"/LibellusStudio/",betaPrefix="/LibellusStudio/word-beta/",qa=resolve(".qa-word");await mkdir(qa,{recursive:true});
const types={".html":"text/html",".mjs":"text/javascript",".js":"text/javascript",".json":"application/json",".css":"text/css",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".wasm":"application/wasm",".data":"application/octet-stream",".otf":"font/otf"};
// Two bounded worker lifetimes: each may spend 20s loading, 180s initializing
// and 180s exporting. A comparison can additionally export two other variants.
// This is only the outer Playwright wait; native timeouts and all assertions stay.
const singleDeadline=900000,comparisonDeadline=1200000;
const reqs=[];
const server=createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,"http://localhost");if(!u.pathname.startsWith(prefix)){res.writeHead(404).end();return;}
    const useBeta=wordStable&&u.pathname.startsWith(betaPrefix),folder=useBeta?resolve("dist-word-beta"):root,base=useBeta?betaPrefix:prefix;
    const p=resolve(folder,decodeURIComponent(u.pathname.slice(base.length))||"index.html");if(!p.startsWith(folder+sep)){res.writeHead(403).end();return;}
    reqs.push(u.pathname);
    // Stream heavy responses; never buffer 140 MiB in the HTTP test server.
    const {createReadStream}=await import("node:fs"),{stat}=await import("node:fs/promises"),s=await stat(p);
    res.writeHead(200,{"Content-Type":types[extname(p)]||"application/octet-stream","Content-Length":s.size,"Cache-Control":"no-store"});createReadStream(p).on("error",()=>res.destroy()).pipe(res);
  }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const url="http://127.0.0.1:"+server.address().port+prefix;
const w="http://schemas.openxmlformats.org/wordprocessingml/2006/main",r="http://schemas.openxmlformats.org/officeDocument/2006/relationships",p="http://schemas.openxmlformats.org/package/2006/relationships",ct="http://schemas.openxmlformats.org/package/2006/content-types",enc=s=>new TextEncoder().encode(s);
function docx(a5){
  const para=(text,italic=false)=>'<w:p><w:r><w:rPr><w:rFonts w:ascii="TeX Gyre Pagella" w:hAnsi="TeX Gyre Pagella"/><w:sz w:val="24"/>'+(italic?'<w:i/>':'')+'</w:rPr><w:t>'+text+'</w:t></w:r></w:p>';
  const footer='<w:ftr xmlns:w="'+w+'"><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple><w:r><w:t xml:space="preserve"> | </w:t></w:r><w:fldSimple w:instr="NUMPAGES"><w:r><w:t>2</w:t></w:r></w:fldSimple></w:p></w:ftr>';
  const table='<w:tbl><w:tblPr><w:tblW w:w="4000" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="2000"/><w:gridCol w:w="2000"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr>'+para("amaveramus",true)+'</w:tc><w:tc><w:tcPr><w:tcW w:w="2000" w:type="dxa"/></w:tcPr>'+para("ἄνθρωπος")+'</w:tc></w:tr></w:tbl>';
  return Buffer.from(zipSync({
    "[Content_Types].xml":enc('<Types xmlns="'+ct+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'),
    "_rels/.rels":enc('<Relationships xmlns="'+p+'"><Relationship Id="rId1" Type="'+r+'/officeDocument" Target="word/document.xml"/></Relationships>'),
    "word/_rels/document.xml.rels":enc('<Relationships xmlns="'+p+'"><Relationship Id="rId1" Type="'+r+'/footer" Target="footer1.xml"/></Relationships>'),
    "word/footer1.xml":enc(footer),
    "word/document.xml":enc('<w:document xmlns:w="'+w+'" xmlns:r="'+r+'"><w:body>'+para("Cæsar prœlium",true)+para("ἡ σοφία· λόγῳ, ῥυθμός, ᾧ.")+table+'<w:p><w:r><w:br w:type="page"/></w:r></w:p>'+para("Second page · puellæ · ἀγαθός")+'<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:pgSz w:w="'+(a5?8391:11906)+'" w:h="'+(a5?11906:16838)+'"/><w:pgMar w:top="1134" w:bottom="1134" w:left="1134" w:right="1134" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>')
  }));
}
const mime="application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const fontDir="/usr/share/texmf/fonts/opentype/public/tex-gyre";
const fonts=await Promise.all(["regular","italic","bold","bolditalic"].map(async style=>{const name="texgyrepagella-"+style+".otf";return {name,mimeType:"font/otf",buffer:await readFile(fontDir+"/"+name)};}));
async function run(type,name){
  reqs.length=0;
  const browser=await type.launch({headless:true}),context=await browser.newContext({acceptDownloads:true}),page=await context.newPage(),errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.log(name,"page error",e.message.slice(-1800));});
  const lifecycle=[],runtimeAborts=[];
  context.on("console",m=>{const message=m.text();console.log(name,m.type(),message.slice(0,2000));if(message.startsWith("Libellus Word: "))lifecycle.push(message);if(/Aborted\(|Unreachable code should not be executed|user callback triggered after runtime exited|^handleDestroy$/.test(message))runtimeAborts.push(message);});
  context.on("requestfailed",r=>console.log(name,"request failed",r.url(),r.failure()?.errorText));
  context.on("response",r=>{if(r.status()>=400||/vendor\/word\/wasm\//.test(r.url()))console.log(name,"response",r.status(),r.url());});
  page.on("worker",w=>console.log(name,"worker",w.url()));
  try{
    await page.goto(url);await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:120000});
    if(wordStable){assert.equal(await page.title(),"Libellus Studio");const b=await page.evaluate(async()=>await(await fetch("./build-info.json")).json());assert.equal(b.version,"1.1.0");assert.equal(b.qpdf,"12.4.3");}
    assert.ok(!reqs.some(u=>/vendor\/word\/wasm\//.test(u)),"Word binaries fetched during normal PWA startup");
    await page.locator('[data-tool="word"]').click();
    await page.waitForFunction(()=>document.querySelector("#wordFile").onchange);
    if(!await page.evaluate(()=>crossOriginIsolated)){
      await Promise.all([page.waitForNavigation({timeout:120000}),page.locator("#wordActivate").click()]);
    }
    await page.waitForFunction(()=>crossOriginIsolated&&typeof SharedArrayBuffer!=="undefined"&&document.querySelector("#wordFile").onchange,{},{timeout:120000});
    const upstream="https://registry.npmjs.org/@matbee/libreoffice-converter/-/libreoffice-converter-2.7.2.tgz",downloads=[];
    context.on("request",r=>{if(r.url()===upstream)downloads.push({method:r.method(),url:r.url()});});
    if(clientWord){
      // Checking is asynchronous, especially for WebKit Cache Storage. A
      // clean install must resolve to missing, not merely start as false.
      await page.waitForFunction(()=>document.querySelector("#wordWorkspace").dataset.wordRuntimeStatus==="missing",{},{timeout:20000});
      assert.ok(await page.locator("#wordManual").evaluate(el=>!el.open));
      await page.locator("#wordManual summary").click();
      assert.ok(await page.locator("#wordPackagePanel").isVisible());
      await page.locator("#wordPackage").setInputFiles({name:"invalid.tgz",mimeType:"application/gzip",buffer:Buffer.alloc(512)});
      await page.waitForFunction(()=>document.querySelector("#wordStatus").textContent.startsWith("No se pudo completar"),{},{timeout:30000});
      assert.ok(await page.locator("#wordConvert").isDisabled());
      await page.locator("#wordManual summary").click();
      assert.ok(await page.locator("#wordManual").evaluate(el=>!el.open));
      assert.equal(downloads.length,0);
    }
    async function convert(a5,label){
      const fixture=docx(a5);
      await page.locator("#wordFonts").setInputFiles(fonts);
      await page.waitForFunction(()=>document.querySelector("#wordFontInfo").textContent.includes("4 archivo"));
      await page.locator("#wordFile").setInputFiles({name:label+".docx",mimeType:mime,buffer:fixture});
      await page.waitForFunction(expected=>document.querySelector("#wordDetected").textContent.includes(expected),a5?"A5 vertical":"A4 vertical");
      if(clientWord){
        const expected=label==="a5"?"missing":"ready";
        await page.waitForFunction(state=>document.querySelector("#wordWorkspace").dataset.wordRuntimeStatus===state,expected,{timeout:20000}).catch(async e=>{console.log(name,"runtime readiness",await page.locator("#wordEngineInfo").textContent());throw e;});
        assert.match(await page.locator("#wordConvert").textContent(),expected==="missing"?/Instalar motor y convertir/:/Convertir y generar folleto/);
        assert.ok(await page.locator("#wordConvert").isEnabled());
      }
      await page.locator("#wordConvert").click();
      const statusTimer=setInterval(async()=>{try{console.log(name,label,await page.locator("#wordStatus").textContent());}catch{}},10000);
      try{
      await page.waitForFunction(()=>document.querySelectorAll("#wordResults a[href]").length===2||document.querySelector("#wordStatus").textContent.startsWith("No se pudo completar")||!document.querySelector("#wordReview").hidden,{},{timeout:singleDeadline}).catch(async e=>{console.log(await page.locator("#wordStatus").textContent());throw e;});
      }finally{clearInterval(statusTimer);}
      const status=await page.locator("#wordStatus").textContent(),audit=await page.locator("#wordAudit").textContent();
      // Always preserve the reading PDF and independent extraction diagnostics
      // before asserting its quality. Never hide a Greek text mismatch.
      const readingLink=page.locator("#wordResults a").first();
      if(await readingLink.count()){
        const [readingDownload]=await Promise.all([page.waitForEvent("download"),readingLink.click()]);
        const readingPath=qa+"/"+name+"-"+label+"-diagnostic.pdf";await readingDownload.saveAs(readingPath);
        const poppler=execFileSync("pdftotext",["-layout",readingPath,"-"],{encoding:"utf8"});
        const pdfFonts=execFileSync("pdffonts",[readingPath],{encoding:"utf8"});
        const pdfjs=await page.evaluate(async()=>{
          const info=await (await fetch("./build-info.json")).json(),renderer=await import("./assets/"+info.build+"/renderer.mjs");
          const link=document.querySelector("#wordResults a"),bytes=new Uint8Array(await (await fetch(link.href)).arrayBuffer()),doc=await renderer.openRendered(bytes);
          try{const items=[];for(let i=1;i<=doc.numPages;i++){
            const p=await doc.getPage(i),tc=await p.getTextContent({disableNormalization:true,includeMarkedContent:true});
            items.push({page:i,items:tc.items.map(t=>({str:t.str,type:t.type,actualText:t.actualText,transform:t.transform,width:t.width,hasEOL:t.hasEOL,fontName:t.fontName}))});p.cleanup();
          }return items;}finally{await doc.destroy();}
        });
        await writeFile(readingPath+".json",JSON.stringify({audit,poppler,pdfFonts,pdfjs},null,2));
        console.log(name,label,"Poppler text",JSON.stringify(poppler),"Fonts",pdfFonts,"PDF.js text",JSON.stringify(pdfjs.map(p=>p.items.map(t=>t.str))));
        execFileSync("pdftoppm",["-f","1","-l","1","-r","144","-png",readingPath,readingPath+"-page"]);
      }
      assert.equal(audit,"",name+" "+label+" audit "+audit);assert.ok(!status.startsWith("No se pudo completar"),status);
      const n=await page.locator("#wordResults a").count();assert.equal(n,2,status);
      for(const [i,kind] of ["reading","booklet"].entries()){
        const [d]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").nth(i).click()]);
        const path=qa+"/"+name+"-"+label+"-"+kind+".pdf";await d.saveAs(path);
        const pdf=await PDFDocument.load(await readFile(path));
        assert.equal(pdf.getPageCount(),2,kind+" page count");
        for(const q of pdf.getPages()){assert.ok(Math.abs(q.getWidth()-(i?297:148)*72/25.4)<2);assert.ok(Math.abs(q.getHeight()-210*72/25.4)<2);}
        const text=execFileSync("pdftotext",["-layout",path,"-"],{encoding:"utf8"}).normalize("NFC");
        for(const needle of ["Cæsar","prœlium","ἄνθρωπος","ἀγαθός","ῥυθμός","amaveramus"])assert.ok(text.includes(needle),name+" "+label+" "+kind+" missing "+needle);
        const pdfFonts=execFileSync("pdffonts",[path],{encoding:"utf8"});assert.match(pdfFonts,/Pagella-Regular/i);assert.match(pdfFonts,/Pagella-Italic/i);
        const exactReport=await page.evaluate(async({data,expected})=>{
          const build=await (await fetch("./build-info.json")).json(),{auditWordPDF}=await import("./assets/"+build.build+"/word-audit.mjs");
          return auditWordPDF(new Uint8Array(data),expected);
        },{data:Array.from(await readFile(path)),expected:"Cæsar prœlium ἡ σοφία· λόγῳ, ῥυθμός, ᾧ. amaveramus ἄνθρωπος Second page · puellæ · ἀγαθός"});
        assert.deepEqual(exactReport.warnings,[],name+" "+kind+" "+JSON.stringify(exactReport));
        assert.ok(exactReport.actualTextSpans>=4,"The ActualText regression must exercise real replacement spans.");
        console.log(name,label,kind,"Greek audit",JSON.stringify(exactReport));
        await writeFile(path+".txt",text+"\n"+pdfFonts);
      }
    }
    await convert(true,"a5");
    if(clientWord){
      assert.match(await page.locator("#wordEngineInfo").textContent(),/instalado/);
      assert.deepEqual(downloads,[{method:"GET",url:upstream}],"First conversion must fetch the original package exactly once, directly from its publisher");
      assert.equal(reqs.filter(u=>/vendor\/word\/wasm\//.test(u)).length,0,"The client package must not be served by Libellus");
    }else assert.match(await page.locator("#wordEngineInfo").textContent(),/instalado/);
    // Verify the live response policy: the exception is confined to the
    // three pinned worker scripts. No origin-wide connections or eval in UI.
    const policies=await page.evaluate(async()=>{
      const info=await (await fetch("./build-info.json")).json(),base="./assets/"+info.build+"/vendor/word/";
      const pageText=await (await fetch("./index.html")).text(),policy=new DOMParser().parseFromString(pageText,"text/html").querySelector('meta[http-equiv="Content-Security-Policy"]')?.content;
      const worker=await fetch(base+"dist/browser.worker.global.js"),pthread=await fetch(base+"wasm/soffice.js"),app=await fetch("./assets/"+info.build+"/app.mjs");
      return {page:policy,worker:worker.headers.get("Content-Security-Policy"),pthread:pthread.headers.get("Content-Security-Policy"),app:app.headers.get("Content-Security-Policy")};
    });
    assert.ok(policies.page&&!policies.page.includes("'unsafe-eval'"));
    assert.ok(!policies.app?.includes("'unsafe-eval'"));
    for(const policy of [policies.worker,policies.pthread]){
      assert.ok(policy?.includes("'unsafe-eval'"));assert.ok(!policy.includes("'self'"));assert.ok(!policy.includes("*"));
      assert.match(policy,/connect-src [^;]*\/soffice\.wasm [^;]*\/soffice\.data;/);
    }
    const heavy=reqs.filter(u=>/vendor\/word\/wasm\//.test(u)).length;if(clientWord)assert.equal(heavy,0);else assert.ok(heavy>=4);
    if(wordStable){
      // Emulate an existing beta install using the exact bytes that passed
      // the real importer above, moved to the former scope's cache keys.
      // No fake engine assets and no second download.
      const migration=await page.evaluate(async()=>{
        const b=await(await fetch("./build-info.json")).json(),scope=new URL("./",location.href).href,oldScope=new URL("word-beta/",scope).href;
        const prefix="archaiosmagister-libellus-word-runtime-",ownName=prefix+scope+"-"+b.word,oldName=prefix+oldScope+"-"+b.word;
        const own=await caches.open(ownName),old=await caches.open(oldName),keys=await own.keys();
        if(keys.length!==5)throw Error("Missing verified engine assets");
        for(const key of keys){
          const response=await own.match(key),target=new URL(key.url.slice(scope.length),oldScope);
          await old.put(target,response);
        }
        await caches.delete(ownName);
        return {oldName,count:(await old.keys()).length};
      });
      assert.equal(migration.count,5);
      // The former beta route must keep its own identity and scope.
      const betaPage=await context.newPage();await betaPage.goto(new URL("word-beta/",url).href);
      await betaPage.waitForFunction(()=>navigator.serviceWorker.controller?.scriptURL.endsWith("/word-beta/sw.js"),{},{timeout:120000});
      assert.equal(await betaPage.title(),"Libellus Word beta");
      assert.ok(await betaPage.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return r.scope.endsWith("/word-beta/");}));
      await betaPage.close();
      console.log(name+": verified previous beta engine cache available for stable reuse");
    }
    await context.setOffline(true);
    await page.locator("#homeButton").click();await page.reload();
    await page.locator('[data-tool="word"]').click();await page.waitForFunction(()=>document.querySelector("#wordFile").onchange);
    assert.ok(await page.evaluate(()=>crossOriginIsolated));
    if(clientWord){
      // Must discover the verified beta cache before any conversion or
      // new network download, even if the user selects a DOCX immediately.
      await page.waitForFunction(()=>document.querySelector("#wordWorkspace").dataset.wordRuntimeStatus==="ready",{},{timeout:20000}).catch(async e=>{console.log(name,"offline runtime readiness",await page.locator("#wordEngineInfo").textContent());throw e;});
      assert.match(await page.locator("#wordEngineInfo").textContent(),/Motor Word instalado/);
      assert.equal(downloads.length,1);
    }
    await convert(false,"a4-offline");
    // All three layouts from the very same A4 source, while still offline.
    const beforeMode=await page.locator("#wordMode").inputValue(),beforeMargins=await page.locator("#wordMargins").inputValue();
    await page.locator("#wordCompare").click();
    await page.waitForFunction(()=>/^\d de 3 versiones de lectura/.test(document.querySelector("#wordStatus").textContent)||document.querySelector("#wordStatus").textContent.startsWith("No se pudo completar"),{},{timeout:comparisonDeadline});
    assert.match(await page.locator("#wordStatus").textContent(),/3 de 3 versiones de lectura · 3 folletos A4/);
    assert.equal(await page.locator("#wordMode").inputValue(),beforeMode);assert.equal(await page.locator("#wordMargins").inputValue(),beforeMargins);
    const cards=page.locator("#wordComparisons [data-word-variant]");assert.equal(await cards.count(),3);
    const [download]=await Promise.all([page.waitForEvent("download"),page.locator("#wordCompareArchive a").click()]);
    const zipPath=qa+"/"+name+"-comparativa.zip";await download.saveAs(zipPath);
    const files=unzipSync(new Uint8Array(await readFile(zipPath))),keys=Object.keys(files);
    assert.equal(keys.length,3);assert.ok(keys.every(k=>k.endsWith("_folleto_A4.pdf")));
    for(const id of ["01_proporcional","02_adaptado_A5","03_margenes_folleto"]){
      const filename=keys.find(k=>k.includes(id));assert.ok(filename);
      const path=qa+"/"+name+"-"+filename;await writeFile(path,files[filename]);
      const pdf=await PDFDocument.load(files[filename]);assert.equal(pdf.getPageCount(),2);
      for(const p of pdf.getPages()){assert.ok(Math.abs(p.getWidth()-297*72/25.4)<2);assert.ok(Math.abs(p.getHeight()-210*72/25.4)<2);}
      const text=execFileSync("pdftotext",["-layout",path,"-"],{encoding:"utf8"}).normalize("NFC");
      for(const needle of ["Cæsar","prœlium","ἄνθρωπος","ἀγαθός","ῥυθμός"])assert.ok(text.includes(needle),id+" missing "+needle);
      const card=page.locator('[data-word-variant="'+id+'"]');assert.equal(await card.locator("a").count(),2);
    }
    // Same text but distinct placement/scale: compare positioned word boxes.
    const positions=keys.map(k=>execFileSync("pdftotext",["-bbox",qa+"/"+name+"-"+k,"-"],{encoding:"utf8"}).match(/<word xMin="([^"]+)" yMin="([^"]+)" xMax="([^"]+)" yMax="([^"]+)">Cæsar<\/word>/)?.slice(1).map(Number));
    assert.ok(positions.every(p=>p?.length===4));assert.equal(new Set(positions.map(p=>p.map(x=>x.toFixed(2)).join(","))).size,3);
    console.log(name+": three distinct A4 booklet layouts in one offline ZIP");
    // One ordinary PDF, not the A5 reading version nor an imposed booklet.
    await page.locator("#homeButton").click();await page.locator('[data-tool="wordpdf"]').click();
    await page.waitForFunction(()=>document.querySelector("#wordWorkspace").dataset.wordTool==="wordpdf"&&document.querySelector("#wordFile").onchange);
    if(clientWord)await page.waitForFunction(()=>document.querySelector("#wordWorkspace").dataset.wordRuntimeStatus==="ready",{},{timeout:20000});
    await page.locator("#wordFonts").setInputFiles(fonts);await page.waitForFunction(()=>document.querySelector("#wordFontInfo").textContent.includes("4 archivo"));
    await page.locator("#wordFile").setInputFiles({name:"original.docx",mimeType:mime,buffer:docx(false)});
    await page.waitForFunction(()=>document.querySelector("#wordDetected").textContent.includes("A4 vertical")&&!document.querySelector("#wordConvert").disabled);
    assert.ok(await page.locator("#wordBookletOptions").isHidden());assert.ok(await page.locator("#wordCompare").isHidden());
    await page.locator("#wordConvert").click();
    await page.waitForFunction(()=>document.querySelector("#wordStatus").textContent.includes("PDF en formato original")||document.querySelector("#wordStatus").textContent.startsWith("No se pudo completar"),{},{timeout:singleDeadline});
    assert.match(await page.locator("#wordStatus").textContent(),/PDF en formato original/);assert.equal(await page.locator("#wordAudit").textContent(),"");assert.equal(await page.locator("#wordResults a").count(),1);
    const [originalDownload]=await Promise.all([page.waitForEvent("download"),page.locator("#wordResults a").click()]);
    const originalPath=qa+"/"+name+"-original-A4.pdf";await originalDownload.saveAs(originalPath);
    const originalPdf=await PDFDocument.load(await readFile(originalPath));assert.equal(originalPdf.getPageCount(),2);
    for(const p of originalPdf.getPages()){assert.ok(Math.abs(p.getWidth()-210*72/25.4)<2);assert.ok(Math.abs(p.getHeight()-297*72/25.4)<2);}
    const originalText=execFileSync("pdftotext",["-layout",originalPath,"-"],{encoding:"utf8"}).normalize("NFC");
    for(const needle of ["Cæsar","prœlium","ἄνθρωπος","ἀγαθός","ῥυθμός"])assert.ok(originalText.includes(needle),"Original PDF missing "+needle);
    console.log(name+": ordinary A4 PDF retained original page size and text, offline");
    // Three individual conversions and one shared comparison session. Require
    // a confirmed queue barrier in each; neither filter errors nor permit
    // the known upstream aborting native destructor.
    assert.deepEqual(lifecycle.filter(s=>s.startsWith("Libellus Word: cierre ")),Array(4).fill("Libellus Word: cierre cola confirmada"));
    assert.deepEqual(runtimeAborts,[]);
    console.log(name+" lifecycle",JSON.stringify(lifecycle));
    if(clientWord)assert.equal(downloads.length,1,"Offline conversion must not download the package again");
    if(wordStable){const cached=await page.evaluate(async()=>{const b=await(await fetch("./build-info.json")).json(),scope=new URL("./",location.href).href,old="archaiosmagister-libellus-word-runtime-"+new URL("word-beta/",scope).href+"-"+b.word;return (await caches.keys()).includes(old);});assert.ok(cached,"Stable must not delete the former beta runtime cache");console.log(name+": stable offline conversion reused verified beta cache");}
    assert.equal(reqs.filter(u=>/vendor\/word\/wasm\//.test(u)).length,heavy,"Offline conversion accessed the network");
    assert.deepEqual(errors,[]);
    console.log(name+": Word WASM direct conversion, real A5/A4 and offline verified");
  }finally{console.log(name,"HTTP requests",reqs.filter(u=>u.includes("/vendor/word/")));await page.screenshot({path:qa+"/"+name+".png",fullPage:true}).catch(()=>{});await context.close();await browser.close();}
}
const failures=[];
try{for(const [type,name] of [[chromium,"chromium"],[webkit,"webkit"]]){
  try{await run(type,name);}catch(e){failures.push({name,error:String(e.stack||e)});console.error(name,String(e.stack||e));}
}}
finally{await new Promise(r=>server.close(r));}
if(failures.length){await writeFile(qa+"/failures.json",JSON.stringify(failures,null,2));throw Error("Word laboratory failed: "+failures.map(f=>f.name).join(", "));}
