import {it,expect,vi} from 'vitest';
import {writeFileSync} from 'node:fs';
import {rehearse} from '../scripts/rehearsal116.mjs';

it('runs 20 Bystrid rounds for SL + three readers with duplicate and missed cues',async()=>{
  vi.useFakeTimers();
  vi.setSystemTime(0);
  try{
    const report=await rehearse(ms=>vi.advanceTimersByTimeAsync(ms));
    const s=report.summary;
    expect(s.rounds).toBe(20);
    expect(s.counts.magic).toBe(10);
    expect(s.defeats).toBeGreaterThan(0);
    expect(s.batches).toBeGreaterThan(0);
    expect(s.checked).toBeGreaterThan(0);
    expect(s.injectedDelays).toBeGreaterThan(0);
    expect(s.recovered).toBeGreaterThan(0);
    expect(s.clients.every(c=>c.firstRollMs.p95<300)).toBe(true);
    if(process.env.ALEA_116_REPORT){
      writeFileSync(process.env.ALEA_116_REPORT,JSON.stringify(report),{flag:'wx'});
      console.log(JSON.stringify(s));
    }
  }finally{vi.useRealTimers();}
});
