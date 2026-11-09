/** Build a native-scale contact sheet from the same kit metadata the game consumes. */
import {chromium} from 'playwright';
import {mkdir} from 'node:fs/promises';
const out=process.env.BUILDING_SCREENSHOTS??'/private/tmp/civ-building-review';await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true});const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1});
try{
 await page.goto('http://localhost:5173/interface-review.html');
 await page.evaluate(()=>{document.body.innerHTML='<main id="sheet"></main>';document.head.insertAdjacentHTML('beforeend',`<style>body{margin:0;background:#12241e;color:#eddfbc;font:13px sans-serif}#sheet{display:grid;grid-template-columns:150px repeat(6,1fr);gap:1px;padding:20px}h1{grid-column:1/-1;font:24px Georgia;margin:4px 0 18px}.cell{height:205px;position:relative;background:#253a29;overflow:hidden;border:1px solid #82724b}canvas{position:absolute;inset:0;width:100%;height:180px}.label{position:absolute;bottom:5px;left:5px;right:5px;text-align:center}.civ{padding:70px 10px 0;color:#d8bc74;font:20px Georgia}.portrait{width:60px;height:70px;object-fit:cover;display:block;margin-top:12px}</style>`);});
 for(const era of ['dark','feudal','castle','empire']){
  await page.evaluate(async era=>{
   const root=document.querySelector('#sheet');root.innerHTML=`<h1>Building materials · ${era} · native scale (0.5 source pixels)</h1>`;
   const grass=new Image();grass.src='/assets/world/detail/grass.jpg';await grass.decode();
   for(const civ of ['rome','egypt','persia','zhongguo']){
    const kit=await(await fetch(`/assets/civilizations/${civ}/rendered/kit.json`)).json();
    const title=document.createElement('div');title.className='civ';title.textContent=civ.toUpperCase();root.append(title);
    for(const code of ['TOWN_HALL','BARRACKS','HOLY_PLACE','SAWMILL','GOLD_MINE',era==='empire'?'CASTLE':'TRADE_POST']){
     const sprite=kit.eras[era].buildings[code];const cell=document.createElement('div');cell.className='cell';
     const canvas=document.createElement('canvas');canvas.width=225;canvas.height=180;const ctx=canvas.getContext('2d');ctx.drawImage(grass,0,0,225,180);
     const img=new Image();img.src=`/assets/civilizations/${civ}/rendered/${sprite.file}`;await img.decode();
     const b=sprite.bounds,w=(b.right-b.left)*.5,h=(b.bottom-b.top)*.5;
     const fit=Math.min(1,210/w,170/h);ctx.drawImage(img,b.left,b.top,b.right-b.left,b.bottom-b.top,(225-w*fit)/2,175-h*fit,w*fit,h*fit);
     const label=document.createElement('div');label.className='label';label.textContent=code;cell.append(canvas,label);root.append(cell);
    }
   }
  },era);
  await page.screenshot({path:`${out}/family-${era}.png`,fullPage:true});
 }
 console.log(JSON.stringify({ok:true,sheets:4,path:out}));
}finally{await browser.close();}
