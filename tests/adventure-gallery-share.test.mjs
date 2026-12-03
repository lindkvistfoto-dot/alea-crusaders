import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {test} from 'vitest';
const c='00000000-0000-4000-8000-000000000001', p='00000000-0000-4000-8000-000000000002', l='00000000-0000-4000-8000-000000000003', k='00000000-0000-4000-8000-000000000004';
test('silent sharing keeps reveal permission checks and legacy presentation behavior',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`
 create schema auth;create schema private;
 create table control(gm boolean);
 insert into control values(true);
 create function auth.uid() returns uuid language sql stable as $f$ select '${k}'::uuid $f$;
 create function private.is_campaign_gm(uuid) returns boolean language sql stable as $f$ select gm from public.control $f$;
 create function private.is_admin() returns boolean language sql stable as $f$ select false $f$;
 create table campaign_location_assets(id uuid,campaign_id uuid,location_id uuid,asset_type text,storage_path text,player_visible boolean);
 create table campaign_image_links(id uuid,image_id uuid,campaign_id uuid,object_type text,object_id uuid,player_visible boolean);
 create table campaign_images(id uuid,campaign_id uuid,storage_bucket text,storage_path text);
 create table campaign_maps(id uuid,campaign_id uuid,player_visible boolean);
 create table campaign_map_areas(map_id uuid,campaign_id uuid,location_id uuid);
 create table campaign_location_state(campaign_id uuid,location_id uuid,status text);
 create table game_sessions(id uuid,campaign_id uuid,status text);
 create table deliveries(mode text);
 create function private.emit_arcane_reveal(uuid,uuid,text,uuid,text,uuid) returns void language sql as $f$ insert into public.deliveries values ($5) $f$;
 create function private.gallery_picture(uuid,text,uuid) returns table(location_id uuid,storage_bucket text,storage_path text,player_visible boolean) language sql stable as $f$
 select location_id,'campaign-location-assets',storage_path,player_visible from public.campaign_location_assets where campaign_id=$1 and id=$3 $f$;
 insert into campaign_location_assets values('${p}','${c}','${l}','image','room.webp',false);
 insert into campaign_maps values('${k}','${c}',true);
 insert into campaign_map_areas values('${k}','${c}','${l}');
 insert into campaign_location_state values('${c}','${l}','explored');
 insert into game_sessions values('${k}','${c}','active');
 `);
 await db.exec(readFileSync(new URL('../supabase/migrations/20261203182010_arcane_gallery_share_without_presentation.sql',import.meta.url),'utf8'));
 const run=async action=>(await db.query('select command_arcane_reveal($1,$2,$3,$4,$5) as r',[c,'legacy',p,action,k])).rows[0].r.mode;
 assert.equal(await run('share_only'),'refresh');
 assert.equal((await db.query('select player_visible from campaign_location_assets')).rows[0].player_visible,true);
 assert.equal(await run('full'),'full');
 assert.equal(await run('frame'),'frame');
 assert.equal(await run('revoke'),'refresh');
 assert.equal((await db.query('select player_visible from campaign_location_assets')).rows[0].player_visible,false);
 assert.equal(await run('share'),'full');
 await db.exec('update control set gm=false');
 await assert.rejects(run('revoke'),/Endast SL/);
 await db.exec("update control set gm=true;update campaign_location_state set status='hidden'");
 await assert.rejects(run('share_only'),/utforskad/);
 assert.deepEqual((await db.query('select mode from deliveries')).rows.map(x=>x.mode),['refresh','full','frame','refresh','full']);
 } finally {await db.close();}
});
