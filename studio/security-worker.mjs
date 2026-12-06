// One operation per worker, one virtual filesystem per qpdf invocation.
// No network destinations, logs or password storage; only local WASM resources.
import createQPDF from "./vendor/qpdf/qpdf.mjs";
import {checkSecurityBytes,passwordOK,randomOwner,QPDF_VERSION} from "./security-core.mjs";
class VerificationError extends Error{constructor(stage,code){super(stage+(Number.isInteger(code)?" (estado "+code+")":""));}}
async function run(bytes,args,output=false,stage="motor") {
  const stdout=[];
  let m;try{m=await createQPDF({noInitialRun:true,thisProgram:"qpdf",locateFile:p=>new URL("./vendor/qpdf/"+p,import.meta.url).href,print:s=>stdout.push(String(s)),printErr:()=>{}});}catch{throw new VerificationError("Inicialización "+stage);}
  if(bytes)m.FS.writeFile("/input.pdf",bytes);
  let code;
  try{code=m.callMain(args);}catch(e){if(typeof e?.status!=="number")throw new VerificationError("Ejecución "+stage);code=e.status;}
  if(!Number.isInteger(code))throw new VerificationError("Estado "+stage);
  let data;
  if(output&&code===0)data=new Uint8Array(m.FS.readFile("/output.pdf"));
  return {code,stdout:stdout.join("\n"),data};
}
async function protect(bytes,password){
  passwordOK(password,password);checkSecurityBytes(bytes);
  const version=await run(null,["--version"],false,"versión");
  if(version.code!==0||!version.stdout.split(/\r?\n/).some(line=>line.trim().endsWith(" version "+QPDF_VERSION)))throw new VerificationError("Versión",version.code);
  const owner=randomOwner(),r=await run(bytes,["--encrypt","--user-password="+password,"--owner-password="+owner,"--bits=256","--","/input.pdf","/output.pdf"],true,"cifrado");
  if(r.code!==0||!r.data)throw new VerificationError("Cifrado",r.code);
  const encrypted=checkSecurityBytes(r.data);
  const locked=await run(encrypted,["--requires-password","/input.pdf"],false,"contraseña requerida");
  if(locked.code!==0)throw new VerificationError("Contraseña requerida",locked.code);
  const correct=await run(encrypted,["--password="+password,"--requires-password","/input.pdf"],false,"contraseña correcta");
  if(correct.code!==3)throw new VerificationError("Contraseña correcta",correct.code);
  const details=await run(encrypted,["--password="+password,"--show-encryption","/input.pdf"],false,"AES-256 R6");
  if(details.code!==0||!/(^|\n)R = 6(?:\n|$)/.test(details.stdout)||!/(?:AESv3|AES-256)/i.test(details.stdout))throw new VerificationError("AES-256 R6",details.code);
  return encrypted;
}
self.onmessage=async e=>{
  let bytes;
  try{
    if(e.data?.kind!=="protect")throw Error("Operación de seguridad no reconocida.");
    bytes=new Uint8Array(e.data.bytes);
    const result=await protect(bytes,e.data.password);
    self.postMessage({ok:true,bytes:result.buffer},[result.buffer]);
  }catch(error){
    // Only controlled stage labels and numeric status; never native diagnostics.
    const stage=error instanceof VerificationError?" · "+error.message:"";
    self.postMessage({ok:false,error:"No se pudo generar y verificar un PDF cifrado AES-256"+stage+". No se ha exportado una copia sin protección."});
  }finally{if(bytes)bytes.fill(0);}
};
