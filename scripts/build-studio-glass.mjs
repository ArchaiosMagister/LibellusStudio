import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import assert from 'node:assert/strict';

// Copia y verificación exacta del proveedor. Node elimina únicamente la
// sintaxis TypeScript: no se reescriben los shaders, ni la óptica, ni los muelles.
export async function buildStudioGlass(out,root){
  const source=join(root,'vendor/liquid-glass');
  const target=join(out,'glass');
  const lock=JSON.parse(await readFile(join(source,'upstream.json'),'utf8'));
  await mkdir(target,{recursive:true});
  const modules=new Set(lock.files.filter(e=>e.name.endsWith('.ts')).map(e=>e.name.slice(0,-3)));
  for(const entry of lock.files){
    const data=await readFile(join(source,entry.name));
    const blob=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
    assert.equal(blob,entry.gitBlob,'Fuente Liquid Glass alterada: '+entry.name);
    if(entry.name.endsWith('.ts')){
      // Only resolve local static ESM specifiers to their compiled extension.
      // Original source bytes and all shader/physics constants stay untouched.
      const sourceText=data.toString('utf8');
      // Node's transformer discards comments. Keep the original copyright
      // banner in the distributed JavaScript, in particular Distortion Waves.
      const banner=sourceText.match(/^(?:(?:\/\/[^\n]*\n)|(?:[ \t]*\n))+/)?.[0]??'';
      const js=stripTypeScriptTypes(sourceText,{mode:'transform'})
        .replace(/^(import\s+[^\n;]+?\s+from\s+['"])(\.\/([^'"\n]+))(['"])/gm,
          (_all,head,spec,name,quote)=>{
            assert.ok(modules.has(name),'Importación Liquid Glass no fijada: '+name);
            return head+spec+'.js'+quote;
          });
      await writeFile(join(target,entry.name.replace(/\.ts$/,'.js')),banner+js);
    }else if(entry.name==='LICENSE'){
      await writeFile(join(target,'LICENSE.txt'),data);
    }
  }
  await writeFile(join(target,'upstream.json'),JSON.stringify(lock,null,2)+'\n');
}
