import { chromium, request } from 'playwright';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
const output = '/private/tmp/civ-world-ux'; await mkdir(output, {recursive:true});
const account = JSON.parse(await readFile('/Users/test/TDVM-Documents/.art-cache/world-v2/test-account.json', 'utf8'));
const api = await request.newContext({baseURL:'http://localhost:3000/api/v1/'});
const login = await api.post('auth/login', { data: {email:`${account.username}@example.test`, password:account.password} }); assert.ok(login.ok());
const tokens = (await login.json()).data.tokens;
const headers = {Authorization:`Bearer ${tokens.accessToken}`};
const region = (await (await api.get('region', {headers})).json()).data;
const home = region.home;
const nearby = (await (await api.get(`world/npcs?${new URLSearchParams({x0:Math.max(0,home.x-80),y0:Math.max(0,home.y-80),x1:home.x+80,y1:home.y+80,minLevel:1,maxLevel:100})}`, {headers})).json()).data;
const browser = await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page = await browser.newPage({viewport:{width:1440,height:900}}); page.setDefaultTimeout(20000);
await page.addInitScript(tokens => {localStorage.setItem('civ.lang','vi');localStorage.setItem('civ.accessToken',tokens.accessToken);localStorage.setItem('civ.refreshToken',tokens.refreshToken);localStorage.setItem('civ.expiresAt',String(Date.now()+3600e3));},tokens);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
try {
 await page.goto('http://localhost:5173');await page.locator('.scene-btn[data-scene=world]').click();await page.locator('[data-entity-id=home]').waitFor();
 await page.getByRole('button',{name:'Tìm mục tiêu',exact:true}).click();
 await page.getByRole('button',{name:'Tìm quanh đây',exact:true}).click();await page.locator('.world-target-result').first().waitFor();
 const id=await page.locator('.world-target-result').first().getAttribute('data-target-id');
 const target=nearby.enemies.find(n=>n.id===id);assert.ok(target);assert.ok(Math.hypot(target.x-home.x,target.y-home.y)<=80);
 await page.locator('.world-target-result').first().click();
 await page.waitForFunction(route=>document.querySelector('.world-detail-map')?.dataset.route===route,`${home.x}:${home.y}->${target.x}:${target.y}`);
 assert.ok((await page.locator('.world-route-summary').innerText()).startsWith(target.distance.toFixed(1)));
 await page.waitForTimeout(600);await page.screenshot({path:`${output}/target-live.png`});
 assert.deepEqual(errors,[]);console.log(JSON.stringify({ok:true,checks:['real-api-bounded-search','route-endpoints-match-server','distance-matches-server'],screenshot:`${output}/target-live.png`}));
} finally {await browser.close();await api.dispose();}
