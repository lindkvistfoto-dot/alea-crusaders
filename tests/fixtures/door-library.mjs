import {readFileSync} from 'node:fs';
import {openingDB} from './living-objects.mjs';
const sql=name=>readFileSync(new URL('../../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');

export async function doorLibraryDB(){
  const db=await openingDB();
  try{
    await db.exec(`
      alter table arcane_object_definitions alter column id set default gen_random_uuid(),
        add column active boolean default true, add column campaign_id uuid,
        add column default_rotation numeric default 0, add column max_bep integer,
        add column movement_blocking bool default false, add column light_blocking bool default false,
        add column shadow_casting bool default false, add column object_key text unique,
        add column footprint jsonb default '{}', add column library_category text;
      update arcane_object_definitions set height_m=2;
      create or replace function private.is_campaign_map_object_discovered(uuid,uuid,point) returns boolean language sql as $$select true$$;
      ${sql('20261212192500_map_door_placement')}
      ${sql('20261212195854_door_library_and_secrets')}
    `);
    return db;
  }catch(e){await db.close();throw e;}
}
