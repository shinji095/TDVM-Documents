#!/usr/bin/env node
// Apply regenerated v3 geography/config together with existing march endpoints.
// Stop the local API first. Dry run by default; --apply writes an atomic backup + update.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {PrismaClient} from '@prisma/client';
import regionGuard from './region-config-guard.cjs';
const configs=['seed','fasttest'].map(v=>JSON.parse(readFileSync(new URL(`../../../docs/GAME_CONFIG.${v}.json`,import.meta.url))));
const db=new PrismaClient(),apply=process.argv.includes('--apply');
try { await db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(73412089)`;
  const versions=await tx.gameConfigVersion.findMany();
  if(!versions.length||versions.some(v=>![1,2].includes(v.version)||v.config.world.population.revision!==3))throw Error('Migrate to World v3 first.');
  await regionGuard.assertRegionConfigCompatible(tx,configs);
  const active=versions.find(v=>v.status==='ACTIVE')??versions[0];
  const next=configs[active.version-1],relocations=new Map();
  for(const [before,after] of [[active.config.npc_enemies.definitions,next.npc_enemies.definitions],[active.config.trade.places,next.trade.places]]){
    const byCode=new Map(after.map(p=>[p.code,p]));
    for(const p of before){const q=byCode.get(p.code);if(q&&(q.x!==p.x||q.y!==p.y))relocations.set(`${p.x}:${p.y}`,q);}
  }
  const marches=await tx.march.findMany({where:{coordinateSpace:'WORLD'},select:{id:true,fromX:true,fromY:true,toX:true,toY:true}});
  const agents=await tx.agent.findMany({where:{fromX:{not:null}},select:{id:true,fromX:true,fromY:true}});
  const updates=marches.flatMap(m=>{
    const f=relocations.get(`${m.fromX}:${m.fromY}`),t=relocations.get(`${m.toX}:${m.toY}`);
    return f||t?[{id:m.id,...(f?{fromX:f.x,fromY:f.y}:{}),...(t?{toX:t.x,toY:t.y}:{})}]:[];
  });
  const agentUpdates=agents.flatMap(a=>{const p=relocations.get(`${a.fromX}:${a.fromY}`);return p?[{id:a.id,fromX:p.x,fromY:p.y}]:[];});
  console.log({mode:apply?'apply':'dry-run',relocatedPlaces:relocations.size,marches:updates.length,agents:agentUpdates.length});
  if(!apply)return;
  const backup=new URL(`../../../.art-cache/world-v3/sync-${Date.now()}.json`,import.meta.url);
  mkdirSync(new URL('.',backup),{recursive:true});writeFileSync(backup,JSON.stringify({versions,marches,agents}),{mode:0o600});
  for(const v of versions)await tx.gameConfigVersion.update({where:{id:v.id},data:{config:configs[v.version-1]}});
  for(const {id,...data}of updates)await tx.march.update({where:{id},data});
  for(const {id,...data}of agentUpdates)await tx.agent.update({where:{id},data});
  for(const npc of [...configs[0].npc_enemies.definitions,...(configs[0].region?.mobs??[])]){
    const data={name:npc.name,level:npc.level,composition:npc.composition,rewards:npc.rewards,isActive:npc.is_active};
    await tx.nPCEnemy.upsert({where:{code:npc.code},update:data,create:{code:npc.code,...data}});
  }
  console.log('World v3 synced; backup: '+backup.pathname);
},{timeout:120000,maxWait:10000}); }catch(e){console.error(e.message);process.exitCode=1;}finally{await db.$disconnect();}
