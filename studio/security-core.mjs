export const MAX_SECURITY_BYTES=64*1024*1024;
export const QPDF_VERSION="12.4.3";
export function passwordOK(password,confirmation){
  if(typeof password!=="string"||password!==confirmation)throw Error("Las contraseñas no coinciden.");
  if([...password].length<12||new TextEncoder().encode(password).length>127||/[\u0000-\u001f\u007f]/.test(password)||!password.trim())throw Error("Usa una contraseña de 12 caracteres como mínimo y 127 bytes como máximo, sin caracteres de control.");
  // Avoid a lone surrogate being silently replaced by the encoder.
  if(new TextDecoder().decode(new TextEncoder().encode(password))!==password)throw Error("La contraseña contiene caracteres Unicode no válidos.");
  return password;
}
export function checkSecurityBytes(bytes){
  if(!(bytes instanceof Uint8Array)||bytes.length<8||bytes.length>MAX_SECURITY_BYTES||new TextDecoder().decode(bytes.subarray(0,5))!=="%PDF-")throw Error("PDF no válido o mayor de 64 MiB.");
  return bytes;
}
export function randomOwner(){
  if(!globalThis.crypto?.getRandomValues)throw Error("No hay generador criptográfico seguro.");
  return Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
}
