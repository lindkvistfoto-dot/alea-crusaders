import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {test} from 'vitest';

const migrations=new URL('../supabase/migrations/',import.meta.url);
const file=readdirSync(migrations).find(name=>name.endsWith('_campaign_location_clips.sql'));
const migration=readFileSync(new URL(file,migrations),'utf8');
const [campaign,room,clip,session,command,other]=[1,2,3,4,5,6].map(i=>'00000000-0000-4000-8000-00000000000'+i);
test('short films respect campaign, exploration and sharing for both bytes and live reveals',async()=>{
 const db=new PGlite();
 const value=async sql=>(await db.query('select '+sql+' as v')).rows[0].v;
 try{
  await db.exec(`
   create role authenticated;create role anon;
   create schema auth;create schema private;
   grant usage on schema private,auth to authenticated;
   create function auth.uid() returns uuid language sql as $$select '${other}'::uuid$$;
   create function private.is_admin() returns boolean language sql as $$select false$$;
   create function private.is_campaign_gm(uuid) returns boolean language sql as $$
    select current_setting('fixture.viewer')='gm' and $1='${campaign}'$$;
   create function private.gather_session_allowed(uuid) returns boolean language sql as $$select $1='${session}'$$;
   create table campaign_locations(id uuid,campaign_id uuid,unique(id,campaign_id));
   create table campaign_location_assets(id uuid,campaign_id uuid,location_id uuid,title text,asset_type text,storage_path text,player_visible boolean);
   create table campaign_image_links(id uuid,image_id uuid,campaign_id uuid,object_type text,object_id uuid,player_visible boolean);
   create table campaign_images(id uuid,campaign_id uuid,title text,storage_bucket text,storage_path text);
   create table campaign_maps(id uuid,campaign_id uuid,player_visible boolean);
   create table campaign_map_areas(map_id uuid,campaign_id uuid,location_id uuid);
   create table campaign_location_state(campaign_id uuid,location_id uuid,status text);
   create table game_sessions(id uuid,campaign_id uuid,status text);
   create function private.adventure_location_shared(uuid,uuid) returns boolean language sql as $$
    select current_setting('fixture.viewer') in ('gm','player') and exists(
     select 1 from public.campaign_location_state where location_id=$1 and campaign_id=$2 and status='explored')$$;
   create function private.emit_arcane_reveal(uuid,uuid,text,uuid,text,uuid) returns void language plpgsql as $$begin return;end$$;
   grant select,update on all tables in schema public to authenticated;
   insert into campaign_locations values('${room}','${campaign}');
   insert into campaign_maps values('${other}','${campaign}',true);
   insert into campaign_map_areas values('${other}','${campaign}','${room}');
   insert into campaign_location_state values('${campaign}','${room}','unexplored');
   insert into game_sessions values('${session}','${campaign}','active');
   insert into campaign_location_assets values('${other}','${campaign}','${room}','Photo','image','old.jpg',false);
  `);
  await db.exec(migration);
  await db.exec(`insert into campaign_location_clips(id,campaign_id,location_id,title,poster,video)
    values('${clip}','${campaign}','${room}','Film','still','movie'); set role authenticated;`);
  const viewer=name=>db.exec("set fixture.viewer='"+name+"'");
  const bytes=(poster=false,c=campaign)=>value(`convert_from(read_location_clip('${c}','${clip}',${poster}),'UTF8')`);
  const send=(action,source='clip',id=clip)=>value(`command_arcane_reveal('${campaign}','${source}','${id}','${action}','${command}')->>'mode'`);
  const reveal=()=>value(`read_arcane_reveal('${session}','${command}',encode(sha256(convert_to('${command}clip${clip}','UTF8')),'hex'))->>'source'`);
  await viewer('gm');
  assert.equal(await bytes(true),'still');assert.equal(await bytes(),'movie');
  assert.equal(await bytes(false,other),null);
  await assert.rejects(send('share_only'),/utforskad/);
  await assert.rejects(db.exec('update campaign_location_clips set player_visible=true'),/row-level security/);
  await db.exec("reset role;update campaign_location_state set status='explored';set role authenticated");
  await viewer('player');
  assert.equal(await bytes(),null);assert.equal(await bytes(true),null);
  await assert.rejects(send('share_only'),/Endast SL/);
  await viewer('gm');
  assert.equal(await send('share_only'),'refresh');
  assert.equal(await send('frame'),'frame');
  await viewer('player');
  assert.equal(await bytes(),'movie');assert.equal(await reveal(),'clip');
  await db.exec('update campaign_location_clips set player_visible=false');
  assert.equal(await bytes(),'movie');
  await assert.rejects(db.exec("update campaign_location_clips set title='changed'"),/permission denied/);
  await viewer('outsider');
  assert.equal(await bytes(),null);assert.equal(await reveal(),null);
  await viewer('gm');
  assert.equal(await send('revoke'),'refresh');
  assert.equal(await send('share','legacy',other),'full');
  await viewer('player');
  assert.equal(await bytes(),null);assert.equal(await reveal(),null);
  await db.exec('reset role;set role anon');
  await assert.rejects(bytes(),/permission denied/);
 }finally{await db.close();}
},30000);
