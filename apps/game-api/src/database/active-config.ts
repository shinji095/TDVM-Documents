/** Collapse hot HUD/map config reads across modules; external edits become visible within one second. */
const cache=new WeakMap<object,{expires:number;value:Promise<any>}>();
export function activeGameConfig(db:any):Promise<any>{
 const existing=cache.get(db),now=Date.now();
 if(existing&&existing.expires>now)return existing.value;
 const entry={expires:Infinity,value:Promise.resolve(null) as Promise<any>};
 entry.value=Promise.resolve().then(()=>db.gameConfigVersion.findFirst({where:{status:'ACTIVE'},orderBy:{version:'desc'}})).then(version=>{
  if(!version)throw new Error('No active game configuration found');
  entry.expires=Date.now()+1000;return version.config;
 }).catch(error=>{if(cache.get(db)===entry)cache.delete(db);throw error;});
 cache.set(db,entry);return entry.value;
}
