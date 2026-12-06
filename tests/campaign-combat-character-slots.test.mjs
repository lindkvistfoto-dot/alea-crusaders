import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';

const migration=readFileSync(new URL('../supabase/migrations/20261206195500_campaign_combat_character_slots.sql',import.meta.url),'utf8');

it('arbitrates old and adventure combats without changing existing fights, and retains slots during pause',async()=>{
  const db=new PGlite();
  const id=()=>crypto.randomUUID();
  const [campaign,other,legacy,detail,another,completed,historicalDuplicate,foreign,hero,friend,npc,legacyHero,duplicateHero]=Array.from({length:13},id);
  const query=(sql,args)=>db.query(sql,args).then(result=>result.rows);
  const add=(fight,character,status='active',c=campaign)=>
    query("insert into combatants values($1,$2,$3,'character',$4,$5,1,1) returning id",[id(),fight,c,character,status]).then(r=>r[0].id);
  const status=(fight,s)=>query('update combat_instances set status=$2 where id=$1',[fight,s]);
  const slots=()=>query('select character_id,combat_id from private.campaign_combat_character_slots order by character_id');
  const error=/redan med i en öppen strid/;

  try{
    await db.exec(`
      create role authenticated; create role anon; create schema private;
      create table characters(id uuid,campaign_id uuid,is_npc bool);
      create table combat_instances(id uuid primary key,campaign_id uuid,status text,settings jsonb);
      create table combatants(id uuid primary key,combat_id uuid references combat_instances on delete cascade,
        campaign_id uuid,source_type text,source_id uuid,status text,q integer,r integer);
      insert into combat_instances values ('${legacy}','${campaign}','paused','{}'),('${detail}','${campaign}','active','{"origin":"adventure"}'),
        ('${another}','${campaign}','setup','{}'),('${completed}','${campaign}','completed','{}'),
        ('${historicalDuplicate}','${campaign}','active','{}'),('${foreign}','${other}','active','{}');
      insert into characters values ('${hero}','${campaign}',false),('${friend}','${campaign}',false),
        ('${hero}','${other}',false),('${npc}','${campaign}',true);
      insert into combatants values ('${legacyHero}','${legacy}','${campaign}','character','${hero}','active',2,5),
        ('${duplicateHero}','${historicalDuplicate}','${campaign}','character','${hero}','active',8,6);
      grant select,update,insert,delete on combat_instances,combatants to authenticated;
    `);
    const original=await query('select * from combatants order by id');
    await db.exec(migration);
    expect(await query('select * from combatants order by id')).toEqual(original);
    expect(await slots()).toEqual([]);
    await query("update combatants set q=3 where id=$1",[legacyHero]);
    await expect(add(detail,hero)).rejects.toThrow(error);
    await expect(status(legacy,'active')).rejects.toThrow(error);
    await status(historicalDuplicate,'paused'); // tolerated existing duplicate can be paused or ended
    await status(historicalDuplicate,'completed');
    await expect(add(detail,hero)).rejects.toThrow(error);
    await status(legacy,'completed');
    const activeHero=await add(detail,hero);
    expect(await slots()).toEqual([{character_id:hero,combat_id:detail}]);
    await expect(add(another,hero)).rejects.toThrow(error);
    await status(detail,'paused');
    await expect(add(another,hero)).rejects.toThrow(error);
    await add(another,friend);
    await add(another,npc);
    await add(detail,npc);
    await add(foreign,hero,'active',other); // same identity in another campaign is separate
    await add(completed,hero);
    await expect(status(completed,'active')).rejects.toThrow(error);
    expect(await query('select status from combat_instances where id=$1',[completed])).toEqual([{status:'completed'}]);
    await status(detail,'active');
    await query("update combatants set status='removed' where id=$1",[activeHero]);
    const replacement=await add(another,hero);
    await expect(query("update combatants set status='active' where id=$1",[activeHero])).rejects.toThrow(error);
    await query('delete from combatants where id=$1',[replacement]);
    await status(completed,'active');
    await status(completed,'completed');
    await add(detail,hero);
    await query('delete from combat_instances where id=$1',[detail]);
    await add(another,hero);
    expect(await slots()).toHaveLength(3);
    await db.exec('set role authenticated');
    await expect(slots()).rejects.toThrow(/permission denied/);
    await expect(query('select private.reserve_campaign_combat_character($1,$2,$3)',[campaign,hero,another])).rejects.toThrow(/permission denied/);
    await db.exec('reset role');
  }finally{await db.close();}
},15000);
