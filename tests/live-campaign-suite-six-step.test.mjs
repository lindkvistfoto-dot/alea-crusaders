import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect,it} from 'vitest';
const files=[
 '20261206110800_campaign_presentation.sql','20261206212500_create_campaign_from_admin.sql',
 '20261206213500_campaign_scene_event_scope.sql','20261206223000_campaign_admin_archive.sql',
 '20261207001000_campaign_place_actor_scope.sql','20261207193100_campaign_suite_publish_gate.sql'
];
const sql=name=>readFileSync(new URL('../supabase/migrations/'+name,import.meta.url),'utf8');
const uuid=x=>'00000000-0000-4000-8000-'+String(x).padStart(12,'0');
const [A,B,gm,player,other,first,second,secret,scene,combat,medal,eventA,eventB,C]=Array.from({length:14},(_,i)=>uuid(i+1));
it('replays the six release files in order against isolated legacy-shaped rows without copying or exposing campaign data',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create role authenticated; create role anon;
   create schema auth; create schema private; create schema storage;
   create function auth.uid() returns uuid language sql stable as
    'select nullif(current_setting(''fixture.uid'',true),'''')::uuid';
   grant usage on schema auth,storage to authenticated;
   create table public.campaigns(id uuid primary key,name text,description text,created_by uuid);
   create table public.campaign_members(campaign_id uuid,user_id uuid,role text,primary key(campaign_id,user_id));
   create function private.is_admin() returns boolean language sql stable as
    'select current_setting(''fixture.admin'',true)=''yes''';
   create function private.is_campaign_member(c uuid) returns boolean language sql stable as
    'select exists(select 1 from public.campaign_members m where m.campaign_id=c and m.user_id=auth.uid())';
   create function private.is_campaign_gm(c uuid) returns boolean language sql stable as
    'select exists(select 1 from public.campaign_members m where m.campaign_id=c and m.user_id=auth.uid() and m.role=''gm'')';
   grant usage on schema private to authenticated;
   create table public.campaign_images(id uuid primary key,campaign_id uuid,storage_bucket text,storage_path text,unique(id,campaign_id));
   alter table public.campaign_images enable row level security;
   grant select on public.campaign_images to authenticated;
   create table storage.objects(bucket_id text,name text);
   alter table storage.objects enable row level security;
   grant select on storage.objects to authenticated;
   create table public.honor_definitions(id uuid primary key,category text,status text,visibility text,campaign_id uuid,published_variant_id uuid,name text,description text,image_asset_id text);
   create table public.honor_relief_variants(id uuid primary key,honor_id uuid,status text,image_asset_id text);
   create table public.game_sessions(campaign_id uuid,status text);
   create table public.combat_instances(id uuid primary key,campaign_id uuid,status text);
   create table public.campaign_events(id uuid primary key,campaign_id uuid,unique(id,campaign_id));
   create table public.campaign_combat_scenes(id uuid primary key,campaign_id uuid,source_event_id uuid constraint campaign_combat_scenes_source_event_fkey references public.campaign_events(id) on delete set null);
   create table public.campaign_locations(id uuid primary key,campaign_id uuid,unique(id,campaign_id));
   create table public.campaign_npcs(id uuid primary key,campaign_id uuid,current_location_id uuid,unique(id,campaign_id));
   create table public.campaign_monsters(id uuid primary key,campaign_id uuid,current_location_id uuid,unique(id,campaign_id));
   create table public.campaign_location_npc_links(campaign_id uuid,location_id uuid,npc_id uuid);
   create table public.campaign_location_monster_links(campaign_id uuid,location_id uuid,monster_id uuid);
   grant select,update,insert on public.campaigns,public.campaign_members to authenticated;
   insert into public.campaigns values ('${A}','Skelettbyn','Original','${gm}'),('${B}','Annan','Orörd','${other}');
   insert into public.campaign_members values ('${A}','${gm}','gm'),('${A}','${player}','player'),('${B}','${other}','gm');
   insert into public.campaign_events values ('${eventA}','${A}'),('${eventB}','${B}');
   insert into public.campaign_combat_scenes values ('${scene}','${A}','${eventA}');
   insert into public.combat_instances values ('${combat}','${A}','active');
   insert into public.campaign_images values ('${first}','${A}','campaign-location-assets','${A}/cover.webp'),('${secret}','${A}','campaign-location-assets','${A}/secret.webp'),('${second}','${B}','campaign-location-assets','${B}/other.webp');
   insert into storage.objects select storage_bucket,storage_path from public.campaign_images;
   insert into public.honor_definitions(id,category,status,visibility,campaign_id,name) values('${medal}','medal','active','public','${A}','Existing medal');
  `);
  for(const name of files)await db.exec(sql(name));
  const query=(q,p=[])=>db.query(q,p);
  const role=(id,admin='no')=>db.exec(`set role authenticated; set fixture.uid='${id}'; set fixture.admin='${admin}'`);
  await expect(query('update public.campaign_combat_scenes set source_event_id=$1 where id=$2',[eventB,scene])).rejects.toMatchObject({code:'23503'});
  await query('insert into public.campaign_locations values ($1,$2)',[second,B]);
  await expect(query('insert into public.campaign_npcs values ($1,$2,$3)',[first,A,second])).rejects.toMatchObject({code:'23503'});
  await role(gm);
  expect((await query('select public.read_campaign_suite_version() as v')).rows).toEqual([{v:1}]);
  await query('select public.save_campaign_presentation($1,$2,$3,null,$4)',[A,'Beskrivning',first,medal]);
  await expect(query('select public.save_campaign_presentation($1,$2,$3,null,null)',[A,'Rollback',second])).rejects.toMatchObject({code:'23503'});
  expect((await query('select description from public.campaigns where id=$1',[A])).rows).toEqual([{description:'Beskrivning'}]);
  await role(player);
  await expect(query('select public.save_campaign_presentation($1,$2,null,null,null)',[A,'Nej'])).rejects.toMatchObject({code:'42501'});
  expect((await query('select id from public.campaign_images')).rows).toEqual([{id:first}]);
  expect((await query('select name from storage.objects')).rows).toEqual([{name:A+'/cover.webp'}]);
  expect((await query('select id from public.campaign_linked_medal($1)',[A])).rows).toEqual([{id:medal}]);
  await role(other);
  expect((await query('select id from public.campaign_linked_medal($1)',[A])).rows).toEqual([]);
  await role(gm,'yes');
  await expect(query('select public.set_campaign_admin_archived($1,true)',[A])).rejects.toMatchObject({code:'55000'});
  await query('select public.set_campaign_admin_archived($1,true)',[B]);
  await query('select public.create_campaign_from_admin($1,$2)',[C,'Testkampanj']);
  await query('select public.create_campaign_from_admin($1,$2)',[C,'Testkampanj']);
  expect((await query('select role from public.campaign_members where campaign_id=$1',[C])).rows).toEqual([{role:'gm'}]);
  await db.exec('reset role');
  expect((await query('select status from public.combat_instances where id=$1',[combat])).rows).toEqual([{status:'active'}]);
  expect((await query('select campaign_id from public.campaign_admin_archive')).rows).toEqual([{campaign_id:B}]);
 }finally{await db.close();}
});
