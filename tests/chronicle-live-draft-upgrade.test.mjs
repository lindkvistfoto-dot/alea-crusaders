import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {it,expect} from 'vitest';
const sql=readFileSync(new URL('../supabase/migrations/20261204171959_live_chronicle_draft_targets.sql',import.meta.url),'utf8');
it('protects edited drafts and upgrades only the unused original without awarding anything',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   create table honor_definitions(id uuid primary key,name text,type text,description text,requirement_text text,visibility text,grant_mode text,status text,category text,tier_criteria jsonb default '{}',created_by uuid,created_at timestamptz,updated_at timestamptz,campaign_id uuid,adventure_id uuid,image_asset_id text,image_revision int default 0,preview_variant_id uuid,published_variant_id uuid);
   create table honor_grants(honor_id uuid);
   create table honor_relief_variants(id uuid,honor_id uuid,name text,material text,status text,allow_overhang boolean,created_by uuid);
   insert into honor_definitions(id,created_by) values
    ('c6d630de-4a0c-4ec2-93ea-667f176f3230','11111111-1111-4111-8111-111111111111'),
    ('78ea391e-fa3d-4f22-b6a2-c04705dc99d7','11111111-1111-4111-8111-111111111111');
   insert into honor_definitions(id,name,type,category,status,grant_mode,created_by,created_at,updated_at)
    values ('a3d613fb-6061-4bf9-ac99-00268e757df8','Headshot','achievement','award','draft','manual','11111111-1111-4111-8111-111111111111','2026-10-25 11:31:12.453075+00',now());
  `);
  await expect(db.exec(sql)).rejects.toThrow(/draft changed/);
  await db.exec("update honor_definitions set updated_at=created_at where name='Headshot'; insert into honor_grants select id from honor_definitions where name='Headshot'");
  await expect(db.exec(sql)).rejects.toThrow(/draft changed/);
  await db.exec('delete from honor_grants');
  await db.exec(sql);
  expect((await db.query("select name from honor_definitions where status='draft' order by name")).rows.map(x=>x.name)).toEqual(['Mitt i plymen','Orcherbane','Skelettbane']);
  expect((await db.query('select * from honor_grants')).rows).toEqual([]);
 }finally{await db.close()}
},20000);
