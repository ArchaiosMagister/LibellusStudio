import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {PDFDocument} from 'pdf-lib';

// Separate page; leave all existing document, update and annotation regressions intact.
export async function testStudioGlass({browser,url,file,name}){
 const context=await browser.newContext({viewport:{width:820,height:1180},colorScheme:'dark'});
 const page=await context.newPage(),errors=[];page.on('pageerror',err=>errors.push(err.message));
 await mkdir('.qa-studio/ui',{recursive:true});
 const capture=async label=>{
  assert.equal(await page.locator('html').getAttribute('data-studio-style'),'glass');
  await page.screenshot({path:'.qa-studio/ui/'+name+'-cristal-'+label+'.png',animations:'disabled'});
 };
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
  const ink=await page.locator('#theme').evaluate(n=>({ink:getComputedStyle(n).color,fill:getComputedStyle(n).backgroundColor}));
  await page.mouse.move(1,1);
  // A real initial arrival: compare card and label geometry with Classic
  // while all three contours are held in mid-flight.
  const cards=page.locator('#home button.tool[data-tool]');
  const originalCards=await cards.evaluateAll(nodes=>nodes.filter(n=>!n.hidden&&n.getClientRects().length).map(n=>{
   const r=n.getBoundingClientRect(),t=n.querySelector('strong').getBoundingClientRect(),s=getComputedStyle(n);
   return {id:n.dataset.tool,label:n.querySelector('strong').textContent,w:r.width,h:r.height,titleX:t.x-r.x,titleY:t.y-r.y,titleW:t.width,titleH:t.height,transform:s.transform,opacity:s.opacity};
  }));
  await page.evaluate(()=>{
   const cards=[...document.querySelectorAll('#home button.tool[data-tool]')],seen=new WeakSet();window.__cardAudit=[];
   const read=()=>{
    for(const card of cards){
     const clip=card.querySelector(':scope > [data-studio-card-arrival-clip]'),ring=clip?.firstElementChild,a=ring?.getAnimations()[0];
     if(!a||seen.has(a))continue;
     seen.add(a);a.pause();a.currentTime=Number(a.effect.getTiming().delay)+180;
     const r=card.getBoundingClientRect(),t=card.querySelector('strong').getBoundingClientRect(),s=getComputedStyle(card);
     window.__cardAudit.push({id:card.dataset.tool,label:card.querySelector('strong').textContent,w:r.width,h:r.height,titleX:t.x-r.x,titleY:t.y-r.y,titleW:t.width,titleH:t.height,transform:s.transform,opacity:s.opacity,delay:a.effect.getTiming().delay,duration:a.effect.getTiming().duration,clip:clip.inert&&clip.getAttribute('aria-hidden')==='true'&&getComputedStyle(clip).pointerEvents==='none'&&getComputedStyle(clip).contain.includes('paint'),ringOpacity:Number(getComputedStyle(ring).opacity),ringTransform:getComputedStyle(ring).transform,hostAnimations:card.getAnimations().filter(animation=>animation.effect?.getKeyframes().some(frame=>['transform','translate','scale','opacity'].some(key=>key in frame))).length,canvas:!!card.querySelector('[data-schola-optics-canvas]')});
    }
   };
   const observer=new MutationObserver(read);for(const card of cards)observer.observe(card,{childList:true});
   window.__stopCardAudit=()=>observer.disconnect();
  });
  await picker.selectOption('glass');
  await page.waitForFunction(()=>window.__cardAudit.length===3);
  const arrivals=await page.evaluate(()=>window.__cardAudit);
  assert.deepEqual(arrivals.map(x=>x.delay).sort((a,b)=>a-b),[0,55,110]);
  for(const arrival of arrivals){
   const {delay,duration,clip,ringOpacity,ringTransform,hostAnimations,canvas,...geometry}=arrival,original=originalCards.find(x=>x.id===geometry.id);
   assert.equal(duration,520);assert.ok(clip&&ringOpacity>.1&&ringTransform!=='none'&&!canvas&&hostAnimations===0,JSON.stringify(arrival));
   assert.equal(geometry.label,original.label);assert.equal(geometry.transform,original.transform);assert.equal(geometry.opacity,original.opacity);
   for(const k of ['w','h','titleX','titleY','titleW','titleH'])assert.ok(Math.abs(geometry[k]-original[k])<.75,k+' '+JSON.stringify({geometry,original}));
  }
  await page.screenshot({path:'.qa-studio/ui/'+name+'-cristal-card-arrival.png',animations:'allow'});
  // Focusing the genuine tool cancels its decoration without invoking it.
  const firstArrival=cards.filter({has:page.locator('[data-studio-card-arrival-clip]')}).first();
  const firstId=await firstArrival.getAttribute('data-tool');
  await firstArrival.focus();
  const focused=page.locator('#home button.tool[data-tool="'+firstId+'"]');
  assert.equal(await focused.evaluate(n=>n===document.activeElement),true);
  assert.equal(await focused.locator('[data-studio-card-arrival-clip]').count(),0);
  assert.equal(await page.locator('#home').isVisible(),true);
  await page.evaluate(()=>{
   window.__stopCardAudit();delete window.__stopCardAudit;delete window.__cardAudit;
   for(const ring of document.querySelectorAll('[data-studio-card-arrival-ring]'))ring.getAnimations()[0]?.play();
   document.activeElement?.blur();
  });
  await page.waitForFunction(()=>!document.querySelector('[data-studio-card-arrival-clip],[data-studio-card-arrival-static]'));
  await page.waitForFunction(()=>['webgl','fallback'].includes(document.documentElement.dataset.studioOptics),{},{timeout:30000});
  assert.deepEqual(await page.locator('#theme').evaluate(n=>({ink:getComputedStyle(n).color,fill:getComputedStyle(n).backgroundColor})),ink);
  assert.match(await page.locator('#home .tool').first().evaluate(n=>getComputedStyle(n).boxShadow),/inset/);
  // Inspect the painted directional inset, not only its CSS variables.
  const card=cards.first();
  await card.scrollIntoViewIfNeeded();
  await page.mouse.move(1,1);
  const cardState=()=>card.evaluate(n=>{
   const r=n.getBoundingClientRect(),t=n.querySelector('strong').getBoundingClientRect(),s=getComputedStyle(n);
   return {rect:[r.x,r.y,r.width,r.height],label:[t.x-r.x,t.y-r.y,t.width,t.height],light:[parseFloat(n.style.getPropertyValue('--studio-card-light-x')),parseFloat(n.style.getPropertyValue('--studio-card-light-y'))],transform:s.transform,scale:s.scale,opacity:s.opacity,shadow:s.boxShadow,glint:n.hasAttribute('data-studio-card-glint')};
  });
  const baseCard=await cardState(),[cx,cy,cw,ch]=baseCard.rect;
  assert.ok(cw>40&&ch>40&&!baseCard.glint);
  const settleLight=()=>page.waitForFunction(()=>{
   const n=document.querySelector('[data-studio-card-glint]');if(!n)return false;
   const first=getComputedStyle(n).boxShadow.replace(/^rgba?\([^)]*\)\s*/,'').replace(/\s*rgba?\([^)]*\)/g,'').split(',')[0];
   const v=[...first.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map(m=>Number(m[1]));
   return v.length>=4&&Math.abs(v[0]-parseFloat(n.style.getPropertyValue('--studio-card-light-x')))<.35&&Math.abs(v[1]-parseFloat(n.style.getPropertyValue('--studio-card-light-y')))<.35;
  });
  await page.mouse.move(cx+8,cy+8);
  await page.waitForFunction(()=>parseFloat(document.querySelector('[data-studio-card-glint]')?.style.getPropertyValue('--studio-card-light-x'))>2);
  await settleLight();const left=await cardState();
  await page.mouse.move(cx+cw-8,cy+ch-8);
  await page.waitForFunction(()=>parseFloat(document.querySelector('[data-studio-card-glint]')?.style.getPropertyValue('--studio-card-light-x'))<-2);
  await settleLight();const right=await cardState();
  assert.ok(left.glint&&right.glint&&left.light[0]>2&&right.light[0]<-2&&left.light[1]>1&&right.light[1]<-1,JSON.stringify({left,right}));
  assert.notEqual(left.shadow,right.shadow);
  for(const current of [left,right]){
   assert.equal(current.transform,'none');assert.equal(current.scale,'none');assert.equal(current.opacity,baseCard.opacity);
   for(const k of ['rect','label'])assert.ok(current[k].every((v,i)=>Math.abs(v-baseCard[k][i])<.75),k+' '+JSON.stringify({current,baseCard}));
  }
  await capture('card-rim-light');
  await page.mouse.move(1,1);
  await page.waitForFunction(()=>!document.querySelector('[data-studio-card-glint]'));
  assert.ok((await cardState()).light.every(Number.isNaN));
  // Emulate touch pointer cancellation without invoking the tool or
  // changing any document. The genuine mouse interaction above is separate.
  await card.dispatchEvent('pointerdown',{pointerType:'touch',isPrimary:true,pointerId:31,button:0,clientX:cx+8,clientY:cy+8,bubbles:true});
  await page.waitForFunction(()=>!!document.querySelector('[data-studio-card-glint]'));
  await card.dispatchEvent('pointercancel',{pointerType:'touch',isPrimary:true,pointerId:31,button:0,clientX:cx+8,clientY:cy+8,bubbles:true});
  await page.waitForFunction(()=>!document.querySelector('[data-studio-card-glint]'));
  assert.equal(await page.locator('#home').isVisible(),true);
  // Reduced motion still leaves the native tool active but does not track it.
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  await page.mouse.move(cx+8,cy+8);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  assert.equal(await page.locator('[data-studio-card-glint]').count(),0);
  await page.mouse.move(1,1);await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);
  assert.equal(await page.locator('#accent').evaluate(n=>getComputedStyle(n).appearance),'none');
  await page.locator('#search').fill('Dividir');
  assert.equal(await page.locator('[data-tool="split"]').isVisible(),true);
  assert.equal(await page.locator('[data-tool="organize"]').isVisible(),false);
  // Focus deliberately suspends the GPU. Its resume on focusout is scheduled
  // on the next animation frame, not synchronously inside HTMLElement.blur().
  await page.waitForFunction(()=>document.activeElement?.id==='search'&&document.documentElement.dataset.studioOptics==='suspended'&&!document.querySelector('[data-schola-optics-canvas]'));
  // Field reflection may stay CSS-only while search deliberately suspends GPU.
  const search=page.locator('#search');
  const snapshotField=()=>search.evaluate(n=>({w:n.offsetWidth,h:n.offsetHeight,arrow:getComputedStyle(n).backgroundImage,shadow:getComputedStyle(n).boxShadow,value:n.value,focused:n===document.activeElement}));
  const before=await snapshotField(),fieldBox=await search.boundingBox();assert.ok(fieldBox&&fieldBox.width>12&&fieldBox.height>8);
  assert.ok(await search.evaluate(n=>!getComputedStyle(n).transitionProperty.split(',').map(s=>s.trim()).some(s=>s==='all'||s==='box-shadow')));
  const pointer=async(type,x,y,pointerType='mouse')=>search.dispatchEvent(type,{pointerType,isPrimary:true,pointerId:7,button:0,clientX:x,clientY:y,bubbles:true});
  const fieldLeft=fieldBox.x+4,fieldRight=fieldBox.x+fieldBox.width-4,fieldY=fieldBox.y+fieldBox.height/2;
  await pointer('pointermove',fieldLeft,fieldY);
  await page.waitForFunction(()=>parseFloat(document.querySelector('#search').style.getPropertyValue('--studio-field-light-x'))>2);
  const lit=await snapshotField();assert.notEqual(lit.shadow,before.shadow);assert.deepEqual({...lit,shadow:before.shadow},before);
  await pointer('pointermove',fieldRight,fieldY);
  await page.waitForFunction(()=>parseFloat(document.querySelector('#search').style.getPropertyValue('--studio-field-light-x'))< -2);
  assert.notEqual((await snapshotField()).shadow,lit.shadow);
  await pointer('pointerout',fieldRight,fieldY);
  await page.waitForFunction(()=>!document.querySelector('[data-studio-field-glint]'));
  assert.deepEqual(await snapshotField(),before);
  await pointer('pointerdown',fieldLeft,fieldY,'touch');
  await page.waitForFunction(()=>document.querySelector('#search').hasAttribute('data-studio-field-glint'));
  await pointer('pointercancel',fieldLeft,fieldY,'touch');
  await page.waitForFunction(()=>!document.querySelector('[data-studio-field-glint]'));
  assert.equal(await search.inputValue(),'Dividir');assert.equal(await page.locator('[data-schola-optics-canvas]').count(),0);
  await search.fill('');await search.blur();
  await page.waitForFunction(engine=>document.activeElement?.id!=='search'&&(engine==='Chromium'?document.documentElement.dataset.studioOptics==='webgl':['webgl','fallback'].includes(document.documentElement.dataset.studioOptics)),name,{timeout:30000});
  if(name==='Chromium')assert.equal(await page.locator('html').getAttribute('data-studio-optics'),'webgl');
  const optical=await page.locator('html').getAttribute('data-studio-optics')==='webgl';
  if(optical){
   await page.waitForFunction(()=>document.querySelector('#theme').dataset.scholaOpticsReady==='surface');
   const pixels=await page.locator('#theme > canvas').evaluate(canvas=>canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some((v,i)=>i%4===3&&v>12));
   assert.ok(pixels);

   // The theme guard is synchronous even before MutationObserver or rAF.
   const staleHidden=await page.locator('#theme > canvas').evaluate(canvas=>{
     const root=document.documentElement,previous=root.dataset.theme;
     root.dataset.theme=previous==='light'?'dark':'light';
     const hidden=getComputedStyle(canvas).visibility==='hidden';
     root.dataset.theme=previous;return hidden;
   });
   assert.equal(staleHidden,true);
   // Home-only GlassCard lens: real shader, native tool labels, no document data.
   await page.waitForFunction(()=>[...document.querySelectorAll('#home .tool > canvas[data-schola-optics-canvas]')].some(c=>c.parentElement.dataset.scholaOpticsReady==='surface'&&c.width>2&&c.height>2&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((v,i)=>i%4===3&&v>12)),null,{timeout:20000});
   assert.ok(await page.locator('#home .tool[data-schola-optics-ready="surface"]').count()<=2);
   assert.equal(await page.locator('#home .tool').first().getByText('Organizar y unir',{exact:true}).count(),1);
  }
  // Test actual mounted descriptor without invoking any document command.
  const nativePressAudit=await page.evaluate(async path=>{
   const {mountGlassSurface}=await import(path),api=await import(path.replace('surface.js','engine.js'));
   const button=document.createElement('button');button.type='button';button.textContent='Óptica';
   Object.assign(button.style,{position:'fixed',left:'60px',top:'60px',width:'44px',height:'44px',zIndex:'9999'});
   document.body.append(button);let view,wakes=0,clicks=0;
   button.addEventListener('click',()=>clicks++);
   const engine={resolveColor:()=>[245,245,245,1],add:v=>{view=v;},remove(){},wake(){wakes++;},light(){}};
   const session=mountGlassSurface(button,'button',engine,api,{drawDom(){},drawAround(){}},{captureRoot:button,theme:()=> 'light',touchFeedback:true});
   if(!session)throw Error('native press surface not mounted');
   const event=(target,type,id,extra={})=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'mouse',pointerId:id,isPrimary:true,button:0,buttons:1,...extra}));
   const settle=()=>{for(let i=0;i<120;i++)view.step(1/60,false);};
   try{
    view.visible=true;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const initial=view.lens(true),rect=button.getBoundingClientRect(),before=wakes;
    for(let i=0;i<30;i++)event(window,'pointerup',i,{buttons:0});
    event(button,'pointerdown',1,{button:2});event(button,'pointerdown',2,{isPrimary:false});
    const idle=wakes===before;
    event(button,'pointerdown',1,{pointerType:'touch'});settle();const pressed=view.lens(true),started=wakes;
    event(window,'pointercancel',9);event(button,'pointerdown',1,{pointerType:'touch'});
    const unrelated=wakes===started;settle();const retained=view.lens(true);
    event(window,'pointercancel',1,{pointerType:'touch',buttons:0});settle();const rest=view.lens(true);
    const ended=wakes;event(window,'pointerup',1,{buttons:0});const repeat=wakes===ended;
    const cx=rect.left+22,cy=rect.top+22;
    const startTouch=id=>event(button,'pointerdown',id,{pointerType:'touch',clientX:cx,clientY:cy});
    const endTouch=id=>event(button,'pointerup',id,{pointerType:'touch',clientX:cx,clientY:cy,buttons:0});
    const sizeAfter=()=>{for(let i=0;i<5;i++)view.step(1/60,false);return view.lens(true);};
    startTouch(3);endTouch(3);const echoed=sizeAfter();
    const pulse=echoed.hx>rest.hx+.1&&Math.abs(echoed.cx-rest.cx)<.01;settle();
    const pulseSettled=Math.abs(view.lens(true).hx-rest.hx)<.01;
    startTouch(4);event(window,'pointercancel',4,{pointerType:'touch',clientX:cx,clientY:cy,buttons:0});
    const cancelled=Math.abs(sizeAfter().hx-rest.hx)<.01;settle();
    startTouch(5);event(button,'pointermove',5,{pointerType:'touch',clientX:cx+15,clientY:cy});endTouch(5);
    const dragged=Math.abs(sizeAfter().hx-rest.hx)<.01;settle();
    startTouch(6);window.dispatchEvent(new Event('scroll'));endTouch(6);
    const scrolled=Math.abs(sizeAfter().hx-rest.hx)<.01;settle();
    startTouch(7);endTouch(7);view.step(1/60,true);
    const still=Math.abs(view.lens(true).hx-rest.hx)<.01;settle();
    startTouch(8);button.disabled=true;endTouch(8);
    const disabled=Math.abs(sizeAfter().hx-rest.hx)<.01;button.disabled=false;settle();
    startTouch(9);event(window,'pointerup',9,{pointerType:'touch',clientX:cx,clientY:cy,buttons:0});
    const outside=Math.abs(sizeAfter().hx-rest.hx)<.01;settle();
    const noSyntheticClick=clicks===0;
    button.click();const after=button.getBoundingClientRect();
    return {idle,unrelated,repeat,pulse,pulseSettled,cancelled,dragged,scrolled,still,disabled,outside,noSyntheticClick,pressed:pressed.hx>initial.hx+.3,held:Math.abs(pressed.hx-retained.hx)<.01,settled:Math.abs(rest.hx-initial.hx)<.01,fixed:rect.x===after.x&&rect.y===after.y&&rect.width===after.width&&rect.height===after.height,native:clicks===1&&button.textContent==='Óptica'};
   }finally{session.dispose();button.remove();}
  },await page.locator('link[rel="stylesheet"][href$="/glass.css"]').evaluate(link=>new URL('glass/surface.js',link.href).href));
  assert.deepEqual(nativePressAudit,{idle:true,unrelated:true,repeat:true,pulse:true,pulseSettled:true,cancelled:true,dragged:true,scrolled:true,still:true,disabled:true,outside:true,noSyntheticClick:true,pressed:true,held:true,settled:true,fixed:true,native:true});
  await capture('home-dark-tablet');
  await page.setViewportSize({width:320,height:780});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'glass header at 320px');
  await page.evaluate(()=>{
   const brand=document.querySelector('header .brand');window.__sweepAudit=null;
   const observer=new MutationObserver(()=>{
    if(!brand.hasAttribute('data-studio-local-sweep'))return;
    const s=getComputedStyle(brand,'::after');window.__sweepAudit={name:s.animationName,duration:s.animationDuration,pointer:s.pointerEvents};
   });observer.observe(brand,{attributes:true,attributeFilter:['data-studio-local-sweep']});
   window.__stopSweepAudit=()=>observer.disconnect();
  });
  await page.locator('#accent').selectOption('blue');
  await page.waitForFunction(()=>window.__sweepAudit!==null);
  assert.deepEqual(await page.evaluate(()=>window.__sweepAudit),{name:'studio-local-sweep',duration:'0.72s',pointer:'none'});
  await page.waitForFunction(()=>!document.querySelector('[data-studio-local-sweep],[data-studio-sweep-static]'));
  await page.evaluate(()=>{window.__stopSweepAudit();delete window.__stopSweepAudit;delete window.__sweepAudit;});
  await page.locator('#theme').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
  if(optical){
   await page.waitForFunction(()=>document.querySelector('#theme[data-studio-optical-theme="light"][data-schola-optics-ready="surface"] > canvas')&&[...document.querySelectorAll('[data-studio-optical-theme]')].every(n=>n.dataset.studioOpticalTheme==='light'),null,{timeout:30000});
  }
  await capture('home-blue-phone');
  await page.setViewportSize({width:820,height:1180});
  // Check an existing native radio group: the hidden select must remain
  // authoritative and keyboard navigation must update aria-checked.
  await page.locator('[data-tool="split"]').click();
  await page.locator('#files').setInputFiles(file);
  await page.waitForFunction(()=>!document.querySelector('#splitMode').disabled&&document.querySelectorAll('.page-card').length===3,{},{timeout:60000});
  // Real settings disclosure: preserve the native selector, pages and focus.
  // In the focused layout the current tool is already open and its
  // summary intentionally hidden. Exercise the real complete-layout toggle.
  const layoutForPopup=page.locator('#layoutToggle');
  const wasComplete=await layoutForPopup.getAttribute('aria-pressed')==='true';
  if(!wasComplete)await layoutForPopup.click();
  await page.waitForFunction(()=>document.querySelector('#workspace').dataset.layout==='complete');
  const splitPanel=page.locator('#splitPanel'),splitSummary=splitPanel.locator(':scope > summary');
  await splitSummary.waitFor({state:'visible'});
  if(await splitPanel.evaluate(n=>n.open))await splitSummary.click();
  assert.equal(await splitPanel.evaluate(n=>n.open),false);
  await splitSummary.evaluate(n=>{n.scrollIntoView({block:'center',behavior:'instant'});n.focus({preventScroll:true});});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.evaluate(()=>{
   const panel=document.querySelector('#splitPanel'),group=panel.querySelector('[data-segments="splitMode"]');
   window.__popupAudit=null;
   const box=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
   const observer=new MutationObserver(()=>{
    const clip=panel.querySelector(':scope > [data-studio-popup-clip]'),ring=clip?.firstElementChild,a=ring?.getAnimations()[0];
    if(!a)return;
    window.__popupAudit={panel:box(panel),group:box(group),value:document.querySelector('#splitMode').value,inert:clip.inert,aria:clip.getAttribute('aria-hidden'),pointer:getComputedStyle(clip).pointerEvents,duration:a.effect.getTiming().duration,transform:getComputedStyle(panel).transform};
   });observer.observe(panel,{childList:true});
   window.__stopPopupAudit=()=>observer.disconnect();
  });
  const splitValue=await page.locator('#splitMode').inputValue();
  await splitSummary.press('Enter');assert.equal(await splitPanel.evaluate(n=>n.open),true);
  await page.waitForFunction(()=>window.__popupAudit!==null);
  const pop=await page.evaluate(()=>window.__popupAudit);
  assert.equal(pop.inert,true);assert.equal(pop.aria,'true');assert.equal(pop.pointer,'none');assert.equal(pop.duration,650);assert.equal(pop.transform,'none');assert.equal(pop.value,splitValue);
  const selectedSplit=page.locator('[data-segments="splitMode"] button[aria-checked="true"]');
  await selectedSplit.focus();await page.waitForFunction(()=>!document.querySelector('[data-studio-popup-clip],[data-studio-popup-static]'));
  const settledPopup=await page.evaluate(()=>{
   const p=document.querySelector('#splitPanel'),g=p.querySelector('[data-segments="splitMode"]');
   const box=n=>{const r=n.getBoundingClientRect();return [r.x,r.y,r.width,r.height]};
   return {panel:box(p),group:box(g),value:document.querySelector('#splitMode').value,focused:g.contains(document.activeElement)};
  });
  assert.deepEqual(settledPopup.panel.slice(2),pop.panel.slice(2));assert.deepEqual(settledPopup.group.slice(2),pop.group.slice(2));
  assert.ok(Math.abs((settledPopup.group[0]-settledPopup.panel[0])-(pop.group[0]-pop.panel[0]))<.5);
  assert.ok(Math.abs((settledPopup.group[1]-settledPopup.panel[1])-(pop.group[1]-pop.panel[1]))<.5);
  assert.equal(settledPopup.value,splitValue);assert.equal(settledPopup.focused,true);assert.equal(await page.locator('.page-card').count(),3);
  await page.evaluate(()=>{window.__stopPopupAudit();delete window.__popupAudit;delete window.__stopPopupAudit;});
  if(!wasComplete){
   await layoutForPopup.click();
   await page.waitForFunction(()=>document.querySelector('#workspace').dataset.layout==='focused');
  }
  assert.equal(await page.locator('#splitMode').inputValue(),splitValue);
  assert.equal(await page.locator('.page-card').count(),3);
  await page.locator('[data-segments="splitMode"]').scrollIntoViewIfNeeded();
  const group=page.locator('[data-segments="splitMode"]');
  await page.waitForFunction(()=>document.querySelector('[data-segments="splitMode"] > [data-studio-rim-clip]'));
  assert.equal(await group.locator('[data-studio-rim-clip]').evaluate(n=>n.inert&&n.getAttribute('aria-hidden')==='true'&&getComputedStyle(n).contain.includes('paint')&&getComputedStyle(n).pointerEvents==='none'),true);
  if(optical){
   await page.waitForFunction(()=>document.querySelector('[data-segments="splitMode"]').dataset.scholaOpticsReady==='tabs');
  }
  const options=group.locator('button[role="radio"]');
  assert.equal(await options.count(),3);
  const initial=options.nth(0);
  if(await initial.getAttribute('aria-checked')!=='true')await initial.click();
  await page.waitForFunction(()=>{
   const group=document.querySelector('[data-segments="splitMode"]'),ring=group?.querySelector('[data-studio-rim-ring]'),selected=group?.querySelector('button[aria-checked="true"]');
   if(!ring||!selected||ring.getAnimations().length)return false;
   const a=selected.getBoundingClientRect(),b=ring.getBoundingClientRect();
   return Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2&&Math.abs(a.width-b.width)<1;
  });
  // "Cantidad de paginas" has a second field in an auto-fit grid.
  // Choosing intervals removes that field, so the group changes width.
  // Exercise that actual layout change first; a contour must snap to
  // the new geometry instead of travelling across an obsolete grid.
  const layoutAudit=()=>group.evaluate(g=>{
   const r=g.getBoundingClientRect(),ring=g.querySelector('[data-studio-rim-ring]'),selected=g.querySelector('button[aria-checked="true"]');
   const a=ring?.getBoundingClientRect(),b=selected?.getBoundingClientRect();
   return {w:r.width,h:r.height,animation:!!ring?.getAnimations().length,aligned:!!a&&!!b&&Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2&&Math.abs(a.width-b.width)<1,selected:selected?.dataset.value};
  });
  const oldLayout=await layoutAudit();
  await options.nth(1).click();
  assert.equal(await page.locator('#splitMode').inputValue(),'intervals');
  assert.equal(await page.locator('#splitSizeRow').evaluate(n=>n.hidden),true);
  assert.equal(await page.locator('#splitIntervalsRow').evaluate(n=>n.hidden),false);
  await page.waitForFunction(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
  const newLayout=await layoutAudit();
  if(Math.abs(oldLayout.w-newLayout.w)>1||Math.abs(oldLayout.h-newLayout.h)>1){
   assert.ok(newLayout.aligned&&!newLayout.animation,'Changed grid must snap: '+JSON.stringify({oldLayout,newLayout}));
  }
  await page.waitForFunction(()=>{
   const g=document.querySelector('[data-segments="splitMode"]'),ring=g?.querySelector('[data-studio-rim-ring]'),selected=g?.querySelector('button[aria-checked="true"]');
   if(!ring||!selected||ring.getAnimations().length)return false;
   const a=selected.getBoundingClientRect(),b=ring.getBoundingClientRect();
   return Math.abs(a.x-b.x)<2&&Math.abs(a.y-b.y)<2&&Math.abs(a.width-b.width)<1;
  });
  // Intervals and parity both keep the second grid column hidden.
  // Stop a genuine stable-layout transition and interrupt it by keyboard.
  // The select remains authoritative.
  await page.evaluate(()=>{
   const group=document.querySelector('[data-segments="splitMode"]');
   const box=n=>{const r=n.getBoundingClientRect(),g=group.getBoundingClientRect();return [r.x-g.x,r.y-g.y,r.width,r.height];};
   const seen=new WeakSet();window.__rimAudit={initial:box(group.querySelector('[data-studio-rim-ring]')),samples:[]};
   const observer=new MutationObserver(()=>{
    const ring=group.querySelector('[data-studio-rim-ring]'),animation=ring?.getAnimations()[0];
    if(!animation||seen.has(animation)||window.__rimAudit.samples.length>=2)return;
    const selected=group.querySelector('button[aria-checked="true"]');
    seen.add(animation);animation.pause();animation.currentTime=window.__rimAudit.samples.length===0?110:0;
    window.__rimAudit.samples.push({actual:box(ring),target:box(selected),index:[...group.querySelectorAll('button[role="radio"]')].indexOf(selected),duration:animation.effect.getTiming().duration,inert:ring.parentNode.inert,pointer:getComputedStyle(ring).pointerEvents});
   });observer.observe(group,{attributes:true,attributeFilter:['style']});
   window.__stopRimAudit=()=>observer.disconnect();
  });
  const button=options.nth(2);
  await button.click();
  const selected=await button.getAttribute('data-value');
  assert.equal(await page.locator('#splitMode').inputValue(),selected);
  assert.equal(await button.getAttribute('aria-checked'),'true');
  await page.waitForFunction(()=>window.__rimAudit.samples.length===1).catch(async error=>{
   throw Error('Stable split selection did not animate: '+JSON.stringify({before:newLayout,after:await layoutAudit(),audit:await page.evaluate(()=>window.__rimAudit)}),{cause:error});
  });
  await button.press('ArrowLeft');
  const next=group.locator('button[role="radio"][aria-checked="true"]');
  assert.equal(await next.count(),1);
  assert.equal(await page.locator('#splitMode').inputValue(),await next.getAttribute('data-value'));
  assert.equal(await next.evaluate(n=>document.activeElement===n),true);
  await page.waitForFunction(()=>window.__rimAudit.samples.length===2);
  const continuity=await page.evaluate(()=>window.__rimAudit),[first,second]=continuity.samples;
  const diff=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
  assert.equal(first.index,2);assert.equal(second.index,1);
  assert.equal(first.duration,440);assert.equal(second.duration,440);
  assert.ok(first.inert&&second.inert&&first.pointer==='none'&&second.pointer==='none');
  assert.ok(diff(first.actual,continuity.initial)>1&&diff(first.actual,first.target)>1,JSON.stringify(continuity));
  assert.ok(diff(first.actual,second.actual)<1.5,'Selection rim jumped: '+JSON.stringify(continuity));
  await page.evaluate(()=>{
   window.__stopRimAudit();delete window.__stopRimAudit;delete window.__rimAudit;
   document.querySelector('[data-segments="splitMode"] [data-studio-rim-ring]').getAnimations()[0]?.play();
  });
  assert.equal(await page.locator('.page-card').count(),3);
  const settled=()=>page.waitForFunction(()=>{
   const group=document.querySelector('[data-segments="splitMode"]'),selected=group.querySelector('button[aria-checked="true"]'),ring=group.querySelector('[data-studio-rim-ring]');
   if(!ring||!selected)return false;
   const a=selected.getBoundingClientRect(),b=ring.getBoundingClientRect();return !ring.getAnimations().length&&Math.abs(a.width-b.width)<1&&Math.abs(a.left-b.left)<2&&Math.abs(a.top-b.top)<2;
  });
  await settled();await capture('split-blue-tablet');
  // Check real text ranges: every whole word must stay on one line
  // inside the actual clickable button, not merely avoid page overflow.
  const readableSplit=async width=>{
   await page.setViewportSize({width,height:780});await group.scrollIntoViewIfNeeded();
   if(await picker.inputValue()==='glass')await settled();
   const audit=await group.evaluate(g=>{
    const buttons=[...g.querySelectorAll('button[role="radio"]')];
    return {overflow:document.documentElement.scrollWidth>innerWidth+2,buttons:buttons.map(n=>{
     const r=n.getBoundingClientRect(),walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),words=[];
     for(let t=walker.nextNode();t;t=walker.nextNode())for(const match of t.textContent.matchAll(/\S+/g)){
      const range=document.createRange();range.setStart(t,match.index);range.setEnd(t,match.index+match[0].length);
      const rects=[...range.getClientRects()].filter(a=>a.width>0&&a.height>0);
      words.push({word:match[0],lines:new Set(rects.map(a=>Math.round(a.top))).size,fit:rects.every(a=>a.left>=r.left-1&&a.right<=r.right+1&&a.top>=r.top-1&&a.bottom<=r.bottom+1)});
     }
     return {label:n.textContent,height:r.height,words};
    })};
   });
   assert.equal(audit.overflow,false,'Horizontal overflow '+width);
   assert.equal(audit.buttons.length,3);
   for(const button of audit.buttons)assert.ok(button.height>=44&&button.words.length&&button.words.every(w=>w.lines===1&&w.fit),'Split label '+width+' '+JSON.stringify(button));
   assert.deepEqual(audit.buttons.map(b=>b.label),['N.º de páginas','Intervalos','Pares e impares']);
   assert.equal(await page.locator('.page-card').count(),3);
  };
  for(const width of [320,360,390])await readableSplit(width);
  await readableSplit(320);await capture('split-blue-phone');
  await picker.selectOption('classic');
  await page.waitForFunction(()=>document.documentElement.dataset.studioStyle==='classic');
  await readableSplit(320);
  assert.equal(await group.locator('[data-studio-rim-clip]').count(),0);
  await picker.selectOption('glass');
  await page.waitForFunction(()=>document.documentElement.dataset.studioStyle==='glass');
  await page.setViewportSize({width:820,height:1180});
  await group.scrollIntoViewIfNeeded();await settled();
  assert.equal(await page.locator('#splitMode').inputValue(),await group.locator('button[aria-checked="true"]').getAttribute('data-value'));
  await page.locator('#homeButton').click();
  await page.locator('[data-tool="organize"]').click();
  await page.waitForFunction(()=>!document.querySelector('#exportAll').disabled&&document.querySelectorAll('.page-card').length===3,{},{timeout:60000});
  // Real single native switch; changing this preference does not touch the loaded pages.
  const knob=page.locator('#insertAfter');await knob.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>Boolean(document.documentElement.style.getPropertyValue('--studio-press-spring')));
  const switchBefore=await knob.evaluate(n=>({checked:n.checked,w:n.offsetWidth,h:n.offsetHeight,role:n.getAttribute('role'),position:getComputedStyle(n).backgroundPosition,curve:getComputedStyle(n).transitionTimingFunction,duration:getComputedStyle(n).transitionDuration}));
  assert.equal(switchBefore.role,'switch');assert.match(switchBefore.duration,/0\.65s/);
  const curve=await page.evaluate(()=>document.documentElement.style.getPropertyValue('--studio-switch-spring'));
  if(curve){const samples=curve.slice(7,-1).split(',').map(Number);assert.ok(Math.max(...samples)>1.04&&Math.max(...samples)<1.05);}
  await knob.setChecked(!switchBefore.checked);assert.equal(await knob.isChecked(),!switchBefore.checked);
  await page.waitForFunction(position=>getComputedStyle(document.querySelector('#insertAfter')).backgroundPosition!==position,switchBefore.position);
  await knob.setChecked(switchBefore.checked);assert.equal(await knob.isChecked(),switchBefore.checked);
  await page.waitForFunction(position=>getComputedStyle(document.querySelector('#insertAfter')).backgroundPosition===position,switchBefore.position);
  assert.deepEqual(await knob.evaluate(n=>[n.offsetWidth,n.offsetHeight,n.getAttribute('role')]),[switchBefore.w,switchBefore.h,'switch']);
  assert.equal(await page.locator('.page-card').count(),3);
  assert.equal(await page.locator('.page-card [data-schola-optics-canvas],#annotationStage [data-schola-optics-canvas],.document-stage [data-schola-optics-canvas],.page-card [data-studio-motion]').count(),0);
  assert.ok(await page.locator('[data-schola-optics-host]').count()<=6);
  assert.ok(await page.locator('[data-studio-rim-clip]').count()<=5);
  await page.locator('#exportAll').click();
  await page.waitForFunction(()=>!document.querySelector('#exportAll').disabled&&document.querySelectorAll('#downloads a[download]').length===1,{},{timeout:60000});
  const result=await page.locator('#downloads a[download]').first().evaluate(async a=>Array.from(new Uint8Array(await(await fetch(a.href)).arrayBuffer())));
  assert.equal((await PDFDocument.load(Uint8Array.from(result))).getPageCount(),3);
  assert.equal(await page.locator('.page-card').count(),3);
  await capture('organize-export');

  const layout=page.locator('#layoutToggle');
  await page.bringToFront();
  await layout.scrollIntoViewIfNeeded();await layout.blur();
  await page.mouse.move(1,1);
  await page.waitForFunction(()=>!document.querySelector('[data-studio-swap-label],[data-studio-command-glint]'));
  // Audit the real native layout command. The new CSS-only light must
  // not replace its fill, resize the button, or modify its action.
  {
   const stable=await layout.evaluate(n=>new Promise(resolve=>{
    let last='',count=0,frames=0;
    const tick=()=>{const r=n.getBoundingClientRect(),v=visualViewport,key=[r.left,r.top,r.width,r.height,scrollX,scrollY,v?.offsetLeft,v?.offsetTop,v?.width,v?.height].map(x=>Number(x||0).toFixed(2)).join('/');
     count=last===key?count+1:0;last=key;
     if(count>=6||++frames>=180)resolve({stable:count>=6,w:r.width,h:r.height,visible:r.left<innerWidth&&r.right>0&&r.top<innerHeight&&r.bottom>0});else requestAnimationFrame(tick);
    };requestAnimationFrame(tick);
   }));
   assert.ok(stable.stable&&stable.visible&&stable.w>12&&stable.h>12,JSON.stringify(stable));
   const snapshot=()=>layout.evaluate(n=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n),range=document.createRange();range.selectNodeContents(n);const q=range.getBoundingClientRect();return {geometry:[r.x,r.y,r.width,r.height],label:[q.x-r.x,q.y-r.y,q.width,q.height],ink:s.color,fill:s.backgroundColor,image:s.backgroundImage,shadow:s.boxShadow,pressed:n.getAttribute('aria-pressed'),text:n.textContent,optical:!!n.closest('[data-schola-optics-ready]')||!!n.querySelector('[data-schola-optics-canvas]')};});
   const pointer=(type,side,pointerType='mouse')=>layout.evaluate((n,{type,side,pointerType})=>{
    const r=n.getBoundingClientRect(),ratio=side==='left'?.1:.9;
    n.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerType,pointerId:73,button:0,clientX:r.left+r.width*ratio,clientY:r.top+r.height*ratio}));
   },{type,side,pointerType});
   const settled=async sign=>{
    try{await page.waitForFunction(sign=>{
     const n=document.querySelector('#layoutToggle');if(!n?.hasAttribute('data-studio-command-glint'))return false;
     const x=parseFloat(n.style.getPropertyValue('--studio-command-light-x')),y=parseFloat(n.style.getPropertyValue('--studio-command-light-y'));
     const first=getComputedStyle(n).boxShadow.match(/(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/);
     return x*sign>3&&y*sign>2&&first&&Math.abs(Number(first[1])-x)<.35&&Math.abs(Number(first[2])-y)<.35;
    },sign,{timeout:10000});}
    catch(error){throw Error(name+' command reflection '+sign+': '+JSON.stringify(await snapshot()),{cause:error});}
   };
   const before=await snapshot();assert.equal(before.optical,false);
   await pointer('pointermove','left');await settled(1);const left=await snapshot();
   await pointer('pointermove','right');await settled(-1);const right=await snapshot();
   assert.notEqual(left.shadow,before.shadow);assert.notEqual(left.shadow,right.shadow);
   for(const current of [left,right]){
    for(const key of ['geometry','label'])assert.ok(current[key].every((v,i)=>Math.abs(v-before[key][i])<.75),JSON.stringify({current,before}));
    for(const key of ['ink','fill','image','pressed','text','optical'])assert.equal(current[key],before[key]);
   }
   await capture('layout-command-rim');
   await layout.focus();await page.waitForFunction(()=>!document.querySelector('[data-studio-command-glint]'));
   await layout.blur();
   await pointer('pointerdown','left','touch');await page.waitForFunction(()=>document.querySelector('#layoutToggle').hasAttribute('data-studio-command-glint'));
   await pointer('pointercancel','left','touch');await page.waitForFunction(()=>!document.querySelector('[data-studio-command-glint]'));
   await pointer('pointermove','right','touch');assert.equal(await layout.getAttribute('data-studio-command-glint'),null);
   assert.equal(await layout.getAttribute('aria-pressed'),before.pressed);
   assert.equal(await page.locator('.page-card').count(),3);
   // Fast complete touches can occur within the same animation frame.
   // Observe the actual clipped WAAPI decoration without executing any
   // document command. The real GlassSwap regression below still clicks.
   const gesture=kind=>layout.evaluate((n,kind)=>{
    const r=n.getBoundingClientRect(),x=r.left+r.width*.5,y=r.top+r.height*.5;
    let clicks=0;const onClick=()=>clicks++;n.addEventListener('click',onClick);
    const fire=(type,id=93,dx=0,primary=true,target=n,pointerType='touch')=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:primary,pointerType,pointerId:id,button:0,clientX:x+dx,clientY:y,buttons:type==='pointerdown'?1:0}));
    const read=()=>{const r=n.getBoundingClientRect(),s=getComputedStyle(n),range=document.createRange();range.selectNode(n.firstChild);const t=range.getBoundingClientRect();return {geometry:[r.x,r.y,r.width,r.height],label:[t.x-r.x,t.y-r.y,t.width,t.height],ink:s.color,fill:s.backgroundColor,image:s.backgroundImage,scale:s.scale,transform:s.transform,opacity:s.opacity,text:n.textContent,pressed:n.getAttribute('aria-pressed')};};
    const before=read();
    try{
     fire('pointerdown');
     if(kind==='drag')fire('pointermove',93,11);
     if(kind==='second')fire('pointerdown',94,0,false);
     if(kind==='cancel')fire('pointercancel');
     else if(kind==='outside')fire('pointerup',93,0,true,document.body);
     else fire('pointerup');
     const clip=n.querySelector(':scope > [data-studio-touch-clip]'),ring=clip?.firstElementChild,a=ring?.getAnimations()[0];
     if(!a)return {count:n.querySelectorAll('[data-studio-touch-clip]').length,clicks};
     a.pause();a.currentTime=32;
     return {count:n.querySelectorAll('[data-studio-touch-clip]').length,clicks,before,after:read(),inert:clip.inert,aria:clip.getAttribute('aria-hidden'),pointer:getComputedStyle(clip).pointerEvents,contained:getComputedStyle(clip).contain.includes('paint'),duration:a.effect.getTiming().duration,opacity:Number(getComputedStyle(ring).opacity),ringTransform:getComputedStyle(ring).transform,hostAnimations:n.getAnimations().filter(v=>v.effect?.getKeyframes().some(k=>['transform','scale','translate','opacity'].some(p=>p in k))).length};
    }finally{n.removeEventListener('click',onClick);}
   },kind);
   const echo=await gesture('complete');
   assert.equal(echo.count,1,JSON.stringify(echo));assert.equal(echo.clicks,0);
   assert.equal(echo.duration,160);assert.equal(echo.inert,true);assert.equal(echo.aria,'true');assert.equal(echo.pointer,'none');assert.equal(echo.contained,true);
   assert.ok(echo.opacity>.5&&echo.ringTransform!=='none',JSON.stringify(echo));
   assert.equal(echo.hostAnimations,0);assert.deepEqual(echo.before,echo.after);
   await page.screenshot({path:'.qa-studio/ui/'+name+'-cristal-touch-echo.png',animations:'allow'});
   await layout.evaluate(n=>n.querySelector('[data-studio-touch-ring]')?.getAnimations()[0]?.play());
   await page.waitForFunction(()=>!document.querySelector('[data-studio-touch-clip],[data-studio-touch-static]'));
   for(const kind of ['drag','second','cancel','outside'])assert.deepEqual(await gesture(kind),{count:0,clicks:0},kind);
   const second=await gesture('complete');assert.equal(second.count,1);
   await page.emulateMedia({reducedMotion:'reduce'});
   await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.querySelector('[data-studio-touch-clip],[data-studio-touch-static]'));
   assert.deepEqual(await gesture('complete'),{count:0,clicks:0});
   await page.emulateMedia({reducedMotion:'no-preference'});
   await page.waitForFunction(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches&&['webgl','fallback'].includes(document.documentElement.dataset.studioOptics));
   assert.equal(await layout.getAttribute('aria-pressed'),before.pressed);
   assert.equal(await page.locator('.page-card').count(),3);
  }
  const pressedBefore=await layout.getAttribute('aria-pressed');
  await page.evaluate(()=>{
   const button=document.querySelector('#layoutToggle');window.__swapAudit=null;
   const observer=new MutationObserver(()=>{
    const label=button.querySelector('[data-studio-swap-label]'),a=label?.getAnimations()[0];if(!label||!a)return;
    window.__swapAudit={text:button.textContent,label:label.textContent,children:button.childNodes.length,pressed:button.getAttribute('aria-pressed'),duration:a.effect.getTiming().duration,width:button.offsetWidth,height:button.offsetHeight,pointer:getComputedStyle(label).pointerEvents};
   });observer.observe(button,{childList:true,subtree:true});window.__stopSwapAudit=()=>observer.disconnect();
  });
  await layout.click();
  await page.waitForFunction(()=>window.__swapAudit!==null);
  const audit=await page.evaluate(()=>window.__swapAudit),pressedAfter=pressedBefore==='true'?'false':'true';
  assert.equal(audit.pressed,pressedAfter);assert.equal(audit.text,pressedAfter==='true'?'Vista simplificada':'Vista completa');
  assert.equal(audit.label,audit.text);assert.equal(audit.children,1);assert.equal(audit.duration,380);assert.equal(audit.pointer,'none');
  await page.waitForFunction(()=>!document.querySelector('[data-studio-swap-label]'));
  assert.deepEqual(await layout.evaluate(n=>[n.offsetWidth,n.offsetHeight,n.textContent,n.childNodes.length]),[audit.width,audit.height,audit.text,1]);
  await page.evaluate(()=>{window.__stopSwapAudit();delete window.__stopSwapAudit;delete window.__swapAudit;});
  await page.emulateMedia({reducedMotion:'reduce'});
  await layout.click();assert.equal(await layout.getAttribute('aria-pressed'),pressedBefore);
  await page.waitForFunction(()=>!document.querySelector('[data-studio-swap-label],[data-studio-local-sweep],[data-schola-optics-canvas]'));
  assert.equal(await page.locator('.page-card').count(),3);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches);

  const disclosureTest=page.locator('#exportHelp'),summary=disclosureTest.locator(':scope > summary');
  await summary.scrollIntoViewIfNeeded();
  await page.evaluate(selector=>{
   const details=document.querySelector(selector);
   const audit={native:false,fallback:false};
   window.__disclosureAudit=audit;
   const read=()=>{audit.native||=details.dataset.studioDisclosure==='native';audit.fallback||=Boolean(details.querySelector('[data-studio-motion="accordion"]'));};
   const observer=new MutationObserver(read);observer.observe(details,{subtree:true,attributes:true,attributeFilter:['data-studio-disclosure','data-studio-motion']});read();
   window.__stopDisclosureAudit=()=>observer.disconnect();
  },'#exportHelp');
  if(await disclosureTest.evaluate(n=>n.open))await summary.click();
  await summary.click();
  assert.equal(await disclosureTest.evaluate(n=>n.open),true);
  await page.waitForFunction(()=>window.__disclosureAudit.native||window.__disclosureAudit.fallback);
  const state=await page.evaluate(()=>({...window.__disclosureAudit,supports:CSS.supports('selector(details::details-content)')&&CSS.supports('interpolate-size','allow-keywords')&&CSS.supports('transition-behavior','allow-discrete')}));
  assert.equal(state.supports?state.native:state.fallback,true,JSON.stringify(state));
  await page.waitForFunction(selector=>!document.querySelector(selector).hasAttribute('data-studio-disclosure')&&!document.querySelector(selector+' [data-studio-motion]'),'#exportHelp');
  await capture('export-help');
  await summary.press('Enter');assert.equal(await disclosureTest.evaluate(n=>n.open),false);
  await page.waitForFunction(selector=>!document.querySelector(selector).hasAttribute('data-studio-disclosure'),'#exportHelp');
  await page.evaluate(()=>{window.__stopDisclosureAudit();delete window.__stopDisclosureAudit;delete window.__disclosureAudit;});
  await picker.selectOption('classic');
  await page.waitForFunction(()=>!document.querySelector('[data-schola-glass-active],[data-studio-rim-clip],[data-studio-motion],[data-studio-gleam],[data-studio-disclosure],[data-studio-swap-label],[data-studio-local-sweep],[data-studio-field-glint],[data-studio-card-glint],[data-studio-command-glint],[data-studio-touch-clip],[data-studio-touch-static]'));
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
 // A fresh isolated context forces the CSS alternative, including the
 // first two cards that would normally receive actual shader surfaces.
 const fallback=await browser.newContext({viewport:{width:820,height:1180},colorScheme:'dark',hasTouch:true,serviceWorkers:'block'});
 try{
  await fallback.addInitScript(()=>{
   const original=HTMLCanvasElement.prototype.getContext;
   HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:original.call(this,type,...args);};
  });
  const plain=await fallback.newPage(),fallbackErrors=[];
  plain.on('pageerror',err=>fallbackErrors.push(err.message));
  await plain.goto(url);
  // Use the real native preference control, not the adapter's default
  // storage key (the application passes its own appearance namespace).
  await plain.waitForFunction(()=>document.documentElement.dataset.studioStyle==='classic');
  await plain.locator('#glassStyle').selectOption('glass');
  await plain.waitForFunction(()=>document.documentElement.dataset.studioStyleChoice==='glass'&&document.documentElement.dataset.studioStyle==='glass');
  const tool=plain.locator('#home button.tool[data-tool="organize"]');
  await tool.waitFor();
  await tool.scrollIntoViewIfNeeded();
  await plain.waitForFunction(()=>document.documentElement.dataset.studioOptics==='fallback'&&!document.querySelector('[data-studio-card-arrival-clip],[data-schola-optics-canvas]'));
  const gesture=kind=>tool.evaluate((n,kind)=>{
   const r=n.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
   const state=()=>{const r=n.getBoundingClientRect(),q=n.querySelector('strong').getBoundingClientRect(),s=getComputedStyle(n);return {geometry:[r.x,r.y,r.width,r.height],label:[q.x-r.x,q.y-r.y,q.width,q.height],ink:s.color,fill:s.backgroundColor,image:s.backgroundImage,scale:s.scale,transform:s.transform,opacity:s.opacity,text:n.textContent,tool:n.dataset.tool};};
   const before=state(),fire=(type,id=93,dx=0,primary=true,target=n)=>target.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:primary,pointerType:'touch',pointerId:id,button:0,clientX:x+dx,clientY:y,buttons:type==='pointerdown'?1:0}));
   let clicks=0;const listener=()=>clicks++;n.addEventListener('click',listener);
   try{
    fire('pointerdown');
    if(kind==='drag'){fire('pointermove',93,15);fire('pointermove');}
    if(kind==='second')fire('pointerdown',94,0,false);
    if(kind==='scroll')window.dispatchEvent(new Event('scroll'));
    if(kind==='cancel')fire('pointercancel');
    else if(kind==='outside')fire('pointerup',93,0,true,document.body);
    else fire('pointerup');
    const clip=n.querySelector(':scope > [data-studio-touch-clip]'),ring=clip?.firstElementChild,a=ring?.getAnimations()[0];
    if(!a)return {count:document.querySelectorAll('[data-studio-touch-clip]').length,clicks};
    a.pause();a.currentTime=55;
    const hit=document.elementFromPoint(x,y);
    return {count:document.querySelectorAll('[data-studio-touch-clip]').length,clicks,before,after:state(),inert:clip.inert,aria:clip.getAttribute('aria-hidden'),pointer:getComputedStyle(clip).pointerEvents,contained:getComputedStyle(clip).contain.includes('paint'),duration:a.effect.getTiming().duration,opacity:Number(getComputedStyle(ring).opacity),ringTransform:getComputedStyle(ring).transform,hit:n.contains(hit)&&!hit?.closest('[data-studio-touch-clip]')};
   }finally{n.removeEventListener('click',listener);}
  },kind);
  const echo=await gesture('complete');
  assert.equal(echo.count,1,JSON.stringify(echo));assert.equal(echo.duration,160);assert.ok(echo.opacity>.2&&echo.ringTransform!=='none');
  assert.deepEqual(echo.before,echo.after);
  assert.deepEqual([echo.inert,echo.aria,echo.pointer,echo.contained,echo.hit,echo.clicks],[true,'true','none',true,true,0]);
  await plain.screenshot({path:'.qa-studio/ui/'+name+'-cristal-home-touch-echo.png',animations:'allow'});
  await tool.evaluate(n=>n.querySelector('[data-studio-touch-ring]')?.getAnimations()[0]?.play());
  await plain.waitForFunction(()=>!document.querySelector('[data-studio-touch-clip],[data-studio-touch-static]'));
  for(const kind of ['drag','second','cancel','outside','scroll'])assert.deepEqual(await gesture(kind),{count:0,clicks:0},kind);
  await tool.evaluate(n=>n.setAttribute('aria-busy','true'));
  assert.deepEqual(await gesture('complete'),{count:0,clicks:0});
  await tool.evaluate(n=>n.removeAttribute('aria-busy'));
  await plain.emulateMedia({reducedMotion:'reduce'});
  await plain.waitForFunction(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  assert.deepEqual(await gesture('complete'),{count:0,clicks:0});
  await plain.emulateMedia({reducedMotion:'no-preference'});
  await plain.waitForFunction(()=>!matchMedia('(prefers-reduced-motion: reduce)').matches&&document.documentElement.dataset.studioOptics==='fallback');
  await tool.press('Enter');
  await plain.waitForFunction(()=>!document.querySelector('#home').getClientRects().length&&!document.querySelector('[data-studio-touch-clip]'));
  assert.equal(await plain.locator('#home').isVisible(),false);
  assert.deepEqual(fallbackErrors,[]);
 }finally{await fallback.close();}
}
