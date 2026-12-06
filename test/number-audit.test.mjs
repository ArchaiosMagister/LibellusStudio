import test from "node:test";
import assert from "node:assert/strict";
import {footerNumber,inspectLogical,summarizeNumbering} from "../src/number-audit.mjs";
const frag=(text,x,y,width=.04)=>({text,x,y,left:x-width/2,right:x+width/2});
const body=(x=.5)=>frag("Texto del documento sin numeracion",x,.4,.25);
const full=[0,0,1,1];
test("formatos habituales y rechazo de números dentro de frases",()=>{
  for(const [s,n,total] of [["9 | 12",9,12],["9/12",9,12],["Página 9 de 12",9,12],["Pàgina 9",9,null],["- 9 -",9,null],["ix",9,null],["12",12,null]]){
    assert.deepEqual(footerNumber(s),{value:n,total});
  }
  for(const s of ["Ejercicio 9","2019-2020","12 | 9","IIII","CAPITULO IX","Texto 9 | 12"])assert.equal(footerNumber(s),null);
});
test("pies, cabeceras, texto partido y páginas dobles",()=>{
  assert.equal(inspectLogical([body(),frag("9 | 12",.5,.94)],full).status,"present");
  assert.equal(inspectLogical([body(),frag("IV",.85,.06)],full).status,"present");
  const parts=[body(.25),body(.75),frag("9",.22,.94,.018),frag("|",.25,.94,.008),frag("12",.28,.94,.023)];
  const left=inspectLogical(parts,[0,0,.5,1]),right=inspectLogical(parts,[.5,0,1,1]);
  assert.equal(left.status,"present");assert.equal(right.status,"absent");
  assert.deepEqual(left.candidates.map(c=>[c.value,c.total]),[[9,12]]);
});
test("texto sin pie, escaneo, blanco y numeración parcial",()=>{
  assert.equal(inspectLogical([body(),frag("123",.5,.5)],full).status,"absent");
  assert.equal(inspectLogical([],full).status,"unknown");
  assert.equal(inspectLogical(null,full).status,"unknown");
  const pages=[inspectLogical([body()],full),inspectLogical([body(),frag("2",.5,.95)],full),inspectLogical([body(),frag("3",.5,.95)],full)];
  assert.deepEqual(summarizeNumbering(pages),{total:3,present:2,absent:1,unknown:0,sequential:true,status:"present"});
  assert.equal(summarizeNumbering([pages[0],{status:"unknown"}]).status,"unknown");
  assert.equal(summarizeNumbering([pages[0]]).status,"absent");
});
