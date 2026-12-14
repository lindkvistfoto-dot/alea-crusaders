import {readFileSync,readdirSync} from 'node:fs';
const dir=new URL('../../supabase/migrations/',import.meta.url);
export const sql=name=>readFileSync(new URL(name+'.sql',dir),'utf8');
const candidate=sql(readdirSync(dir).find(f=>f.endsWith('_live_icarus.sql')).slice(0,-4));
export function section(name){
 const part=candidate.split('-- LIVE section: '+name+'\n')[1];
 if(!part)throw Error('Missing LIVE section '+name);
 return part.split('-- LIVE section: ')[0];
}
