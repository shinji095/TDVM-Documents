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
 for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[320,568],[844,390]]) {
  await page.setViewportSize({width,height});
  await page.getByRole('button',{name:'Bản đồ',exact:true}).click();
  await page.locator('.world-legend summary').waitFor();
  await page.locator('.world-terrain').evaluate(img=>img.decode());
  await page.screenshot({path:`docs/ui-preview/atlas-initial-${width}x${height}.png`,animations:'disabled'});
  await page.getByRole('button',{name:'Xem toàn bản đồ',exact:true}).click();
  const geometry=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();const stage=r('.world-stage'),tools=r('.world-tools'),side=r('.world-sidebar');return{width:innerWidth,height:innerHeight,stage:stage.toJSON(),toolsOverlap:tools.bottom>stage.top+1,sideOverlap:stage.left<side.right&&stage.right>side.left&&stage.top<side.bottom&&stage.bottom>side.top,overflow:document.documentElement.scrollWidth>innerWidth};});
  if(geometry.toolsOverlap||geometry.sideOverlap||geometry.overflow||geometry.stage.height<80)throw Error(JSON.stringify(geometry));
  await page.getByRole('button',{name:'Phóng to',exact:true}).click();
  if(await page.locator('.world-zoom').textContent()!=='140%')throw Error('Zoom in failed');
  await page.locator('.world-stage').focus();await page.keyboard.press('+');await page.keyboard.press('ArrowRight');
  if(await page.locator('.world-zoom').textContent()!=='196%')throw Error('Keyboard zoom failed');
  await page.getByRole('button',{name:'Xem toàn bản đồ',exact:true}).click();
  await page.screenshot({path:`docs/ui-preview/atlas-${width}x${height}.png`,animations:'disabled'});
  const layer=await page.locator('.world-layer').boundingBox();
  await page.mouse.click(layer.x+layer.width*.59,layer.y+layer.height*.61);
  await page.locator('.world-details.visible').waitFor();
  const details=await page.locator('.world-details').boundingBox();
  const stage=await page.locator('.world-stage').boundingBox();
  if(details.x<stage.x+stage.width&&details.x+details.width>stage.x&&details.y<stage.y+stage.height&&details.y+details.height>stage.y)throw Error('Province details cover map');
  await page.screenshot({path:`docs/ui-preview/atlas-detail-${width}x${height}.png`,animations:'disabled'});
  await page.locator('.world-map-overlay .side-panel-close').click();world.push(geometry);
 }
 if(errors.length||missing.length)throw Error(JSON.stringify({errors,missing}));
 return {army,world,errors,missing};
}
