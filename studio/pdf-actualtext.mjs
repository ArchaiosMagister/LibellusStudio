// Semantic marked content is an explicit PDF replacement, not inferred from
// the DOCX or from the appearance of an accent. Preserve every raw text item
// and its geometry so the Word audit still detects clipping and corruption.
export function semanticTextItems(items){
  const output=[],warnings=[];
  let depth=0,group=null,replaced=0;
  const malformed=()=>{if(!warnings.length)warnings.push("El PDF contiene texto semántico incompleto o mal delimitado.");};
  function finish(){
    const first=group.indices.find(i=>output[i].rawStr.trim()&&Array.isArray(output[i].transform)&&output[i].transform.every(Number.isFinite));
    const valid=group.value.length<=100000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ufffd]/u.test(group.value);
    if(!valid||(first===undefined&&group.value.length)){
      malformed();group=null;return;
    }
    if(first!==undefined){
      for(const i of group.indices)output[i].str=i===first?group.value:"";
      replaced++;
    }
    group=null;
  }
  for(const item of items){
    if(item.type==="beginMarkedContent"||item.type==="beginMarkedContentProps"){
      depth++;
      // The outermost ActualText replaces the entire marked sequence,
      // including any nested spans; never count nested text twice.
      if(!group&&typeof item.actualText==="string")group={depth,value:item.actualText,indices:[]};
      continue;
    }
    if(item.type==="endMarkedContent"){
      if(!depth){malformed();continue;}
      if(group&&group.depth===depth)finish();
      depth--;continue;
    }
    if(typeof item.str!=="string")continue;
    const i=output.length;
    output.push(group?{...item,rawStr:item.str}:item);
    if(group)group.indices.push(i);
  }
  // An unclosed span must not hide missing glyphs: keep the original items.
  if(group||depth)malformed();
  return {items:output,warnings,replaced};
}
