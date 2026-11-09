async page => {
 const errors=[],missing=[],apiRequests=[];page.on('request',r=>{if(r.url().includes('/api/v1/'))apiRequests.push(r.url());});page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&r.url().includes('/assets/'))missing.push(r.url());});
 await page.goto('http://localhost:5173/interface-review.html');await page.waitForFunction(()=>document.body.dataset.reviewReady==='true');
 await page.setViewportSize({width:1440,height:900});await page.locator('.scene-btn[data-scene=world]').click();
 await page.getByRole('button',{name:'Toàn thế giới',exact:true}).click();await page.locator('.world-place.siege-city').first().waitFor();
 const pixels=await page.evaluate(async()=>{
  const {territoryPixels,TERRITORY_COLORS}=await import('/src/ui/components/territory-map.ts');const w=24,h=16,ids=new Uint8ClampedArray(w*h*4);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++)ids[(y*w+x)*4]=x<12?1:2;
  const regions=[{code:1,province:'a',owner:'ROME'},{code:2,province:'b',owner:'EGYPT'}],view={mode:'political',hovered:0,pinned:0,focusedOwner:null,provinceBorders:false,plotBorders:false};
  const sample=(data,x=6,y=8)=>[...data.slice((y*w+x)*4,(y*w+x)*4+4)];
  const political=sample(territoryPixels(ids,w,h,regions,view));const terrain=sample(territoryPixels(ids,w,h,regions,{...view,mode:'terrain'}));
  const changed=sample(territoryPixels(ids,w,h,[{...regions[0],owner:'EGYPT'},regions[1]],view));
  const sea=sample(territoryPixels(ids,w,h,regions,view),0,0),border=sample(territoryPixels(ids,w,h,regions,view),11,8);
  if(political[3]<200||terrain[3]>80||political.slice(0,3).join()!=TERRITORY_COLORS.ROME.join()||changed.slice(0,3).join()!=TERRITORY_COLORS.EGYPT.join()||sea[3]!==0||border[3]!==255)throw Error(JSON.stringify({political,terrain,changed,sea,border}));
  return {political,terrain,changed,sea,border};
 });
 await page.getByRole('button',{name:'Địa hình',exact:true}).click();if(await page.locator('.world-map-overlay').getAttribute('data-map-mode')!=='terrain')throw Error('Terrain mode');
 await page.getByRole('button',{name:'Lãnh thổ',exact:true}).click();
 await page.locator('.world-owner-button[data-owner=ROME]').click();if(await page.locator('.world-owner-button[data-owner=ROME]').getAttribute('aria-pressed')!=='true')throw Error('Country focus');
 await page.getByRole('button',{name:'Xem toàn bản đồ',exact:true}).click();
 await page.locator('.world-layer-controls summary').click();await page.locator('input[data-map-layer=camps]').uncheck();if(!await page.locator('.world-map-overlay').evaluate(e=>e.classList.contains('hide-camps')))throw Error('Layer hide');
 await page.locator('input[data-map-layer=camps]').check();await page.locator('.world-layer-controls summary').click();
 await page.locator('.world-atlas summary').click();await page.getByRole('searchbox',{name:'Tìm địa điểm trên bản đồ'}).fill('Londinium');
 if(await page.locator('.world-atlas-entry').count()!==1)throw Error('Place search');await page.locator('.world-atlas-entry').click();await page.locator('.world-details .siege-card').waitFor();
 await page.getByRole('searchbox',{name:'Tìm địa điểm trên bản đồ'}).fill('');await page.getByRole('combobox',{name:'Loại địa điểm'}).selectOption('zones');if(await page.locator('.world-atlas-entry').count()!==18)throw Error('Live contested zone list');
 await page.getByRole('combobox',{name:'Quốc gia kiểm soát'}).selectOption('ROME');if(!await page.locator('.world-atlas-entry').count())throw Error('Owner filter');
 await page.getByRole('combobox',{name:'Quốc gia kiểm soát'}).selectOption('');
 const original=await page.locator('.world-atlas-entry[data-place-key=province-mauretania]').textContent();
 const sampleCanvas=()=>page.locator('.world-tint').evaluate(canvas=>[...canvas.getContext('2d').getImageData(758,306,1,1).data]);
 const beforePixel=await sampleCanvas();
 const romeCount=await page.locator('.world-owner-button[data-owner=ROME] .world-legend-count').textContent();
 await page.evaluate(async()=>{const apiUrl=performance.getEntriesByType('resource').find(r=>r.name.includes('/src/services/api/guild-api.ts')).name;const {guildApi}=await import(apiUrl);const original=guildApi.zones;guildApi.zones=async()=>{const data=await original();data.zones.find(z=>z.code==='mauretania').owner={civilization:'EGYPT',guildId:'changed',guildName:'Nile chiếm đóng'};return data;};const busUrl=performance.getEntriesByType('resource').find(r=>r.name.includes('/src/app/event-bus.ts')).name;const {eventBus}=await import(busUrl);eventBus.emit('progress:changed',{finished:false});});
 await page.locator('.world-atlas-entry[data-place-key=province-mauretania]').filter({hasText:'Nile chiếm đóng'}).waitFor();
 if(await page.locator('.world-legend').count()!==1)throw Error('Duplicate legend after capture');
 const captured=await page.locator('.world-atlas-entry[data-place-key=province-mauretania]').textContent();
 const afterPixel=await sampleCanvas();
 const changedCount=await page.locator('.world-owner-button[data-owner=ROME] .world-legend-count').textContent();
 if(beforePixel.join()===afterPixel.join()||romeCount===changedCount)throw Error('Visible canvas/count did not update with occupation');
 await page.getByRole('searchbox',{name:'Tìm địa điểm trên bản đồ'}).fill('not-a-real-place');if(!await page.locator('.world-atlas .empty-state').isVisible())throw Error('Empty search');
 await page.locator('.world-map-overlay .side-panel-close').click();
 for(const [width,height]of [[1440,900],[1024,768],[390,844],[320,568],[844,390]]){
  await page.setViewportSize({width,height});await page.locator('.scene-btn[data-scene=world]').click();await page.getByRole('button',{name:'Toàn thế giới',exact:true}).click();await page.locator('.world-place.siege-city').first().waitFor();
  await page.getByRole('button',{name:'Xem toàn bản đồ',exact:true}).click();await page.screenshot({path:`docs/ui-preview/political-${width}x${height}.png`,animations:'disabled'});
  await page.locator('.world-atlas summary').click();await page.getByRole('combobox',{name:'Loại địa điểm'}).selectOption('zones');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error(`Overflow ${width}`);
  await page.locator('.world-map-overlay .side-panel-close').click();
 }
 if(errors.length||missing.length||apiRequests.length)throw Error(JSON.stringify({errors,missing,apiRequests}));return{pixels,beforePixel,afterPixel,romeCount,changedCount,apiRequests,original,captured,liveZones:18,duplicateLegends:0,filters:'passed',viewports:5,errors,missing};
}
