// Separate build target. The original stable application remains unchanged.
import "./build.mjs";
import {cp,mkdir,readFile,writeFile,rm,readdir,rename,access} from "node:fs/promises";
import {createHash} from "node:crypto";
import {Resvg} from "@resvg/resvg-js";
import {patchActualText} from "./patch-pdfjs-actualtext.mjs";
import {buildStudioGlass} from "./build-studio-glass.mjs";
const clientWord=process.env.LIBELLUS_WORD_CLIENT==="1",wordStable=clientWord&&process.env.LIBELLUS_WORD_STABLE==="1",wordBeta=clientWord&&!wordStable,root=wordBeta?"dist-word-beta":"dist-studio",stable=JSON.parse(await readFile("dist/build-info.json","utf8")),version=wordStable?"1.1.0":wordBeta?"1.1.0-compat.1":"1.0.3";
await rm(root,{recursive:true,force:true});await cp("studio",root,{recursive:true});
await buildStudioGlass(root,process.cwd());
await cp("dist/assets/"+stable.build+"/vendor",root+"/vendor",{recursive:true});
// Preserve the pinned upstream reader everywhere except this Studio worker.
const pdfjsPackage=JSON.parse(await readFile("node_modules/pdfjs-dist/package.json","utf8")),workerPath=root+"/vendor/pdfjs/pdf.worker.mjs";
await writeFile(workerPath,patchActualText(await readFile(workerPath,"utf8"),pdfjsPackage.version));
await cp("node_modules/fflate/esm/browser.js",root+"/vendor/fflate.mjs");
await cp("node_modules/fflate/LICENSE",root+"/vendor/LICENSE-fflate");
for(const style of ["bold","italic","bolditalic"]){
  const file="texgyrepagella-"+style+".otf";
  await cp((process.env.LIBELLUS_PAGELLA_DIR||"/usr/share/texmf/fonts/opentype/public/tex-gyre")+"/"+file,root+"/vendor/fonts/"+file).catch(e=>{if(e.code!=="ENOENT")throw e;});
}
// Pinned local-install runtime. Production distributes only its inventory;
// the original upstream package is fetched by the user on the device.
const wordDir=process.env.LIBELLUS_WORD_DIR;
if(clientWord&&!wordDir)throw Error("Client Word build requires the verified upstream package to generate its inventory.");
let wordRuntime=null;
if(wordDir){
  // The actual engine is a laboratory build only until licensing, browser
  // memory, fidelity and Pages delivery are independently certified.
  if(!clientWord&&process.env.LIBELLUS_WORD_LAB!=="1")throw Error("Hosted Word runtime not certified for release; use the explicit laboratory build.");
  const pkg=JSON.parse(await readFile(wordDir+"/package.json","utf8"));
  if(pkg.name!=="@matbee/libreoffice-converter"||pkg.version!=="2.7.2"||pkg.license!=="MPL-2.0")throw Error("Word runtime version/license mismatch.");
  const expected={
    "wasm/soffice.wasm":{bytes:147416331,sha256:"ea3d8f3b69bd1e586a8ea973e0dfa61c758612fcc529dc94ac2e30519f8b4f7b"},
    "wasm/soffice.data":{bytes:99735918,sha256:"8f4e98aa67e108e161cecc7906d7ac0dd3941ef9347f999c3b9dbc049f165020"},
    "wasm/soffice.js":{blob:"7c82d3f4a40324227e4377f8c6054dad0816de05"},
    "wasm/soffice.worker.js":{blob:"0bd99a5f11615cb1692c111131f7bad820e94cbb"},
    "dist/browser.worker.global.js":{}
  };
  await mkdir(root+"/vendor/word/wasm",{recursive:true});await mkdir(root+"/vendor/word/dist",{recursive:true});
  const files=[];
  for(const [path,check] of Object.entries(expected)){
    const bytes=await readFile(wordDir+"/"+path),sha256=createHash("sha256").update(bytes).digest("hex");
    if(check.sha256&&(bytes.length!==check.bytes||sha256!==check.sha256))throw Error("Word binary integrity mismatch: "+path);
    if(check.blob&&createHash("sha1").update("blob "+bytes.length+"\u0000").update(bytes).digest("hex")!==check.blob)throw Error("Word loader provenance mismatch: "+path);
    if(bytes.length<100)throw Error("Invalid Word runtime file: "+path);
    if(!clientWord)await cp(wordDir+"/"+path,root+"/vendor/word/"+path);files.push({path,bytes:bytes.length,sha256});
  }
  wordRuntime={version:"2.7.2",delivery:clientWord?"local-package":"hosted-lab",reuseBeta:wordStable,hash:createHash("sha256").update(JSON.stringify(files)).digest("hex").slice(0,24),files};
  await writeFile(root+"/vendor/word/runtime.json",JSON.stringify(wordRuntime,null,2)+"\n");
  const license=(await readdir(wordDir)).find(p=>/^license(?:\.(?:txt|md))?$/i.test(p));
  if(license&&!clientWord)await cp(wordDir+"/"+license,root+"/vendor/word/LICENSE");
  if(!clientWord)await writeFile(root+"/vendor/word/PROVENANCE.txt","Laboratory only; not a redistribution approval.\n@matbee/libreoffice-converter 2.7.2, declared MPL-2.0.\nSource: https://github.com/matbeedotcom/libreoffice-document-converter/tree/v2.7.2\nUpstream tagged tree b72a3d584bc28c5111afafcf25def7a24fb5fcb0.\nWASM/data checked against tagged Git LFS SHA-256, JS loaders against Git blobs.\n");
  let html=await readFile(root+"/index.html","utf8");html=html.replace('data-word-engine="unavailable"','data-word-engine="2.7.2" data-word-delivery="'+wordRuntime.delivery+'"');
  if(wordBeta){
    html=html.replace("<title>Libellus Studio</title>","<title>Libellus Word beta</title>").replace("<h1>Libellus <span>Studio</span></h1><p>Herramientas PDF</p>","<h1>Libellus <span>Word beta</span></h1><p>Prueba de conversión local · no sustituye Studio</p>").replaceAll("libellus-studio:v1:","libellus-word-beta:v1:");
    const app=await readFile(root+"/app.mjs","utf8");await writeFile(root+"/app.mjs",app.replaceAll("libellus-studio:v1:","libellus-word-beta:v1:"));
    const manifest=JSON.parse(await readFile(root+"/manifest.webmanifest","utf8"));Object.assign(manifest,{name:"Libellus Word beta",short_name:"Libellus Word",id:"./libellus-word-beta"});await writeFile(root+"/manifest.webmanifest",JSON.stringify(manifest,null,2));
  }
  if(clientWord){
    await writeFile(root+"/vendor/word/PROVENANCE.txt","Client installation only. No upstream executable, font or binary is redistributed by Libellus. The local package is obtained independently from the original npm publisher.\nSource: https://github.com/matbeedotcom/libreoffice-document-converter/tree/v2.7.2\nUpstream declares MPL-2.0. Corresponding binary source and complete third-party notices not independently certified.\n");
  }
  await writeFile(root+"/index.html",html);
}
const qpdfDir=process.env.LIBELLUS_QPDF_DIR;
if(qpdfDir){
  const provenance=JSON.parse(await readFile(qpdfDir+"/provenance.json","utf8"));
  if(provenance.version!=="12.4.3"||provenance.sourceSha256!=="c65364f01a47bdbbe3347288fcb47974138192b780827ef815fc677429733563"||provenance.crypto!=="native")throw Error("QPDF runtime version or provenance mismatch.");
  for(const p of ["qpdf.mjs","qpdf.wasm"])await access(qpdfDir+"/"+p);
  await cp(qpdfDir,root+"/vendor/qpdf",{recursive:true});
  const html=await readFile(root+"/index.html","utf8");await writeFile(root+"/index.html",html.replace('data-qpdf="unavailable"','data-qpdf="12.4.3"'));
}
const ocr=root+"/vendor/ocr";await mkdir(ocr+"/core",{recursive:true});await mkdir(ocr+"/langs",{recursive:true});
for(const p of ["tesseract.min.js","worker.min.js"])await cp("node_modules/tesseract.js/dist/"+p,ocr+"/"+p);
for(const p of await readdir("node_modules/tesseract.js-core"))if(/^tesseract-core(?:-simd)?(?:-lstm)?\.wasm(?:\.js)?$/.test(p))await cp("node_modules/tesseract.js-core/"+p,ocr+"/core/"+p);
for(const p of ["tesseract-core.wasm.js","tesseract-core-simd.wasm.js","tesseract-core-lstm.wasm.js","tesseract-core-simd-lstm.wasm.js"])await access(ocr+"/core/"+p);
for(const [pkg,name] of [["tesseract.js","LICENSE-tesseract-js"],["tesseract.js-core","LICENSE-tesseract-core"]]){
  const list=await readdir("node_modules/"+pkg),license=list.find(p=>/^license(?:\.(?:txt|md))?$/i.test(p));if(!license)throw Error("Licencia ausente: "+pkg);await cp("node_modules/"+pkg+"/"+license,ocr+"/"+name);
}
const dataDir=process.env.LIBELLUS_TESSDATA||"/usr/share/tesseract-ocr/5/tessdata";
for(const lang of ["spa","cat","lat","grc","ell","eng"]){
  await cp(dataDir+"/"+lang+".traineddata",ocr+"/langs/"+lang+".traineddata");
  const license=process.env.LIBELLUS_TESSDATA_LICENSE||"/usr/share/doc/tesseract-ocr-"+lang+"/copyright";await cp(license,ocr+"/langs/LICENSE-"+lang);
}
for(const p of ["core.mjs","pdf.mjs","fonts.mjs","renderer.mjs","accent.mjs","number-audit.mjs"])await cp("src/"+p,root+"/"+p);
const printModule=await readFile(root+"/pdf.mjs","utf8");
await writeFile(root+"/pdf.mjs",printModule.replace("subset:info.subset","subset:info.subset&&new DataView(options.fontBytes.buffer,options.fontBytes.byteOffset,options.fontBytes.byteLength).getUint32(0)!==0x4f54544f"));
const fontModule=await readFile(root+"/fonts.mjs","utf8");
await writeFile(root+"/fonts.mjs",fontModule.replace("archaiosmagister-libellus-local-font",wordBeta?"archaiosmagister-libellus-word-beta-local-font":"archaiosmagister-libellus-studio-local-font"));
for(const p of ["edits.mjs","annotation.mjs"]){const module=await readFile(root+"/"+p,"utf8");await writeFile(root+"/"+p,module.replaceAll("../src/","./"));}
for(const [file,out] of [["icon.svg","icon.svg"],["icon-maskable.svg","icon-maskable.svg"]]){
  const svg=(await readFile("src/"+file,"utf8")).replace("</svg>",'<g transform="translate(119 112)"><rect width="34" height="34" rx="8" fill="#6d1421" stroke="#fff1d3" stroke-width="2"/><path d="M22 9c-10-6-18 2-9 7l7 3c8 5-3 13-12 6" fill="none" stroke="#fff1d3" stroke-width="3" stroke-linecap="round"/></g></svg>');
  await writeFile(root+"/"+out,svg);
}
const icon=await readFile(root+"/icon.svg");for(const size of [180,192,512])await writeFile(root+"/icon-"+size+".png",new Resvg(icon,{fitTo:{mode:"width",value:size}}).render().asPng());
await writeFile(root+"/icon-maskable-512.png",new Resvg(await readFile(root+"/icon-maskable.svg"),{fitTo:{mode:"width",value:512}}).render().asPng());
await writeFile(root+"/.nojekyll","");
async function all(dir,prefix=""){const result=[];for(const f of await readdir(dir,{withFileTypes:true})){const p=prefix+f.name;if(f.isDirectory())result.push(...await all(dir+"/"+f.name,p+"/"));else result.push(p);}return result;}
// Resolve the displayed version from the same source as both build manifests.
const versionToken="__STUDIO_VERSION__",versionPath=root+"/index.html";
const versionTemplate=await readFile(versionPath,"utf8");
if(versionTemplate.split(versionToken).length!==2)throw Error("Expected exactly one Studio version marker.");
await writeFile(versionPath,versionTemplate.replace(versionToken,version));
const hash=createHash("sha256");for(const p of (await all(root)).sort()){hash.update(p);hash.update(await readFile(root+"/"+p));}hash.update(await readFile("scripts/build-studio.mjs"));hash.update(await readFile("src/sw.js"));if(wordRuntime)hash.update(await readFile("scripts/word-runtime-sw.js"));
const id=hash.digest("hex").slice(0,20),asset="assets/"+id;await mkdir(root+"/"+asset,{recursive:true});
for(const p of ["app.mjs","model.mjs","compose.mjs","edits.mjs","annotation.mjs","annotation-ui.mjs","document.mjs","ocr.mjs","security.mjs","security-core.mjs","security-worker.mjs","conversion-core.mjs","conversion.mjs","word-core.mjs","word-tables.mjs","word-tools.mjs","word-ui.mjs","word-runtime.mjs","word-package.mjs","word-audit.mjs","pdf-actualtext.mjs","number-audit.mjs","style.css","glass.css","glass","core.mjs","pdf.mjs","fonts.mjs","renderer.mjs","accent.mjs","vendor"])await rename(root+"/"+p,root+"/"+asset+"/"+p);
for(const p of ["icon.svg","icon-180.png","icon-192.png","icon-512.png","icon-maskable-512.png"])await cp(root+"/"+p,root+"/"+asset+"/"+p);
let html=await readFile(root+"/index.html","utf8");
const boot=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];if(!boot)throw Error("Missing early appearance bootstrap.");
const bootHash=createHash("sha256").update(boot).digest("base64");
const upstreamPackage=clientWord?" https://registry.npmjs.org/@matbee/libreoffice-converter/-/libreoffice-converter-2.7.2.tgz":"";
const policy="default-src 'none'; script-src 'self' 'wasm-unsafe-eval' 'sha256-"+bootHash+"'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' blob: data:"+upstreamPackage+"; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
html=html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="referrer" content="no-referrer">');
for(const p of ["./app.mjs","./style.css","./glass.css","./vendor/pdf-lib.min.js","./vendor/fontkit.umd.min.js","./icon.svg","./icon-180.png"])html=html.replace(p,"./"+asset+"/"+p.slice(2));await writeFile(root+"/index.html",html);
const manifest=JSON.parse(await readFile(root+"/manifest.webmanifest","utf8"));for(const i of manifest.icons)i.src="./"+asset+"/"+i.src.slice(2);await writeFile(root+"/manifest.webmanifest",JSON.stringify(manifest,null,2)+"\n");
await writeFile(root+"/build-info.json",JSON.stringify({name:"Libellus Studio",version,build:id,engine:stable.version,qpdf:qpdfDir?"12.4.3":null,word:wordRuntime?.hash||null,wordDelivery:wordRuntime?.delivery||null},null,2)+"\n");
const assets=["./",...(await all(root)).sort().filter(p=>p!==".nojekyll"&&p!=="sw.js"&&(!p.startsWith(asset+"/vendor/word/")||p.endsWith("/runtime.json"))).map(p=>"./"+p),"./release-manifest.json"];
let sw=(await readFile("src/sw.js","utf8")).replace("archaiosmagister-libellus-",wordBeta?"archaiosmagister-libellus-word-beta-":"archaiosmagister-libellus-studio-").replace("BUILD_HASH",id).replace("BUILD_ASSETS",JSON.stringify(assets));
const studioStatus = 'self.addEventListener("message",event=>{if(event.data?.type!=="STUDIO_OFFLINE_STATUS"||!event.ports?.[0])return;event.waitUntil((async()=>{const cache=await caches.open(CACHE),keys=new Set((await cache.keys()).map(request=>request.url));const missing=ASSETS.filter(p=>!keys.has(new URL(p,SCOPE).href));event.ports[0].postMessage({build:CACHE.slice(PREFIX.length),ready:missing.length===0,total:ASSETS.length,missing:missing.length});})());});';
if(wordRuntime){
  // Isolation headers apply only inside this PWA scope. Exclude the nested
  // compatibility PWA so its own service worker remains independent.
  if(wordStable)sw=sw.replace("  event.respondWith((async()=>{","  if(u.pathname.startsWith(scope.pathname+\"word-beta/\"))return;\n  event.respondWith((async()=>{");
  sw=sw.replace("    const current=await caches.open(CACHE);","    const word=wordAssets.get(u.href);if(word)return await wordAsset(event.request,word);\n    const current=await caches.open(CACHE);");
  sw=sw.replace("  })());\n});\n","  })().then(response=>wordIsolation(response,event.request)));\n});\n");
  sw+="\nconst WORD_RUNTIME="+JSON.stringify({...wordRuntime,base:"./"+asset+"/vendor/word/"})+";\n"+await readFile("scripts/word-runtime-sw.js","utf8");
}
await writeFile(root+"/sw.js",sw+"\n"+studioStatus+"\n");
const inventory=[];
for(const path of (await all(root)).sort()){
  const data=await readFile(root+"/"+path);inventory.push({path,bytes:data.length,sha256:createHash("sha256").update(data).digest("hex")});
}
await writeFile(root+"/release-manifest.json",JSON.stringify({name:"Libellus Studio",version,build:id,qpdf:qpdfDir?"12.4.3":null,word:wordRuntime?.hash||null,wordDelivery:wordRuntime?.delivery||null,totalBytes:inventory.reduce((n,p)=>n+p.bytes,0),files:inventory},null,2)+"\n");
