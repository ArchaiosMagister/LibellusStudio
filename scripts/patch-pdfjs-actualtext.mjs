// Narrow, build-time backport for the pinned PDF.js version. The original
// Libellus build and ordinary PDF rendering are untouched. Only callers of
// getTextContent({includeMarkedContent:true}) receive the extra property.
// See upstream PDF.js issue #12237 and ISO 32000-1 14.9.4.
export const ACTUALTEXT_PATCH="libellus-actualtext-v1";
export function patchActualText(worker,version){
  if(version!=="5.4.624")throw Error("Review the ActualText compatibility patch before changing PDF.js.");
  const marker='type: "beginMarkedContentProps",',parts=worker.split(marker);
  if(parts.length!==2||!worker.includes("function stringToPDFString("))throw Error("Unexpected PDF.js worker: ActualText patch anchor not unique.");
  const nearby=parts[0].slice(-1500);
  if(!nearby.includes('args[1].get("MCID")')||!nearby.includes("args[1] instanceof Dict"))throw Error("Unexpected PDF.js marked-content implementation.");
  return parts[0]+marker+"\n                // "+ACTUALTEXT_PATCH+"\n                actualText: (() => {\n                  let properties = args[1];\n                  if (properties instanceof Name) {\n                    const map = resources.get(\"Properties\");\n                    properties = map instanceof Dict ? map.get(properties.name) : null;\n                  }\n                  const value = properties instanceof Dict ? properties.get(\"ActualText\") : null;\n                  return typeof value === \"string\" ? stringToPDFString(value) : null;\n                })(),"+parts[1];
}
