// Colour preferences are independent of documents and printing settings.
export const PRESETS=Object.freeze({green:"#2f654c",red:"#bb2835",blue:"#285da7",purple:"#7448a6",ochre:"#94611d",teal:"#147c80",slate:"#596573"});
export const DEFAULT_ACCENT="green";
export function validHex(hex){return typeof hex==="string"&&/^#[0-9a-f]{6}$/i.test(hex);}
export function normalizeAccent(value,custom){
  const key=Object.hasOwn(PRESETS,value)||value==="custom"?value:DEFAULT_ACCENT;
  return {key,custom:validHex(custom)?custom.toLowerCase():PRESETS.red};
}
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hex=values=>"#"+values.map(n=>Math.max(0,Math.min(255,Math.round(n))).toString(16).padStart(2,"0")).join("");
function mix(a,b,t){return hex(rgb(a).map((v,i)=>v+(rgb(b)[i]-v)*t));}
function luminance(c){
  return rgb(c).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
}
export function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function accentPalette(key,custom,dark=false){
  const choice=normalizeAccent(key,custom),base=choice.key==="custom"?choice.custom:PRESETS[choice.key];
  const surface=dark?"#000000":"#ffffff",background=dark?"#000000":"#f4f4ef",target=dark?"#ffffff":"#000000";
  let accent=base,soft=dark?surface:mix(surface,accent,.10);
  // Maintain 4.5:1 for normal-sized links, active tabs and button text.
  for(let i=0;i<=100;i++){
    accent=mix(base,target,i/100);
    soft=dark?surface:mix(surface,accent,.10);
    if([surface,background,soft].every(c=>contrast(accent,c)>=4.5))break;
  }
  const button=contrast(accent,"#ffffff")>=contrast(accent,"#000000")?"#ffffff":"#000000";
  return {accent,soft,button,base};
}
