import {describe,it,expect,vi,afterEach} from 'vitest';
import {activeGameConfig} from './active-config';
afterEach(()=>vi.useRealTimers());
describe('active config read budget',()=>{
 it('coalesces concurrent reads and refreshes after the short TTL',async()=>{
  vi.useFakeTimers();const read=vi.fn().mockResolvedValue({config:{revision:1}}),db={gameConfigVersion:{findFirst:read}};
  const values=await Promise.all(Array.from({length:1000},()=>activeGameConfig(db)));
  expect(read).toHaveBeenCalledTimes(1);expect(values.every(v=>v.revision===1)).toBe(true);
  read.mockResolvedValue({config:{revision:2}});await vi.advanceTimersByTimeAsync(1001);
  expect(await activeGameConfig(db)).toEqual({revision:2});expect(read).toHaveBeenCalledTimes(2);
 });
 it('does not cache a failed database read',async()=>{
  const read=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({config:{ok:true}}),db={gameConfigVersion:{findFirst:read}};
  await expect(activeGameConfig(db)).rejects.toThrow('offline');expect(await activeGameConfig(db)).toEqual({ok:true});
 });
});
