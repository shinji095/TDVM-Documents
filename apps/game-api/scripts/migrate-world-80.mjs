#!/usr/bin/env node
// Backed-up, atomic v2 -> v3 world migration. Private City/Region grids and timers are untouched.
// node --env-file=.env scripts/migrate-world-80.mjs [--apply]
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PrismaClient} from '@prisma/client';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const meta=read('../../web-game/tools/world-source/v3/migration.json');
const old=read('../../web-game/tools/world-source/v2/world.json');
const plots=read('../src/modules/army/world-plots.json').provinces;
const configs=['seed','fasttest'].map(v=>read(`../../../docs/GAME_CONFIG.${v}.json`));
const apply=process.argv.includes('--apply'),db=new PrismaClient();
const capital={ROME:'italia',EGYPT:'ha_ai_cap',PERSIA:'ba_tu',ZHONGGUO:'quan_trung'};
const select=(xs,keys)=>xs.map(x=>Object.fromEntries(keys.map(k=>[k,x[k]])));
try{await db.$transaction(async tx=>{
 await tx.$executeRaw`SELECT pg_advisory_xact_lock(73412089)`;
 const versions=await tx.gameConfigVersion.findMany();
 if(!versions.length)throw Error('Database is not configured.');
 if(versions.every(v=>v.config.world.population.revision===3)){console.log('Already at v3; no changes.');return;}
 if(versions.some(v=>v.config.world.population.revision!==2||![1,2].includes(v.version)))throw Error('Expected config versions 1 and 2, both at World revision 2.');
 const cities=await tx.city.findMany({include:{player:{include:{civilization:true}}}});
 const temples=await tx.temple.findMany(),outposts=await tx.outpost.findMany();
 const agents=await tx.agent.findMany({where:{fromX:{not:null}}});
 const marches=await tx.march.findMany({where:{coordinateSpace:'WORLD'}});
 const wars=await tx.zoneWar.findMany(),npcs=await tx.nPCEnemy.findMany({select:{id:true,code:true}});
 const held=await tx.zone.findMany(),heldCities=await tx.siegeCity.findMany();
 const siegeCodes=new Set(configs[0].sieges.cities.map(c=>c.code));
 for(const code of [...held.map(z=>z.code),...outposts.map(o=>o.zoneCode)])if(!plots[code])throw Error(`Unmapped held region: ${code}`);
 for(const c of heldCities)if(!siegeCodes.has(c.code))throw Error(`Unmapped held city: ${c.code}`);
 for(const w of wars)if(w.status!=='DONE'&&!(w.kind==='SIEGE'?siegeCodes.has(w.zoneCode):plots[w.zoneCode]))throw Error(`Unmapped active war: ${w.id}`);
 const reserved=new Set([...configs[0].trade.places,...configs[0].npc_enemies.definitions].map(p=>`${p.x}:${p.y}`));
 for(const p of Object.values(plots))reserved.add(p.center.join(':'));
 const cityPoints=[],cityPositions=new Map(),positions=new Map();
 function allocate(x,y,key,zone,civ,spacing=false){
  const nearest=old.provinces.reduce((best,p)=>Math.hypot(p.x-x/3200,p.y-y/1648)<Math.hypot(best.x-x/3200,best.y-y/1648)?p:best);
  let province=zone??meta.provinceAliases[nearest.id];
  if(!province||(civ&&plots[province].owner!==civ))province=capital[civ]??'italia';
  const candidates=plots[province].plots,start=createHash('sha256').update(key).digest().readUInt32BE()%candidates.length;
  for(let i=0;i<candidates.length;i++){
   const p=candidates[(start+i)%candidates.length];
   if(reserved.has(p.join(':'))||(spacing&&cityPoints.some(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<12)))continue;
   reserved.add(p.join(':'));if(spacing)cityPoints.push(p);return p;
  }throw Error(`No free position: ${key}`);
 }
 const cityUpdates=[];
 for(const c of cities){if(c.worldX===null)continue;const p=allocate(c.worldX,c.worldY,c.id,null,c.player.civilization?.code,true);cityPositions.set(c.id,p);positions.set(`${c.worldX}:${c.worldY}`,p);cityUpdates.push({id:c.id,worldX:p[0],worldY:p[1]});}
 const templeUpdates=temples.map(t=>{const p=(t.isHome&&cityPositions.get(t.cityId))||allocate(t.x,t.y,t.id);positions.set(`${t.x}:${t.y}`,p);return{id:t.id,x:p[0],y:p[1]};});
 const outpostUpdates=outposts.map(o=>{const p=allocate(o.x,o.y,o.id,o.zoneCode);positions.set(`${o.x}:${o.y}`,p);return{id:o.id,x:p[0],y:p[1]};});
 const places=new Map(configs[0].trade.places.map(p=>[p.code,p]));
 for(const p of read('../../web-game/tools/world-source/v2/locations.json').trade){const q=places.get(p.code);if(q)positions.set(`${p.x}:${p.y}`,[q.x,q.y]);}
 const mapped=(x,y,key)=>{const k=`${x}:${y}`;if(!positions.has(k))positions.set(k,allocate(x,y,key));return positions.get(k);};
 const agentUpdates=agents.map(a=>{const p=mapped(a.fromX,a.fromY,a.id);return{id:a.id,fromX:p[0],fromY:p[1]};});
 const npcCodes=new Map(npcs.map(n=>[n.id,n.code])),warById=new Map(wars.map(w=>[w.id,w]));
 const marchUpdates=marches.map(m=>{
  const from=mapped(m.fromX,m.fromY,m.id+'from');let to,targetName=m.targetName;
  if(m.targetCityId)to=cityPositions.get(m.targetCityId);
  if(!to&&m.npcEnemyId)to=meta.npcPositions[npcCodes.get(m.npcEnemyId)];
  if(!to&&m.zoneWarId){const w=warById.get(m.zoneWarId);if(w?.kind==='SIEGE'){const p=places.get(w.zoneCode);if(p){to=[p.x,p.y];targetName=p.name;}}else if(w)to=plots[w.zoneCode]?.center;}
  if(!to&&m.outpostId){const o=outpostUpdates.find(o=>o.id===m.outpostId);if(o)to=[o.x,o.y];}
  to??=mapped(m.toX,m.toY,m.id+'to');return{id:m.id,fromX:from[0],fromY:from[1],toX:to[0],toY:to[1],targetName};
 });
 console.log(JSON.stringify({mode:apply?'apply':'dry-run',cities:cityUpdates.length,temples:templeUpdates.length,outposts:outpostUpdates.length,agents:agentUpdates.length,marches:marchUpdates.length,regions:80,forts:52}));
 if(!apply)return;
 const backup=new URL(`../../../.art-cache/world-v3/backup-${Date.now()}.json`,import.meta.url);mkdirSync(new URL('.',backup),{recursive:true});
 writeFileSync(backup,JSON.stringify({versions,cities:select(cities,['id','worldX','worldY']),temples:select(temples,['id','x','y']),outposts:select(outposts,['id','x','y']),agents:select(agents,['id','fromX','fromY']),marches:select(marches,['id','fromX','fromY','toX','toY','targetName'])}),{mode:0o600});
 for(const c of cityUpdates)await tx.city.update({where:{id:c.id},data:{worldX:-c.worldX-1,worldY:-c.worldY-1}});
 for(const [model,updates]of[[tx.temple,templeUpdates],[tx.outpost,outpostUpdates]])for(const p of updates)await model.update({where:{id:p.id},data:{x:-p.x-1,y:-p.y-1}});
 for(const [model,updates]of[[tx.city,cityUpdates],[tx.temple,templeUpdates],[tx.outpost,outpostUpdates],[tx.agent,agentUpdates],[tx.march,marchUpdates]])for(const {id,...data}of updates)await model.update({where:{id},data});
 for(const v of versions)await tx.gameConfigVersion.update({where:{id:v.id},data:{config:configs[v.version-1]}});
 console.log('Committed World v3; backup: '+backup.pathname);
},{timeout:120000,maxWait:10000});}catch(e){console.error(e.message);process.exitCode=1;}finally{await db.$disconnect();}
