import {it,expect} from 'vitest';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const path='ops/kandra/server-step/';
const checks=readFileSync(path+'check-history.sql','utf8');
const steps=[...checks.matchAll(/\('(\d{14})','([a-z0-9_]+)','([a-f0-9]{32})'\)/g)]
 .map(m=>m.slice(1).join('|'));
const local=readdirSync('supabase/migrations');
function stage(input,ok){
 const dir=mkdtempSync(join(tmpdir(),'dev-history-'));
 try{
  const result=spawnSync('python3',[path+'stage-history.py',dir],{input:input.join('\n')+'\n',encoding:'utf8'});
  if(!ok){expect(result.status).toBe(1);expect(readdirSync(dir)).toEqual([]);return;}
  expect(result.status,result.stderr).toBe(0);
  const target=join(dir,'supabase/migrations');
  const staged=readdirSync(target);
  const guards=staged.filter(f=>f.includes('kandra_history_guard'));
  expect(guards).toHaveLength(steps.length);
  for(const name of guards)expect(readFileSync(join(target,name),'utf8')).toMatch(/^do \$\$ begin raise exception/);
  expect(staged.filter(f=>!guards.includes(f))).toEqual(local);
  for(const name of local)expect(readFileSync(join(target,name)).equals(readFileSync('supabase/migrations/'+name))).toBe(true);
 }finally{rmSync(dir,{recursive:true,force:true})}
}
it('recognizes only fingerprinted DEV operators without editing the product migrations',()=>{
 expect(steps.filter(s=>s.includes('|kandra_dev_'))).toHaveLength(14);
 expect(steps).toHaveLength(16);
 stage([...steps,'20261213191305|dev_combat_resolve_hit|'],true);
});
it('matches the two installed latency steps to the exact SQL and rejects partial or altered history',()=>{
 for(const [version,name,file] of [
   ['20261225135932','dev_115_ordered_rolls','dev-115-rolls.sql'],
   ['20261225150655','dev_116_encounter_rehearsal','dev-116-rehearsal.sql']
 ]){
   const digest=createHash('md5').update(readFileSync('ops/latency/'+file)).digest('hex');
   const row=[version,name,digest].join('|');
   expect(steps).toContain(row);
   stage(steps.filter(s=>s!==row),false);
   stage(steps.map(s=>s===row?s.slice(0,-1)+'X':s),false);
   stage([...steps,'20261213191305|'+name+'|'+digest],false);
 }
});
it('blocks incomplete, modified, duplicated, unknown or colliding DEV history',()=>{
 for(const rows of [steps.slice(1),[...steps,steps[0]],steps.map((x,i)=>i?x:x.slice(0,-1)+'X'),
   [...steps,'20261213191305|kandra_dev_unknown|'],[...steps,'20261201012345|other|']])stage(rows,false);
});
