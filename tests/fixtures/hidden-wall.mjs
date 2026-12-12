import {readFileSync} from 'node:fs';
import {doorLibraryDB} from './door-library.mjs';
const sql=name=>readFileSync(new URL('../../supabase/migrations/'+name+'.sql',import.meta.url),'utf8');

export async function hiddenWallDB(){
  const db=await doorLibraryDB();
  try{
    await db.exec(`
      alter table campaign_map_academy add column campaign_id uuid;
      update campaign_map_academy set campaign_id=map_id;
      create table campaign_location_state(campaign_id uuid,location_id uuid,status text);
      create table campaign_map_character_positions(map_id uuid,campaign_id uuid,character_id uuid,position jsonb);
      ${sql('20261122224535_adventure_player_projection').split('-- All API clients')[0]}
      ${sql('20261206233000_kartakademin_outdoor_ambient')}
      ${sql('20261212204205_hidden_wall_passages')}
    `);
    return db;
  }catch(e){await db.close();throw e;}
}
