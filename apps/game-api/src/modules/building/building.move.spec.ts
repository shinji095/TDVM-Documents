import {describe,it,expect,vi} from 'vitest';
import {BuildingService} from './building.service';
const config={city:{map:{width:10,height:10},outer_ring:1},buildings:{footprints:{TOWN_HALL:{width:2,height:2},WAREHOUSE:{width:1,height:1},SAWMILL:{width:1,height:1}}}};
function fixture(){
 const rows=[{id:'hall',cityId:'city',buildingCode:'TOWN_HALL',area:'CITY',level:3,gridX:4,gridY:4},{id:'store',cityId:'city',buildingCode:'WAREHOUSE',area:'CITY',level:2,gridX:1,gridY:1},{id:'mine',cityId:'city',buildingCode:'SAWMILL',area:'REGION',level:2,gridX:3,gridY:4}];
 const tx:any={$executeRaw:vi.fn(),building:{findMany:vi.fn(async()=>rows),update:vi.fn(async({where,data})=>Object.assign(rows.find(r=>r.id===where.id)!,data))},constructionQueue:{findFirst:vi.fn(async()=>null)}};
 const db:any={city:{findUnique:vi.fn(async()=>({id:'city'}))},$transaction:async(fn:any)=>fn(tx)};
 const resources={deductResources:vi.fn(),addResources:vi.fn()};
 const service=new BuildingService(db,resources as any);
 vi.spyOn(service,'settleConstruction').mockResolvedValue(undefined);
 vi.spyOn(service,'loadGameConfig').mockResolvedValue(config as any);
 return {service,rows,tx,resources};
}
describe('city building relocation',()=>{
 it('persists a partially overlapping move of its own footprint without changing level or resources',async()=>{
  const {service,rows,resources,tx}=fixture();
  await service.move('owner','hall',3,4);
  expect(rows[0]).toMatchObject({gridX:3,gridY:4,level:3});
  expect(tx.building.update).toHaveBeenCalledWith({where:{id:'hall'},data:{gridX:3,gridY:4}});
  expect(resources.deductResources).not.toHaveBeenCalled();expect(resources.addResources).not.toHaveBeenCalled();
 });
 it('ignores private Region coordinates when checking City occupancy',async()=>{
  const {service,rows}=fixture();await service.move('owner','store',3,4);expect(rows[1]).toMatchObject({gridX:3,gridY:4});
 });
 it.each([[0,0],[9,9],[-1,2]])('rejects overlap or out-of-bounds destination (%s,%s)',async(x,y)=>{
  const {service,tx}=fixture();if(x===0&&y===0)await expect(service.move('owner','hall',x,y)).rejects.toThrow();else await expect(service.move('owner','hall',x,y)).rejects.toThrow();expect(tx.building.update).not.toHaveBeenCalled();
 });
 it('rejects another owner, fixed Region mines, and unfinished construction',async()=>{
  const {service,tx,rows}=fixture();
  await expect(service.move('owner','foreign',2,2)).rejects.toThrow('Building not found');
  await expect(service.move('owner','mine',2,2)).rejects.toThrow('Mỏ tài nguyên');
  tx.constructionQueue.findFirst.mockResolvedValue({id:'queue'});
  await expect(service.move('owner','hall',2,2)).rejects.toThrow('Chờ công trình');
  tx.constructionQueue.findFirst.mockResolvedValue(null);rows[0].level=0;
  await expect(service.move('owner','hall',2,2)).rejects.toThrow('Chờ công trình');
  expect(tx.building.update).not.toHaveBeenCalled();
 });
});
