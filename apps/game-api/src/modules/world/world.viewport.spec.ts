import {describe,it,expect,vi} from 'vitest';
import {WorldService} from './world.service';
function fixture(){
 const definitions=Array.from({length:420},(_,i)=>({code:`NPC_${i}`,x:1400+i,y:600,level:1,kind:'CAMP',recommended:{quantity:10,units:['INFANTRY']}}));
 const config={npc_enemies:{definitions,victory_cooldown_seconds:60},items:{definitions:[]},world:{march:{seconds_per_tile:12,min_seconds:60}},progression:{glory:{battle_victory_per_npc_level:3}}};
 const db:any={city:{findUnique:vi.fn(async()=>({id:'home',worldX:1500,worldY:600}))},gameConfigVersion:{findFirst:async()=>({config})},battle:{groupBy:async()=>[]},nPCEnemy:{findMany:vi.fn(async({where})=>definitions.filter(d=>where.code.in.includes(d.code)).map(d=>({...d,id:d.code,name:d.code,composition:{INFANTRY:10},rewards:{WOOD:10}})))}};
 const service=new WorldService(db,{launchPoints:async()=>[{x:1500,y:600}]} as any,{lairStatus:async()=>({dailyLimit:10})} as any);
 return {service,db,config};
}
describe('World viewport NPC loading',()=>{
 it('fetches only targets inside the viewport while retaining the global count',async()=>{
  const {service,db}=fixture();const result=await service.getNPCEnemies('player',undefined,undefined,{x0:1500,y0:590,x1:1550,y1:610});
  expect(result.total).toBe(420);expect(result.enemies).toHaveLength(51);
  expect(result.enemies.every(n=>n.x>=1500&&n.x<=1550&&n.y===600)).toBe(true);
  expect(db.nPCEnemy.findMany.mock.calls[0][0].where.code.in).toHaveLength(51);
 });
 it('caps broad requests at 300 and selects nearest targets first',async()=>{
  const {service}=fixture();const result=await service.getNPCEnemies('player');
  expect(result.enemies).toHaveLength(300);expect(result.truncated).toBe(true);expect(result.enemies.some(n=>n.x===1500)).toBe(true);
 });
 it('rejects invalid bounds instead of sending NaN to the database',async()=>{
  const {service,db}=fixture();await expect(service.getNPCEnemies('player',undefined,undefined,{x0:NaN,y0:0,x1:1,y1:1})).rejects.toThrow('Invalid map bounds');expect(db.nPCEnemy.findMany).not.toHaveBeenCalled();
 });
 it('does not expose private Region templates in World',async()=>{
  const {service,config}=fixture();config.npc_enemies.definitions[0].kind='REGION';const result=await service.getNPCEnemies('player');expect(result.total).toBe(419);expect(result.enemies.some(n=>n.code==='NPC_0')).toBe(false);
 });
});
