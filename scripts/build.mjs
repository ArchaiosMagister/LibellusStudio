import {cp,mkdir,readFile,writeFile,rm,readdir,rename} from "node:fs/promises";
import {createHash} from "node:crypto";
import {Resvg} from "@resvg/resvg-js";
await rm("dist",{recursive:true,force:true});await cp("src","dist",{recursive:true});await mkdir("dist/vendor/pdfjs",{recursive:true});
await cp("node_modules/pdf-lib/dist/pdf-lib.min.js","dist/vendor/pdf-lib.min.js");
await cp("node_modules/@pdf-lib/fontkit/dist/fontkit.umd.min.js","dist/vendor/fontkit.umd.min.js");
for(const name of ["LICENSE","LICENSE.md","LICENSE.txt"]){try{await cp("node_modules/@pdf-lib/fontkit/"+name,"dist/vendor/fontkit-LICENSE");break;}catch(e){if(e.code!=="ENOENT")throw e;}}
await mkdir("dist/vendor/fonts",{recursive:true});
await cp(process.env.LIBELLUS_PAGELLA_FONT||"/usr/share/texmf/fonts/opentype/public/tex-gyre/texgyrepagella-regular.otf","dist/vendor/fonts/texgyrepagella-regular.otf");
await cp(process.env.LIBELLUS_PAGELLA_LICENSE||"/usr/share/doc/fonts-texgyre/copyright","dist/vendor/fonts/LICENSE");
await cp("node_modules/pdf-lib/LICENSE.md","dist/vendor/pdf-lib-LICENSE.md").catch(async()=>{await cp("node_modules/pdf-lib/LICENSE","dist/vendor/pdf-lib-LICENSE");});
const pdfjs="node_modules/pdfjs-dist/";
for(const name of ["pdf.mjs","pdf.worker.mjs"])await cp(pdfjs+"legacy/build/"+name,"dist/vendor/pdfjs/"+name);
for(const name of ["cmaps","standard_fonts","wasm","iccs","LICENSE"]){try{await cp(pdfjs+name,"dist/vendor/pdfjs/"+name,{recursive:true});}catch(e){if(e.code!=="ENOENT"||!["iccs"].includes(name))throw e;}}
const icon=await readFile("src/icon.svg");
for(const size of [180,192,512])await writeFile("dist/icon-"+size+".png",new Resvg(icon,{fitTo:{mode:"width",value:size}}).render().asPng());
await writeFile("dist/icon-maskable-512.png",new Resvg(await readFile("src/icon-maskable.svg"),{fitTo:{mode:"width",value:512}}).render().asPng());
await writeFile("dist/.nojekyll","");
async function all(dir,prefix=""){const result=[];for(const f of await readdir(dir,{withFileTypes:true})){const path=prefix+f.name;if(f.isDirectory())result.push(...await all(dir+"/"+f.name,path+"/"));else result.push(path);}return result;}
const hash=createHash("sha256");
for(const f of (await all("dist")).sort()){hash.update(f);hash.update(await readFile("dist/"+f));}
hash.update(await readFile("scripts/build.mjs"));hash.update(await readFile("package.json"));
const id=hash.digest("hex").slice(0,20);
const assetsDir="assets/"+id;
await mkdir("dist/"+assetsDir,{recursive:true});
for(const name of ["app.mjs","core.mjs","pdf.mjs","renderer.mjs","fonts.mjs","number-audit.mjs","accent.mjs","style.css","vendor"])await rename("dist/"+name,"dist/"+assetsDir+"/"+name);
for(const name of ["icon.svg","icon-180.png","icon-192.png","icon-512.png","icon-maskable-512.png"])await cp("dist/"+name,"dist/"+assetsDir+"/"+name);
const manifest=JSON.parse(await readFile("dist/manifest.webmanifest","utf8"));
for(const icon of manifest.icons)icon.src="./"+assetsDir+"/"+icon.src.replace(/^\.\//,"");
await writeFile("dist/manifest.webmanifest",JSON.stringify(manifest,null,2)+"\n");
let html=await readFile("dist/index.html","utf8");
for(const path of ["./app.mjs","./style.css","./vendor/pdf-lib.min.js","./vendor/fontkit.umd.min.js","./icon.svg","./icon-180.png"])html=html.replace(path,"./"+assetsDir+"/"+path.slice(2));
await writeFile("dist/index.html",html);
const pkg=JSON.parse(await readFile("package.json","utf8"));
await writeFile("dist/build-info.json",JSON.stringify({name:"Libellus",version:pkg.version,build:id},null,2)+"\n");
const names=(await all("dist")).sort().filter(n=>n!==".nojekyll"&&n!=="sw.js");
const assets=["./",...names.map(n=>"./"+n)];
await writeFile("dist/sw.js",(await readFile("src/sw.js","utf8")).replace("BUILD_HASH",id).replace("BUILD_ASSETS",JSON.stringify(assets)));
