import {expect,it,vi} from 'vitest';
import {kandraLogin} from '../features/map/kandra-login.js';

const skills='rule_skills?select=*&order=type.asc,name.asc';
const spells='rule_spells?select=*&order=sort_order.asc,name.asc';
const bundle={rule_skills:[{id:2},{id:1}],rule_spells:[]};
const start=login=>login.run(()=>Promise.all([login.read(skills,{}),login.read(spells,{})]));

it('batches just the matching login reads and never caches another login',async()=>{
  const send=vi.fn().mockResolvedValue(bundle);
  const login=kandraLogin(()=>1,send);
  const pending=start(login);
  expect(login.read(skills,{})).toBeNull();
  expect(await pending).toEqual([bundle.rule_skills,[]]);
  expect(send).toHaveBeenCalledExactlyOnceWith('rpc/kandra_login_rules',{method:'POST',body:'{}'});
  await start(login);
  expect(send).toHaveBeenCalledTimes(2);
});

it('ignores a non-Kandra session, changed filters, writes and custom options',()=>{
  const send=vi.fn();
  const off=kandraLogin(()=>null,send);
  expect(off.run(()=>off.read(skills,{}))).toBeNull();
  const login=kandraLogin(()=>1,send);
  login.run(()=>{
    expect(login.read(skills+'&limit=1',{})).toBeNull();
    expect(login.read(skills,{method:'PATCH'})).toBeNull();
    expect(login.read(skills,{signal:new AbortController().signal})).toBeNull();
    expect(login.read('rule_sound_cues?select=*',{})).toBeNull();
  });
  expect(send).not.toHaveBeenCalled();
});

it('requests a lone catalogue separately even after a synchronous setup error',async()=>{
  const send=vi.fn().mockResolvedValue([]);
  const login=kandraLogin(()=>1,send);
  expect(()=>login.run(()=>{throw Error('setup');})).toThrow('setup');
  await login.run(()=>login.read(skills,{}));
  expect(send).toHaveBeenCalledExactlyOnceWith(skills);
});

it.each(['missing','partial','malformed'])('falls back to the original reads for a %s response',async reason=>{
  const send=vi.fn(path=>[path]);
  if(reason==='missing')send.mockRejectedValueOnce({status:404});
  else send.mockResolvedValueOnce(reason==='partial'?{rule_skills:[]}:{...bundle,rule_spells:null});
  const login=kandraLogin(()=>1,send);
  expect(await start(login)).toEqual([[skills],[spells]]);
  expect(send).toHaveBeenCalledTimes(3);
});

it.each([{status:401},{status:403},{name:'AbortError'}])('does not retry after %o',async error=>{
  const send=vi.fn().mockRejectedValue(error);
  await expect(start(kandraLogin(()=>1,send))).rejects.toBe(error);
  expect(send).toHaveBeenCalledTimes(1);
});

it.each(['before','during'])('discards a changed session %s the read without falling back',async when=>{
  let scope=1;
  const send=vi.fn(()=>{scope++;return bundle;});
  const pending=start(kandraLogin(()=>scope,send));
  if(when==='before')scope++;
  await expect(pending).rejects.toHaveProperty('name','AbortError');
  expect(send).toHaveBeenCalledTimes(when==='before'?0:1);
});
