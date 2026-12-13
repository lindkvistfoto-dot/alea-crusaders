import {it,expect} from 'vitest';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const path='ops/kandra/server-step/';
const checks=readFileSync(path+'check-history.sql','utf8');
const steps=[...checks.matchAll(/\('(\d{14})','(kandra_dev_[a-z0-9_]+)','([a-f0-9]{32})'\)/g)]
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
 expect(steps).toHaveLength(14);
 stage([...steps,'20261213191305|dev_combat_resolve_hit|'],true);
});
it('blocks incomplete, modified, duplicated, unknown or colliding DEV history',()=>{
 for(const rows of [steps.slice(1),[...steps,steps[0]],steps.map((x,i)=>i?x:x.slice(0,-1)+'X'),
   [...steps,'20261213191305|kandra_dev_unknown|'],[...steps,'20261201012345|other|']])stage(rows,false);
});
