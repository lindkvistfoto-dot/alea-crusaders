import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {it,expect} from 'vitest';

it('enforces same-campaign actor homes and links without rewriting historical references',async()=>{
  const db=new PGlite();
  try{
    await db.exec(`
      create table campaign_locations (id int primary key,campaign_id int not null,unique(id,campaign_id));
      insert into campaign_locations values (1,11),(2,22),(3,11);
      create table campaign_npcs (id int primary key,campaign_id int not null,name text,current_location_id int
        references campaign_locations(id) on delete set null,unique(id,campaign_id));
      create table campaign_monsters (like campaign_npcs including all);
      alter table campaign_monsters add foreign key(current_location_id) references campaign_locations(id) on delete set null;
      create table campaign_location_npc_links (campaign_id int not null,
        location_id int references campaign_locations(id) on delete cascade,
        npc_id int references campaign_npcs(id) on delete cascade,primary key(location_id,npc_id));
      create table campaign_location_monster_links (campaign_id int not null,
        location_id int references campaign_locations(id) on delete cascade,
        monster_id int references campaign_monsters(id) on delete cascade,primary key(location_id,monster_id));
      insert into campaign_npcs values (10,11,'Before',2),(20,22,'Valid',2);
      insert into campaign_monsters values (10,11,'Before',2),(20,22,'Valid',2);
      insert into campaign_location_npc_links values (11,2,10);
      insert into campaign_location_monster_links values (11,2,10);
    `);
    await db.exec(readFileSync(new URL('../supabase/migrations/20261207001000_campaign_place_actor_scope.sql',import.meta.url),'utf8'));
    for(const [actors,links,column] of [
      ['campaign_npcs','campaign_location_npc_links','npc_id'],
      ['campaign_monsters','campaign_location_monster_links','monster_id']
    ]){
      expect((await db.query('select current_location_id from '+actors+' where id=10')).rows).toEqual([{current_location_id:2}]);
      expect((await db.query('select location_id from '+links+' where '+column+'=10')).rows).toEqual([{location_id:2}]);
      await db.exec('update '+actors+" set name='Renamed' where id=10");
      await expect(db.exec('insert into '+actors+" values (30,11,'Rejected',2)")).rejects.toThrow(/foreign key/);
      await expect(db.exec('update '+actors+' set current_location_id=3 where id=20')).rejects.toThrow(/foreign key/);
      await expect(db.exec('insert into '+links+' values(22,3,20)')).rejects.toThrow(/foreign key/);
      await expect(db.exec('insert into '+links+' values(11,3,20)')).rejects.toThrow(/foreign key/);
      await db.exec('insert into '+actors+" values (30,11,'Valid',3)");
      await db.exec('insert into '+links+' values(11,3,30)');
    }
    await db.exec('delete from campaign_locations where id=3');
    for(const [actors,links,column] of [
      ['campaign_npcs','campaign_location_npc_links','npc_id'],
      ['campaign_monsters','campaign_location_monster_links','monster_id']
    ]){
      expect((await db.query('select campaign_id,current_location_id from '+actors+' where id=30')).rows)
        .toEqual([{campaign_id:11,current_location_id:null}]);
      expect((await db.query('select location_id from '+links+' where '+column+'=30')).rows).toEqual([]);
      expect((await db.query('select location_id from '+links+' where '+column+'=10')).rows).toEqual([{location_id:2}]);
    }
  }finally{await db.close();}
},15000);
