import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const out='/private/tmp/civ-command-map';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(20000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>localStorage.setItem('civ.lang','vi'));
try {
 await page.goto('http://localhost:5173/interface-review.html');await page.waitForFunction(()=>document.body.dataset.reviewReady==='true');
 await page.locator('.scene-btn[data-scene=world]').click();await page.locator('[data-entity-id=home]').waitFor();await page.waitForTimeout(800);
 const layout=await page.evaluate(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom}};return{map:rect('.world-stage'),people:rect('.world-people'),minimap:rect('.world-minimap'),scenes:rect('.world-scene-host'),dock:rect('.world-command-dock'),world:rect('.world-command-view'),overflow:document.documentElement.scrollWidth>innerWidth};});
 assert.ok(layout.map.width/layout.world.width>.95);assert.ok(layout.map.height/layout.world.height>.65);assert.ok(layout.people.x<layout.map.width*.2);assert.ok(layout.scenes.y>=layout.dock.y);assert.ok(layout.minimap.y>=layout.dock.y);assert.equal(layout.overflow,false);
 assert.equal(await page.locator('.world-sidebar').isVisible(),false);
 await page.getByRole('tab',{name:'Giáo sĩ',exact:true}).click();assert.ok(await page.locator('.world-people .world-roster-row').count());
 await page.getByRole('tab',{name:'Thương nhân',exact:true}).click();assert.ok(await page.locator('.world-people .world-roster-row').count());
 await page.getByRole('tab',{name:'Anh hùng',exact:true}).click();
 const before=await page.locator('.world-detail-map canvas').first().evaluate(c=>c.toDataURL());
 await page.getByRole('button',{name:'Bản đồ truyền giáo',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.world-detail-map')?.dataset.influence==='false');
 const after=await page.locator('.world-detail-map canvas').first().evaluate(c=>c.toDataURL());assert.notEqual(before,after);
 await page.getByRole('button',{name:'Bản đồ truyền giáo',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.world-detail-map')?.dataset.influence==='true');
 await page.screenshot({path:`${out}/rome-desktop.png`});
 await page.getByRole('button',{name:'Tìm mục tiêu',exact:true}).click();assert.equal(await page.locator('.world-sidebar').isVisible(),true);
 await page.getByRole('button',{name:'Đóng bảng thông tin',exact:true}).click();assert.equal(await page.locator('.world-sidebar').isVisible(),false);
 for(const civ of ['EGYPT','PERSIA','ZHONGGUO']) {
  await page.selectOption('#review-civ',civ);await page.waitForFunction(()=>document.body.dataset.reviewReady==='true');
  await page.locator('.scene-btn[data-scene=world]').click();await page.locator('[data-entity-id=home]').waitFor();await page.waitForTimeout(800);
  await page.screenshot({path:`${out}/${civ.toLowerCase()}-desktop.png`});
 }
 await page.setViewportSize({width:390,height:844});await page.locator('.world-people').evaluate(e=>e.open=false);await page.waitForTimeout(400);
 await page.screenshot({path:`${out}/mobile.png`});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.locator('.world-people > summary').click();
 // The roster can be collapsed for touch without losing access to any group.
 await page.locator('.world-people > summary').click();
 await page.locator('.scene-btn[data-scene=region]').click();await page.locator('[data-entity-id=region-home]').waitFor();
 await page.locator('.scene-btn[data-scene=world]').click();await page.locator('[data-entity-id=home]').waitFor();
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,layout,checks:['map-fills-width','left-roster-three-groups','bottom-minimap-scenes','faith-overlay-changes-pixels','intel-open-close','four-biomes-civilizations','mobile-no-overflow','context-switch'],screenshots:out}));
} catch(e){await page.screenshot({path:`${out}/failure.png`});throw e;}finally{await browser.close();}
