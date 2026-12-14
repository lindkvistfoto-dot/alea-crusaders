import {describe,it,expect,vi,afterEach} from 'vitest';
import {armAt,measure,sendStep,summarize} from '../scripts/step26.mjs';

const input=()=>({arm:'client',start:1000,requestMs:241,transaction:8000,
  frames:Array.from({length:6},(_,i)=>[{frame:1200+i*10,sentAt:8140,source:'push',cueId:'same'}]),
  confirmed:[250,250,250,250,250,260]});
describe('step 26',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  it('balances direction and order after warmup',()=>{
    for(const arm of ['rest','client']){
      const ids=Array.from({length:60},(_,i)=>i+4).filter(i=>armAt(i)===arm);
      expect(ids).toHaveLength(30);
      expect(ids.filter(i=>i%2)).toHaveLength(15);
    }
  });
  it('separates clocks and keeps the response independent of the last viewer',()=>{
    expect(measure(input())).toMatchObject({transactionMs:8000,dbToCueMs:140,lastMs:250,skewMs:50,savedMs:260,requestMs:241});
    const v=input(); v.transaction=8200;
    expect(measure(v).dbToCueMs).toBeNull();
    v.transaction=8000;v.frames[0][0].cueId='another';
    expect(measure(v).dbToCueMs).toBeNull();
    v.frames[0][0].source='read';
    expect(measure(v).lastMs).toBe(250);
  });
  it('tracks clock uncertainty without clamping a negative estimate',()=>{
    const v=input();
    expect(measure(v).estimatedToTxMs).toBeNull();
    v.frames.forEach(([f],i)=>{f.serverFrame=f.frame+7000+i;});
    expect(measure(v)).toMatchObject({estimatedToTxMs:-2.5,clockSpreadMs:5,dbToCueMs:140});
  });
  it('reports extra and missing frames without counting them as fast moves',()=>{
    const v=input();v.frames[0]=[];v.frames[1].push(v.frames[1][0]);v.confirmed[2]=null;
    const r=measure(v);
    expect(r).toMatchObject({extra:1,missing:1,lastMs:null,savedMs:null,dbToCueMs:null});
    expect(summarize([r]).client).toMatchObject({complete:false,pass:false,last:{n:0}});
  });
  it('keeps nearest rank p95 and enforces all three targets per arm',()=>{
    const rows=Array.from({length:20},(_,i)=>({...measure(input()),lastMs:i<19?135:880}));
    expect(summarize(rows).client.pass).toBe(true);
    rows[0].lastMs=301;
    expect(summarize(rows).client.pass).toBe(false);
    rows[0].lastMs=135;rows[0].skewMs=101;rows[1].skewMs=104;
    expect(summarize(rows).client.pass).toBe(false);
    expect(summarize(rows).rest.pass).toBe(false);
  });
  it.each(['rest','client'])('uses exactly one write in %s',async arm=>{
    const write=vi.fn(async()=>({id:'m',q:5,r:4,movement_remaining:7,steps_taken:1,spent:1,interrupted:false}));
    const read=vi.fn(async(path,options)=>options?write(path,options):[{q:4,r:4,movement_remaining:8}]);
    vi.stubGlobal('window',{dbJson:write,probeRequest:read,aleaGmBattle:{}});
    await sendStep({actor:'m',fight:'f',arm});
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toBe(arm==='client'?'rpc/alea_move_multhex':'rpc/move_adventure_combatant');
    expect(JSON.parse(write.mock.calls[0][1].body)).toEqual({p_combatant_id:'m',p_from_q:4,p_from_r:4,p_expected_remaining:8,p_path:[{q:5,r:4}]});
  });
  it('never retries a write with unknown outcome',async()=>{
    const write=vi.fn(async()=>{throw Error('timeout');});
    vi.stubGlobal('window',{probeRequest:async()=>[{q:4,r:4,movement_remaining:10}],dbJson:write,aleaGmBattle:{}});
    await expect(sendStep({actor:'m',fight:'f',arm:'client'})).rejects.toThrow('timeout');
    expect(write).toHaveBeenCalledTimes(1);
  });
});
