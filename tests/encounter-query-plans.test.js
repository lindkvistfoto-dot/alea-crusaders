import {it,expect} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
const dir='supabase/migrations/';
const name='20261209100000_encounter_query_plans.sql';
const migration=readFileSync(dir+name,'utf8');
const prior=readdirSync(dir).filter(n=>n<name&&n.endsWith('.sql')).sort()
  .map(n=>readFileSync(dir+n,'utf8')).join('\n');
const clean=s=>s.trim().replace(/;$/,'').replace(/\s+/g,' ');
it('keeps the previous visibility and state queries intact',()=>{
  const changes=[...migration.matchAll(/CREATE OR REPLACE FUNCTION ([\w.]+)\([\s\S]*?AS \$function\$([\s\S]*?)\$function\$;/g)];
  expect(changes).toHaveLength(9);
  for(const [,fn,body] of changes){
    const definitions=prior.split(/create (?:or replace )?function /i).filter(s=>s.startsWith(fn+'('));
    const query=body.match(/begin\s+return (?:query\s+([\s\S]*?)|\(([\s\S]*?)\));\s*end/);
    expect(definitions.length,fn).toBeGreaterThan(0);
    expect(clean(query[1]||query[2]),fn).toBe(clean(definitions.at(-1).split('$$')[1]));
  }
});
