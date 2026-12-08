import {describe,expect,it,vi} from 'vitest';
import {createAdventureModuleLoader} from '../features/map/prepared-adventure-capability.js';
const campaign='11111111-1111-1111-1111-111111111111';
const actor={campaign,authenticated:true};
const payload={version:1,campaign_id:campaign,prepared_raster:true};
function setup(read,timeout,isCurrent=()=>true){
 const loadClassic=vi.fn(()=>Promise.resolve('legacy'));
 const loadPrepared=vi.fn(()=>Promise.resolve('modern'));
 const load=createAdventureModuleLoader({read,loadClassic,loadPrepared,timeout,isCurrent});
 return {load,loadClassic,loadPrepared};
}
describe('modern map startup approaches the server before binding either module',()=>{
 it('pins the decision to the active authenticated campaign and binds exactly once',async()=>{
  const read=vi.fn(async()=>payload),{load,loadClassic,loadPrepared}=setup(read);
  await expect(Promise.all([load(actor),load(actor)])).resolves.toEqual(['modern','modern']);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith('rpc/read_prepared_adventure_capability',expect.objectContaining({
    method:'POST',body:JSON.stringify({p_campaign:campaign})
  }));
  expect(loadPrepared).toHaveBeenCalledTimes(1);
  expect(loadClassic).not.toHaveBeenCalled();
 });
 it('never calls the modern read for anonymous or invalid scopes',async()=>{
  for(const actor of [{campaign,authenticated:false},{campaign:'wrong',authenticated:true},null]){
   const read=vi.fn(),{load,loadPrepared}=setup(read);
   await expect(load(actor)).resolves.toBe('legacy');
   expect(read).not.toHaveBeenCalled();
   expect(loadPrepared).not.toHaveBeenCalled();
  }
 });
 it('keeps classic for incompatible, foreign or unreadable capabilities',async()=>{
  for(const read of [async()=>({...payload,version:2}),async()=>({...payload,campaign_id:'wrong'}),
    async()=>({...payload,prepared_raster:false}),async()=>{throw Error('service unavailable');}]){
   const {load,loadPrepared}=setup(read);
   await expect(load(actor)).resolves.toBe('legacy');
   expect(loadPrepared).not.toHaveBeenCalled();
  }
 });
 it('does not apply a capability response after the active campaign changes',async()=>{
  let resolve, selected=campaign;
  const {load,loadPrepared}=setup(()=>new Promise(done=>{resolve=done;}),100,id=>selected===id);
  const pending=load(actor);
  await new Promise(queueMicrotask);
  selected='another';
  resolve(payload);
  await expect(pending).resolves.toBe('legacy');
  expect(loadPrepared).not.toHaveBeenCalled();
 });
 it('cancels a slow check and does not bind a second module after a late success',async()=>{
  let resolve,signal;
  const read=vi.fn((_,opts)=>{signal=opts.signal;return new Promise(done=>{resolve=done;});});
  const {load,loadPrepared}=setup(read,10);
  await expect(load(actor)).resolves.toBe('legacy');
  expect(signal.aborted).toBe(true);
  resolve(payload);
  await expect(load(actor)).resolves.toBe('legacy');
  expect(loadPrepared).not.toHaveBeenCalled();
 });
});
