// Conservative text-based analysis, independent of PDF.js and the DOM.
function roman(s){
  if(!/^(?=[MDCLXVI]+$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/i.test(s))return null;
  const n={I:1,V:5,X:10,L:50,C:100,D:500,M:1000},a=[...s.toUpperCase()].map(c=>n[c]);
  return a.reduce((sum,v,i)=>sum+(v<(a[i+1]||0)?-v:v),0);
}
export function footerNumber(text){
  let s=String(text).normalize("NFKC").trim().replace(/\s+/g," ").replace(/^[–—-]\s*|\s*[–—-]$/g,"").trim();
  const m=s.match(/^(?:(?:p(?:[áa]g(?:ina)?|age)?\.?|pàgina|seite)\s*)?(\d{1,5}|[IVXLCDM]{1,12})(?:\s*(?:\||\/|de|of|von)\s*(\d{1,5}))?$/i);
  if(!m)return null;
  const value=/^\d+$/.test(m[1])?Number(m[1]):roman(m[1]);
  if(!Number.isInteger(value)||value<0)return null;
  const total=m[2]===undefined?null:Number(m[2]);
  if(total!==null&&(total<1||value>total))return null;
  return {value,total};
}
// Fragments are normalized in the displayed PDF face, y=0 at the top.
// Each selected logical page is inspected independently, including 2-up PDFs.
export function inspectLogical(fragments,visual){
  if(!Array.isArray(fragments))return {status:"unknown",candidates:[]};
  const [l,b,r,t]=visual,w=r-l,h=t-b,top=1-t;
  if(!(w>0&&h>0))return {status:"unknown",candidates:[]};
  const local=fragments.filter(p=>p.text.trim()&&p.x>=l&&p.x<r&&p.y>=top&&p.y<=top+h).map(p=>({...p,x:(p.x-l)/w,y:(p.y-top)/h,left:(p.left-l)/w,right:(p.right-l)/w}));
  const body=local.filter(p=>p.y>.13&&p.y<.85).map(p=>p.text).join(" ");
  const enough=(body.match(/\p{L}/gu)||[]).length>=12;
  const margin=local.filter(p=>p.y<=.13||p.y>=.85).sort((a,b)=>a.y-b.y||a.left-b.left);
  const rows=[];
  for(const p of margin){
    let row=rows.find(q=>Math.abs(q.y-p.y)<=.007);
    if(!row){row={y:p.y,parts:[]};rows.push(row);}
    row.parts.push(p);
  }
  const candidates=[];
  function add(text,x,y){
    const value=footerNumber(text);
    if(value)candidates.push({...value,text,x,y});
  }
  for(const row of rows){
    const groups=[];
    for(const p of row.parts.sort((a,b)=>a.left-b.left)){
      const g=groups.at(-1);
      if(g&&p.left-g.right<=.04){g.parts.push(p);g.right=Math.max(g.right,p.right);}
      else groups.push({parts:[p],left:p.left,right:p.right});
    }
    for(const g of groups){
      const combined=g.parts.map(p=>p.text).join(" ");
      const value=footerNumber(combined);
      if(value)add(combined,(g.left+g.right)/2,row.y);
      else {
        // A standalone numeral near a separate running title is still a possible folio.
        for(const p of g.parts)add(p.text,p.x,p.y);
      }
    }
  }
  return {status:candidates.length?"present":enough?"absent":"unknown",candidates};
}
export function summarizeNumbering(pages){
  const present=pages.filter(p=>p.status==="present").length,absent=pages.filter(p=>p.status==="absent").length,unknown=pages.length-present-absent;
  let sequential=false;
  // Compare logical order, allowing an unnumbered cover, missed pages and an offset.
  const offsets=new Map();
  for(const [i,p] of pages.entries()){
    for(const offset of new Set((p.candidates||[]).map(c=>c.value-i)))offsets.set(offset,(offsets.get(offset)||0)+1);
  }
  sequential=[...offsets.values()].some(n=>n>=2);
  return {total:pages.length,present,absent,unknown,sequential,status:present?"present":absent&&!unknown?"absent":"unknown"};
}
