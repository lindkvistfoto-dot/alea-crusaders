import {it,expect,vi} from 'vitest';
import {savedPosition} from '../scripts/encounter-position-probe.mjs';

it.each([
  [0,{confirmed:410}],
  [1,{confirmed:null,late:7200}],
  [2,{confirmed:null,late:null}]
])('keeps the original deadline after %i timeouts',async(misses,expected)=>{
  const waitForFunction=vi.fn(),dispose=vi.fn();
  for(let i=0;i<misses;i++)waitForFunction.mockRejectedValueOnce({name:'TimeoutError'});
  waitForFunction.mockResolvedValue({jsonValue:async()=>misses?7200:410,dispose});
  const move={id:'a',q:1,r:2,movement_remaining:7};
  expect(await savedPosition({waitForFunction},move,25)).toEqual(expected);
  expect(waitForFunction.mock.calls.map(([,args,{timeout}])=>[args,timeout]))
    .toEqual((misses?[5500,5000]:[5500]).map(ms=>[{move,start:25},ms]));
  expect(dispose).toHaveBeenCalledTimes(misses===2?0:1);
});

it('does not classify a closed test page as missing confirmation',async()=>{
  const waitForFunction=vi.fn().mockRejectedValue(new Error('closed'));
  await expect(savedPosition({waitForFunction},{},0)).rejects.toThrow('closed');
  expect(waitForFunction).toHaveBeenCalledOnce();
});
