import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const output=process.env.BUILDING_SCREENSHOTS??'/private/tmp/civ-building-review';await mkdir(output,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(30000);
const errors=[],missing=[];page.on('console',message=>{if(/Texture.+not found|Invalid frame/i.test(message.text()))errors.push(message.text());});page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400&&r.url().includes('/assets/'))missing.push(r.url());});
await page.addInitScript(()=>localStorage.setItem('civ.lang','vi'));
try{
 await page.goto('http://localhost:5173/interface-review.html');
 await page.waitForFunction(()=>document.body.dataset.reviewReady==='true');
 for(const civ of ['ROME','EGYPT','PERSIA','ZHONGGUO']){
  await page.selectOption('#review-civ',civ);await page.waitForFunction(()=>document.body.dataset.reviewReady==='true');
  await page.waitForTimeout(600);
  await page.screenshot({path:`${output}/city-${civ.toLowerCase()}.png`});
  await page.getByRole('button',{name:'Xây dựng',exact:true}).click();
  const thumbnail=page.locator('.build-panel .art-sprite').first();await thumbnail.waitFor();
  assert.ok((await thumbnail.getAttribute('style')).includes(`/assets/civilizations/${civ.toLowerCase()}/rendered/`));
  await page.screenshot({path:`${output}/build-menu-${civ.toLowerCase()}.png`});
  await page.keyboard.press('Escape');
  const kits=await page.evaluate(async civ=>{
   const kit=await(await fetch(`/assets/civilizations/${civ.toLowerCase()}/rendered/kit.json`)).json();
   return {style:kit.renderStyle,counts:Object.fromEntries(Object.entries(kit.eras).map(([k,v])=>[k,Object.keys(v.buildings).length])),castle:Object.keys(kit.eras).filter(era=>kit.eras[era].buildings.CASTLE)};
  },civ);
  assert.equal(kits.style,'illustrated-materials-v2');assert.deepEqual(kits.castle,['empire']);
  assert.deepEqual(kits.counts,{dark:24,feudal:24,castle:24,empire:25});
  await page.locator('.scene-btn[data-scene=region]').click();
  await page.locator('.region-screen [data-entity-id=region-home]').waitFor();
  await page.waitForTimeout(500);await page.screenshot({path:`${output}/region-${civ.toLowerCase()}.png`});
  await page.locator('.scene-btn[data-scene=world]').click();
  await page.locator('.world-detail-object[data-entity-id=home]').waitFor();
  await page.waitForTimeout(500);await page.screenshot({path:`${output}/world-${civ.toLowerCase()}.png`});
  await page.locator('.scene-btn[data-scene=city]').click();
 }
 await page.setViewportSize({width:390,height:844});await page.locator('.scene-btn[data-scene=region]').click();
 await page.locator('.region-screen [data-entity-id=region-home]').waitFor();await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.screenshot({path:`${output}/region-mobile.png`});
 assert.deepEqual(errors,[]);assert.deepEqual(missing,[]);
 console.log(JSON.stringify({ok:true,civilizations:4,contexts:['city','region','world'],mobile:true,screenshots:output}));
}catch(error){await page.screenshot({path:`${output}/failure.png`});console.error(JSON.stringify({errors,missing}));throw error;}finally{await browser.close();}
