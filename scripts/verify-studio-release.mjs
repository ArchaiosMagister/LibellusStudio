import assert from "node:assert/strict";
import {readFile,readdir,lstat} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,sep} from "node:path";
const clientWord=process.env.LIBELLUS_WORD_CLIENT==="1",wordStable=clientWord&&process.env.LIBELLUS_WORD_STABLE==="1",wordBeta=clientWord&&!wordStable,root=resolve(wordBeta?"dist-word-beta":"dist-studio"),load=p=>readFile(root+"/"+p),info=JSON.parse(await load("build-info.json")),manifest=JSON.parse(await load("release-manifest.json")),pwa=JSON.parse(await load("manifest.webmanifest")),html=(await load("index.html")).toString(),sw=(await load("sw.js")).toString();
assert.equal(html.match(/<span id="studioVersion">([^<]+)<\/span>/)?.[1],"Procesamiento local · Studio "+info.version,"Visible version must match build-info.json");
assert.ok(!html.includes("__STUDIO_VERSION__"),"Unresolved version marker");
assert.equal(info.name,"Libellus Studio");assert.equal(info.build,manifest.build);assert.equal(info.version,manifest.version);assert.equal(info.qpdf,manifest.qpdf);assert.equal(info.word,manifest.word);assert.equal(info.wordDelivery,manifest.wordDelivery);assert.match(info.build,/^[a-f0-9]{20}$/);
assert.equal(pwa.id,wordBeta?"./libellus-word-beta":"./libellus-studio");assert.equal(pwa.name,wordBeta?"Libellus Word beta":"Libellus Studio");assert.equal(pwa.scope,"./");assert.equal(pwa.start_url,"./");assert.ok(pwa.icons.every(i=>i.src.startsWith("./assets/"+info.build+"/")));
assert.ok(sw.includes(wordBeta?'archaiosmagister-libellus-word-beta-':'archaiosmagister-libellus-studio-'));assert.ok(sw.includes("STUDIO_OFFLINE_STATUS"));assert.ok(sw.includes("./release-manifest.json"));
assert.ok(html.includes('Content-Security-Policy'));assert.ok(html.includes("default-src 'none'"));assert.ok(html.includes("wasm-unsafe-eval"));assert.ok(!html.includes("'unsafe-eval'"));
const inline=html.match(/<script>([\s\S]*?)<\/script>/)[1];assert.ok(html.includes("'sha256-"+createHash("sha256").update(inline).digest("base64")+"'"));
assert.ok(!/(?:src|href)=["']https?:\/\//i.test(html));
const upstream="https://registry.npmjs.org/@matbee/libreoffice-converter/-/libreoffice-converter-2.7.2.tgz";
assert.equal(html.includes("connect-src 'self' blob: data: "+upstream+";"),clientWord);
assert.ok(!sw.includes("registry.npmjs.org"),"Word workers must not access the package registry.");
const paths=new Set();let total=0;
for(const item of manifest.files){
  const p=resolve(root,item.path);assert.ok(p.startsWith(root+sep)&&!paths.has(item.path));paths.add(item.path);
  assert.ok((await lstat(p)).isFile());const bytes=await readFile(p);assert.equal(bytes.length,item.bytes,item.path);assert.equal(createHash("sha256").update(bytes).digest("hex"),item.sha256,item.path);total+=bytes.length;
}
async function walk(dir,prefix=""){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){assert.ok(!e.isSymbolicLink());const path=prefix+e.name;if(e.isDirectory())result.push(...await walk(dir+"/"+e.name,path+"/"));else result.push(path);}return result;}
assert.deepEqual([...paths].sort(),(await walk(root)).filter(p=>p!=="release-manifest.json").sort());assert.equal(total,manifest.totalBytes);
const asset="assets/"+info.build+"/";
const glassFiles=["glass.css","glass/studio.js","glass/runtime.js","glass/surface.js","glass/styles.css","glass/engine.js","glass/dom-snapshot.js","glass/LICENSE.txt","glass/upstream.json"];
const glassPrecache=JSON.parse(sw.match(/const ASSETS=(\[[^\n]*\]);/)[1]);
for(const file of glassFiles){assert.ok(paths.has(asset+file),file);assert.ok(glassPrecache.includes("./"+asset+file),file+" must be precached");}
assert.ok(html.includes('href="./'+asset+'glass.css"'));
assert.ok(html.includes('id="glassStyle"'));
assert.ok((await load(asset+"vendor/pdfjs/pdf.worker.mjs")).toString().includes("libellus-actualtext-v1"));assert.ok(paths.has(asset+"pdf-actualtext.mjs"));assert.ok(paths.has(asset+"word-tools.mjs"));
for(const lang of ["spa","cat","lat","grc","ell","eng"])assert.ok(paths.has(asset+"vendor/ocr/langs/"+lang+".traineddata"));
if(info.qpdf){assert.equal(info.qpdf,"12.4.3");assert.ok(paths.has(asset+"vendor/qpdf/qpdf.wasm"));assert.ok(paths.has(asset+"vendor/qpdf/provenance.json"));assert.ok(html.includes('data-qpdf="12.4.3"'));}
else assert.ok(html.includes('data-qpdf="unavailable"'));
if(info.word){
  assert.ok(html.includes('data-word-engine="2.7.2"'));assert.ok(sw.includes("WORD_RUNTIME_STATUS"));
  assert.ok(sw.includes("script-src "+'"+scripts+" '+"'unsafe-eval'"),"Word-only worker CSP exception missing.");
  assert.ok(!sw.includes("connect-src 'self' blob: data:"),"Do not allow origin-wide Word network access.");
  const runtime=JSON.parse(await load(asset+"vendor/word/runtime.json"));assert.equal(runtime.hash,info.word);assert.equal(runtime.files.length,5);
  assert.equal(runtime.delivery,info.wordDelivery);assert.equal(runtime.reuseBeta,wordStable);
  if(wordStable){assert.equal(info.version,"1.1.0");assert.equal(info.qpdf,"12.4.3");assert.ok(sw.includes('scope.pathname+"word-beta/"'));assert.ok(html.includes("<title>Libellus Studio</title>"));}
  for(const f of runtime.files){const path=asset+"vendor/word/"+f.path;
    if(clientWord){assert.equal(runtime.delivery,"local-package");assert.ok(!paths.has(path),"Client edition must not redistribute runtime binaries");}
    else{assert.ok(paths.has(path));const entry=manifest.files.find(x=>x.path===path);assert.equal(entry.sha256,f.sha256);assert.equal(entry.bytes,f.bytes);}
    const precache=JSON.parse(sw.match(/const ASSETS=(\[[^\n]*\]);/)[1]);assert.ok(!precache.includes("./"+path),"Heavy Word resource must not be precached.");
  }
  if(clientWord)assert.deepEqual([...paths].filter(p=>p.startsWith(asset+"vendor/word/")).sort(),[asset+"vendor/word/PROVENANCE.txt",asset+"vendor/word/runtime.json"].sort());
}else{assert.ok(html.includes('data-word-engine="unavailable"'));assert.ok(!sw.includes("'unsafe-eval'"));}
console.log("Studio release inventory verified: "+manifest.files.length+" files, "+(total/1024/1024).toFixed(2)+" MiB, build "+info.build);
