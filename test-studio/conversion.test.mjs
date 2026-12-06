import test from "node:test";
import assert from "node:assert/strict";
import {MAX_PIXELS,MAX_EDGE,fitPixels,rasterSize,grayscaleRGBA,imagePlacement,crc32,makeZip,safeJpeg,checkBudget} from "../studio/conversion-core.mjs";
test("resolution and memory limits never exceed canvas bounds",()=>{
  for(const w of [1,100,595.28,842,3000,12000])for(const h of [1,100,842,12000])for(const dpi of [72,150,300]){
    const p=rasterSize(w,h,dpi);assert.ok(p.width>0&&p.height>0&&p.width*p.height<=MAX_PIXELS&&Math.max(p.width,p.height)<=MAX_EDGE);assert.ok(p.dpi<=dpi);
  }
  assert.equal(rasterSize(72,144,150).width,150);assert.equal(rasterSize(72,144,150).height,300);assert.ok(rasterSize(2000,3000,300).limited);
  assert.throws(()=>fitPixels(0,1));assert.throws(()=>rasterSize(72,72,1000));assert.throws(()=>checkBudget(301,1));
});
test("image placement preserves aspect ratio and original DPI",()=>{
  const p=imagePlacement(1200,600,{paper:"original",dpi:150,margin:0});assert.equal(p.w,576);assert.equal(p.h,288);assert.equal(p.width/p.height,2);
  const q=imagePlacement(1200,600,{paper:"a4",orientation:"auto",dpi:150,margin:10});assert.ok(q.w>q.h&&q.x>0&&q.y>0);assert.equal(q.width/q.height,2);
  assert.throws(()=>imagePlacement(0,600));assert.throws(()=>imagePlacement(1,1,{paper:"x"}));
});
test("grayscale preserves alpha, white and black",()=>{
  const d=Uint8Array.from([255,0,0,128,255,255,255,255,0,0,0,0]);
  assert.deepEqual([...grayscaleRGBA(d)],[54,54,54,128,255,255,255,255,0,0,0,0]);
});
test("ZIP headers, CRC, offsets and duplicate filename rejection",async()=>{
  const bytes=new TextEncoder().encode("123456789");assert.equal(crc32(bytes),0xcbf43926);
  const zip=new Uint8Array(await(await makeZip([{name:"a.txt",data:bytes},{name:"b.txt",data:new Blob(["x"])}])).arrayBuffer()),v=new DataView(zip.buffer);
  assert.equal(v.getUint32(0,true),0x04034b50);assert.equal(v.getUint32(14,true),0xcbf43926);
  const end=zip.length-22;assert.equal(v.getUint32(end,true),0x06054b50);assert.equal(v.getUint16(end+10,true),2);
  const central=v.getUint32(end+16,true);assert.equal(v.getUint32(central,true),0x02014b50);assert.equal(v.getUint32(central+42,true),0);
  assert.equal(new TextDecoder().decode(zip.slice(35,44)),"123456789");
  await assert.rejects(()=>makeZip([{name:"a",data:bytes},{name:"a",data:bytes}]),/duplicado/);
  await assert.rejects(()=>makeZip([{name:"../x",data:bytes}]),/inválido/);
});
test("JPEG safety rejects orientation, unknown data and mismatched dimensions",()=>{
  const header=Uint8Array.from([255,216,255,224,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0,255,192,0,17,8,0,2,0,3,3,1,17,0,2,17,0,3,17,0,255,218]);
  assert.ok(safeJpeg(header,3,2,3));assert.ok(!safeJpeg(header,2,3,3));
  assert.ok(!safeJpeg(Uint8Array.from([255,216,255,225,0,2,...header.slice(2)]),3,2,3));
});
