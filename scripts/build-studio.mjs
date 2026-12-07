// Separate build target. The original stable application remains unchanged.
import "./build.mjs";
import {cp,mkdir,readFile,writeFile,rm,readdir,rename,access} from "node:fs/promises";
import {createHash} from "node:crypto";
import {Resvg} from "@resvg/resvg-js";
const root="dist-studio",stable=JSON.parse(await readFile("dist/build-info.json","utf8")),version="1.0.1";
await rm(root,{recursive:true,force:true});await cp("studio",root,{recursive:true});
await cp("dist/assets/"+stable.build+"/vendor",root+"/vendor",{recursive:true});
await cp("node_modules/fflate/esm/browser.js",root+"/vendor/fflate.mjs");
await cp("node_modules/fflate/LICENSE",root+"/vendor/LICENSE-fflate");
// Optional experimental runtime, provided separately from a pinned, vetted package.
// No remote CDN and no change to default production or offline pre-cache.
const wordDir=process.env.LIBELLUS_WORD_DIR;
if(wordDir){
  const pkg=JSON.parse(await readFile(wordDir+"/package.json","utf8"));
  if(pkg.name!=="@matbee/libreoffice-converter"||pkg.version!=="2.7.2")throw Error("Word runtime version mismatch.");
  for(const p of ["dist/browser.js","dist/browser.worker.global.js","wasm/soffice.js","wasm/soffice.worker.js","wasm/soffice.wasm","wasm/soffice.data"])await access(wordDir+"/"+p);
  await mkdir(root+"/vendor/word/wasm",{recursive:true});
  await cp(wordDir+"/dist",root+"/vendor/word/dist",{recursive:true});
  for(const p of ["soffice.js","soffice.worker.js","soffice.wasm","soffice.data"])await cp(wordDir+"/wasm/"+p,root+"/vendor/word/wasm/"+p);
  const license=(await readdir(wordDir)).find(p=>/^license(?:\.(?:txt|md))?$/i.test(p));if(!license)throw Error("Word runtime license missing.");
  await cp(wordDir+"/"+license,root+"/vendor/word/LICENSE");
  const html=await readFile(root+"/index.html","utf8");await writeFile(root+"/index.html",html.replace('data-word-engine="unavailable"','data-word-engine="2.7.2"'));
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
await writeFile(root+"/fonts.mjs",fontModule.replace("archaiosmagister-libellus-local-font","archaiosmagister-libellus-studio-local-font"));
for(const p of ["edits.mjs","annotation.mjs"]){const module=await readFile(root+"/"+p,"utf8");await writeFile(root+"/"+p,module.replaceAll("../src/","./"));}
for(const [file,out] of [["icon.svg","icon.svg"],["icon-maskable.svg","icon-maskable.svg"]]){
  const svg=(await readFile("src/"+file,"utf8")).replace("</svg>",'<g transform="translate(119 112)"><rect width="34" height="34" rx="8" fill="#6d1421" stroke="#fff1d3" stroke-width="2"/><path d="M22 9c-10-6-18 2-9 7l7 3c8 5-3 13-12 6" fill="none" stroke="#fff1d3" stroke-width="3" stroke-linecap="round"/></g></svg>');
  await writeFile(root+"/"+out,svg);
}
const icon=await readFile(root+"/icon.svg");for(const size of [180,192,512])await writeFile(root+"/icon-"+size+".png",new Resvg(icon,{fitTo:{mode:"width",value:size}}).render().asPng());
await writeFile(root+"/icon-maskable-512.png",new Resvg(await readFile(root+"/icon-maskable.svg"),{fitTo:{mode:"width",value:512}}).render().asPng());
await writeFile(root+"/.nojekyll","");
async function all(dir,prefix=""){const result=[];for(const f of await readdir(dir,{withFileTypes:true})){const p=prefix+f.name;if(f.isDirectory())result.push(...await all(dir+"/"+f.name,p+"/"));else result.push(p);}return result;}
const hash=createHash("sha256");for(const p of (await all(root)).sort()){hash.update(p);hash.update(await readFile(root+"/"+p));}hash.update(await readFile("scripts/build-studio.mjs"));hash.update(await readFile("src/sw.js"));
const id=hash.digest("hex").slice(0,20),asset="assets/"+id;await mkdir(root+"/"+asset,{recursive:true});
for(const p of ["app.mjs","model.mjs","compose.mjs","edits.mjs","annotation.mjs","annotation-ui.mjs","document.mjs","ocr.mjs","security.mjs","security-core.mjs","security-worker.mjs","conversion-core.mjs","conversion.mjs","word-core.mjs","word-ui.mjs","number-audit.mjs","style.css","core.mjs","pdf.mjs","fonts.mjs","renderer.mjs","accent.mjs","vendor"])await rename(root+"/"+p,root+"/"+asset+"/"+p);
for(const p of ["icon.svg","icon-180.png","icon-192.png","icon-512.png","icon-maskable-512.png"])await cp(root+"/"+p,root+"/"+asset+"/"+p);
let html=await readFile(root+"/index.html","utf8");
const boot=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];if(!boot)throw Error("Missing early appearance bootstrap.");
const bootHash=createHash("sha256").update(boot).digest("base64");
const policy="default-src 'none'; script-src 'self' 'wasm-unsafe-eval' 'sha256-"+bootHash+"'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' blob: data:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
html=html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="referrer" content="no-referrer">');
for(const p of ["./app.mjs","./style.css","./vendor/pdf-lib.min.js","./vendor/fontkit.umd.min.js","./icon.svg","./icon-180.png"])html=html.replace(p,"./"+asset+"/"+p.slice(2));await writeFile(root+"/index.html",html);
const manifest=JSON.parse(await readFile(root+"/manifest.webmanifest","utf8"));for(const i of manifest.icons)i.src="./"+asset+"/"+i.src.slice(2);await writeFile(root+"/manifest.webmanifest",JSON.stringify(manifest,null,2)+"\n");
await writeFile(root+"/build-info.json",JSON.stringify({name:"Libellus Studio",version,build:id,engine:stable.version,qpdf:qpdfDir?"12.4.3":null},null,2)+"\n");
const assets=["./",...(await all(root)).sort().filter(p=>p!==".nojekyll"&&p!=="sw.js"&&!p.startsWith(asset+"/vendor/word/")).map(p=>"./"+p),"./release-manifest.json"];
const sw=(await readFile("src/sw.js","utf8")).replace("archaiosmagister-libellus-","archaiosmagister-libellus-studio-").replace("BUILD_HASH",id).replace("BUILD_ASSETS",JSON.stringify(assets));
const studioStatus = 'self.addEventListener("message",event=>{if(event.data?.type!=="STUDIO_OFFLINE_STATUS"||!event.ports?.[0])return;event.waitUntil((async()=>{const cache=await caches.open(CACHE),keys=new Set((await cache.keys()).map(request=>request.url));const missing=ASSETS.filter(p=>!keys.has(new URL(p,SCOPE).href));event.ports[0].postMessage({build:CACHE.slice(PREFIX.length),ready:missing.length===0,total:ASSETS.length,missing:missing.length});})());});';
await writeFile(root+"/sw.js",sw+"\n"+studioStatus+"\n");
const inventory=[];
for(const path of (await all(root)).sort()){
  const data=await readFile(root+"/"+path);inventory.push({path,bytes:data.length,sha256:createHash("sha256").update(data).digest("hex")});
}
await writeFile(root+"/release-manifest.json",JSON.stringify({name:"Libellus Studio",version,build:id,qpdf:qpdfDir?"12.4.3":null,totalBytes:inventory.reduce((n,p)=>n+p.bytes,0),files:inventory},null,2)+"\n");
