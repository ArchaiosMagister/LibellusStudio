import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';

// Separate page; leave all existing document, update and annotation regressions intact.
export async function testStudioGlass({browser,url,file,name}){
 const context=await browser.newContext({viewport:{width:820,height:1180},colorScheme:'dark'});
 const page=await context.newPage(),errors=[];page.on('pageerror',err=>errors.push(err.message));
 try{
  await page.goto(url);await page.waitForFunction(()=>document.documentElement.dataset.studioStyle==='classic');
  const picker=page.locator('#glassStyle');
  assert.equal(await picker.inputValue(),'classic');
  assert.equal(await page.locator('[data-schola-optics-canvas]').count(),0);
  assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>e.name.endsWith('/glass/engine.js'))),false);
  if(name==='Chromium'){
   await page.waitForFunction(()=>!!navigator.serviceWorker.controller&&document.querySelector('#offlineStatus').textContent.includes('todos los recursos guardados'),{},{timeout:120000});
   await context.setOffline(true);
  }
  await picker.selectOption('glass');
  await page.waitForFunction(()=>['webgl','fallback'].includes(document.documentElement.dataset.studioOptics),{},{timeout:30000});
  if(name==='Chromium')assert.equal(await page.locator('html').getAttribute('data-studio-optics'),'webgl');
  const optical=await page.locator('html').getAttribute('data-studio-optics')==='webgl';
  if(optical){
   await page.waitForFunction(()=>document.querySelector('#theme').dataset.scholaOpticsReady==='surface');
   const pixels=await page.locator('#theme > canvas').evaluate(canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===3&&v>12));
   assert.ok(pixels);
  }
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'glass header at 320px');
  await page.locator('#accent').selectOption('blue');
  await page.locator('#theme').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  await page.setViewportSize({width:820,height:1180});
  // Check an existing native radio group: the hidden select must remain
  // authoritative and keyboard navigation must update aria-checked.
  await page.locator('[data-tool="split"]').click();
  await page.locator('#files').setInputFiles(file);
  await page.waitForFunction(()=>!document.querySelector('#splitMode').disabled&&document.querySelectorAll('.page-card').length===3,{},{timeout:60000});
  await page.locator('[data-segments="splitMode"]').scrollIntoViewIfNeeded();
  const group=page.locator('[data-segments="splitMode"]');
  if(optical){
   await page.waitForFunction(()=>document.querySelector('[data-segments="splitMode"]').dataset.scholaOpticsReady==='tabs');
  }
  const button=group.locator('button[role="radio"]').nth(1);
  await button.click();
  const selected=await button.getAttribute('data-value');
  assert.equal(await page.locator('#splitMode').inputValue(),selected);
  assert.equal(await button.getAttribute('aria-checked'),'true');
  await button.press('ArrowRight');
  const next=group.locator('button[role="radio"][aria-checked="true"]');
  assert.equal(await next.count(),1);
  assert.equal(await page.locator('#splitMode').inputValue(),await next.getAttribute('data-value'));
  await page.locator('#homeButton').click();
  await page.locator('[data-tool="organize"]').click();
  await page.waitForFunction(()=>!document.querySelector('#exportAll').disabled&&document.querySelectorAll('.page-card').length===3,{},{timeout:60000});
  assert.equal(await page.locator('.page-card [data-schola-optics-canvas],#annotationStage [data-schola-optics-canvas]').count(),0);
  await page.locator('#exportAll').click();
  await page.waitForFunction(()=>!document.querySelector('#exportAll').disabled&&document.querySelectorAll('#downloads a[download]').length===1,{},{timeout:60000});
  const result=await page.locator('#downloads a[download]').first().evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())));
  assert.equal((await PDFDocument.load(Uint8Array.from(result))).getPageCount(),3);
  assert.equal(await page.locator('.page-card').count(),3);
  await picker.selectOption('classic');
  assert.equal(await page.locator('[data-schola-glass-active]').count(),0);
  await picker.selectOption('glass');
  // Wait for the browser to propagate the emulated accessibility setting,
  // not just for zero canvases (also true while mounting asynchronously).
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches&&document.querySelectorAll('[data-schola-optics-canvas]').length===0);
  await picker.selectOption('auto');
  await page.waitForFunction(()=>document.documentElement.dataset.studioStyleChoice==='auto'&&document.documentElement.dataset.studioStyle==='classic');
  assert.equal(await page.locator('[data-schola-glass-active]').count(),0);
  // A real preference change must re-enable the requested automatic style.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches&&document.documentElement.dataset.studioStyle==='glass');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>document.documentElement.dataset.studioStyle==='classic'&&document.querySelectorAll('[data-schola-glass-active]').length===0);
  await picker.selectOption('classic');
  assert.equal(await page.locator('.page-card').count(),3);
  assert.deepEqual(errors,[]);
  console.log(name+': Studio Cristal, preferencia, píxeles, documento intacto y exportación PDF correctos.');
 }finally{await context.close();}
}
