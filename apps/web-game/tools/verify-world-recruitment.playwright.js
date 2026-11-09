async page => {
 const errors=[],missing=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('response',r=>{if(r.status()>=400&&r.url().includes('/assets/'))missing.push(r.url());});
 await page.goto('http://localhost:5173/interface-review.html');
 await page.waitForFunction(()=>document.body.dataset.reviewReady==='true');
 const army=[];
 for(const [width,height] of [[1440,900],[1366,768],[1024,768],[768,1024],[390,844],[320,568],[844,390]]) {
  await page.setViewportSize({width,height});
  await page.evaluate(async()=>{const {eventBus}=await import('/src/app/event-bus.ts');eventBus.emit('building:clicked',{buildingId:'sample-BARRACKS',buildingCode:'BARRACKS'});});
  await page.locator('.army-building-context .building-card h3').waitFor({state:'attached'});
  const summary=page.locator('.army-building-context summary');
  await summary.click();
  const overlap=await page.evaluate(()=>{
   const panel=document.querySelector('.army-panel'),card=panel.querySelector('.building-card'),tabs=panel.querySelector('.unit-tabs'),header=panel.querySelector('.side-panel-header');
   const a=card.getBoundingClientRect(),b=tabs.getBoundingClientRect();
   return {width:innerWidth,overlap:a.bottom>b.top+1,parent:card.closest('.army-building-context')!==null,overflow:panel.scrollWidth>panel.clientWidth+1,header:header.getBoundingClientRect().top,panelTop:panel.getBoundingClientRect().top};
  });
  if(overlap.overlap||overlap.overflow||!overlap.parent)throw Error(JSON.stringify(overlap));
  await summary.click();
  const train=page.locator('.army-panel .unit-action button').last();
  await train.scrollIntoViewIfNeeded();
  if(!await train.evaluate(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}))throw Error(`Training button covered at ${width}x${height}`);
  const header=await page.locator('.army-panel .side-panel-header').boundingBox(), panel=await page.locator('.army-panel').boundingBox();
  if(Math.abs(header.y-panel.y)>13)throw Error('Header scrolls away');
  await page.locator('.army-panel .side-panel-body').evaluate(el=>el.scrollTop=0);
  await page.screenshot({path:`docs/ui-preview/recruitment-${width}x${height}.png`,animations:'disabled'});
  army.push(overlap);
  await page.locator('.army-panel > .side-panel-header .side-panel-close').click();
  if(await page.locator('.building-card').isVisible())throw Error('Building card left floating after close');
 }
 const world=[];
 const box=rect=>({x:Math.round(rect.x),y:Math.round(rect.y),right:Math.round(rect.right),bottom:Math.round(rect.bottom)});
 const zoomIs=value=>page.waitForFunction(text=>document.querySelector('.world-zoom').textContent===text,value,{timeout:5000});
 for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[320,568],[844,390]]) {
  const label=`${width}x${height}`;
  await page.setViewportSize({width,height});
  await page.locator('.scene-btn[data-scene=world]').click();
  await page.locator('.world-command-view .world-stage').waitFor();
  await page.locator('.world-terrain').evaluate(img=>img.decode());
  // The rail starts collapsed below 1101px, but this run loaded at desktop width and then shrank.
  if(width<1101&&await page.locator('.rail-toggle[aria-expanded=true]').count())await page.locator('.rail-toggle').click();
  await page.screenshot({path:`docs/ui-preview/atlas-initial-${label}.png`,animations:'disabled'});

  // Phones stay on the detail map: the switch is hidden there, so only larger screens can open the atlas.
  const atlas=page.getByRole('button',{name:'Toàn thế giới',exact:true});
  const hasAtlas=await atlas.isVisible();
  const portraitPhone=width<=600;
  if(hasAtlas===portraitPhone)throw Error(`Atlas switch ${hasAtlas?'shown':'hidden'} at ${label}`);
  if(hasAtlas){
   await atlas.click();
   await page.waitForFunction(()=>document.querySelector('.world-stage').dataset.presentation==='atlas',undefined,{timeout:5000});
   await zoomIs('100%');
   await page.getByRole('button',{name:'Phóng to',exact:true}).click();
   await zoomIs('140%');
   await atlas.click();
   await zoomIs('100%');
   await page.locator('.world-stage').focus();
   await page.keyboard.press('+');
   await zoomIs('140%');
   await atlas.click();
   await zoomIs('100%');
  } else if(await page.locator('.world-stage').getAttribute('data-presentation')!=='detail')throw Error(`Phone left the detail map at ${label}`);

  const geometry=await page.evaluate(()=>{
   const stage=document.querySelector('.world-stage').getBoundingClientRect(),tools=document.querySelector('.shared-context-tools').getBoundingClientRect();
   return {width:innerWidth,height:innerHeight,stage:{x:stage.x,y:stage.y,right:stage.right,bottom:stage.bottom,height:stage.height},toolsOverlap:tools.top<stage.bottom-1&&tools.bottom>stage.top+1&&tools.left<stage.right-1&&tools.right>stage.left+1,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  if(geometry.toolsOverlap||geometry.overflow||geometry.stage.height<80)throw Error(JSON.stringify(geometry));
  await page.screenshot({path:`docs/ui-preview/atlas-${label}.png`,animations:'disabled'});

  // The province sheet sits over the map, stays inside it, and closing it hands the whole map back.
  const layer=await page.locator('.world-layer').boundingBox();
  const {stage}=geometry;
  const point=[Math.min(Math.max(layer.x+layer.width*.59,stage.x+2),stage.right-2),Math.min(Math.max(layer.y+layer.height*.61,stage.y+2),stage.bottom-2)];
  if(!await page.evaluate(([x,y])=>document.querySelector('.world-stage').contains(document.elementFromPoint(x,y)),point))throw Error(`Map click covered at ${label}`);
  await page.mouse.click(...point);
  await page.locator('.world-command-view.intel-open .world-details.visible h3').first().waitFor();
  const dismiss=page.locator('.world-dismiss-intel');
  await dismiss.scrollIntoViewIfNeeded();
  await page.locator('.world-legend summary').waitFor({state:'attached'});
  const sheet=await page.evaluate(()=>{
   const stage=document.querySelector('.world-stage').getBoundingClientRect(),side=document.querySelector('.world-sidebar').getBoundingClientRect(),button=document.querySelector('.world-dismiss-intel'),rect=button.getBoundingClientRect();
   const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
   return {inside:side.left>=stage.left-1&&side.right<=stage.right+1&&side.top>=stage.top-1&&side.bottom<=stage.bottom+1,reachable:button.contains(hit),hit:hit&&`${hit.tagName}.${hit.className}`,side:{x:side.x,y:side.y,right:side.right,bottom:side.bottom},overflow:document.documentElement.scrollWidth>innerWidth};
  });
  if(!sheet.inside||!sheet.reachable||sheet.overflow)throw Error(`${label} ${JSON.stringify(sheet)}`);
  await page.screenshot({path:`docs/ui-preview/atlas-detail-${label}.png`,animations:'disabled'});
  await dismiss.click();
  await page.locator('.world-sidebar').waitFor({state:'hidden'});
  if(await page.locator('.world-details.visible').count())throw Error(`Province sheet stayed open at ${label}`);
  world.push({label,atlas:hasAtlas,sheet:box(sheet.side)});
 }
 if(errors.length||missing.length)throw Error(JSON.stringify({errors,missing}));
 return {army,world,errors,missing};
}
