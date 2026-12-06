import test from "node:test";
import assert from "node:assert/strict";
import {PRESETS,normalizeAccent,accentPalette,contrast} from "../src/accent.mjs";
test("normaliza opciones inválidas y conserva la selección personalizada",()=>{
  assert.deepEqual(normalizeAccent("invalid","bad"),{key:"green",custom:PRESETS.red});
  assert.deepEqual(normalizeAccent("custom","#ABCDEF"),{key:"custom",custom:"#abcdef"});
  assert.equal(normalizeAccent("__proto__").key,"green");
});
test("contraste suficiente de todos los acentos, incluso colores extremos",()=>{
  const keys=[...Object.keys(PRESETS),"custom"];
  for(const key of keys)for(const dark of [false,true])for(const custom of ["#000000","#ffffff","#ffff00","#ff0000","#00ff00","#0000ff","#777777","#e9e9e9","#222222"]){
    const p=accentPalette(key,custom,dark);
    if(dark)assert.equal(p.soft,"#000000");
    for(const bg of [p.soft,dark?"#000000":"#ffffff",dark?"#000000":"#f4f4ef",p.button])assert.ok(contrast(p.accent,bg)>=4.5,JSON.stringify({key,custom,dark,p,bg}));
  }
});
