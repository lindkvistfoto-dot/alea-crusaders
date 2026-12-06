import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const sql=readFileSync(new URL('../supabase/migrations/20261206110800_campaign_presentation.sql',import.meta.url),'utf8');
const uuid=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const [c,other,poster,banner,privateImage,crossImage,medal,badge,crossMedal,hiddenMedal]=Array.from({length:10},(_,i)=>uuid(i+1));
let db;
const path=n=>c+'/library/'+n+'.webp';
const run=(q,args)=>db.query(q,args);
const rows=async(q,args)=>(await run(q,args)).rows;
const role=(name,campaign=c)=>db.exec("reset role; set alea.role='"+name+"'; set alea.campaign='"+campaign+"'; set role authenticated");
const reset=()=>db.exec('reset role');
const save=(...args)=>rows('select public.save_campaign_presentation($1,$2,$3,$4,$5) as id',args);
beforeEach(async()=>{
  db=new PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create schema private; create schema storage;
    grant usage on schema private,storage to authenticated;
    create function private.is_admin() returns boolean language sql stable as $$
      select current_setting('alea.role',true) = 'admin' $$;
    create function private.is_campaign_gm(uuid) returns boolean language sql stable as $$
      select current_setting('alea.role',true)='gm' and current_setting('alea.campaign',true)=$1::text $$;
    create function private.is_campaign_member(uuid) returns boolean language sql stable as $$
      select current_setting('alea.role',true) in ('gm','player') and current_setting('alea.campaign',true)=$1::text $$;
    create table public.campaigns (id uuid primary key,description text);
    alter table public.campaigns enable row level security;
    grant select,update on public.campaigns to authenticated;
    create policy readers on public.campaigns for select to authenticated using (private.is_admin() or private.is_campaign_member(id));
    create policy writers on public.campaigns for update to authenticated using (private.is_admin() or private.is_campaign_gm(id));
    create table public.campaign_images(
      id uuid primary key,campaign_id uuid references public.campaigns(id),storage_bucket text,storage_path text,unique(id,campaign_id)
    );
    alter table public.campaign_images enable row level security;
    grant select on public.campaign_images to authenticated;
    create table public.honor_definitions(id uuid primary key,campaign_id uuid,category text,status text,visibility text,
      name text,description text,image_asset_id text,published_variant_id uuid);
    create table public.honor_relief_variants(id uuid primary key,honor_id uuid,status text,image_asset_id text);
    create table storage.objects(id uuid primary key,bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select on storage.objects to authenticated;
    insert into public.campaigns values ('${c}','old'),('${other}','other');
    insert into public.campaign_images values
      ('${poster}','${c}','campaign-location-assets','${path(1)}'),
      ('${banner}','${c}','campaign-location-assets','${path(2)}'),
      ('${privateImage}','${c}','campaign-location-assets','${path(3)}'),
      ('${crossImage}','${other}','campaign-location-assets','${other}/library/x.webp');
    insert into storage.objects values
      ('${poster}','campaign-location-assets','${path(1)}'),
      ('${banner}','campaign-location-assets','${path(2)}'),
      ('${privateImage}','campaign-location-assets','${path(3)}');
    insert into public.honor_definitions(id,campaign_id,category,status,visibility) values
      ('${medal}','${c}','medal','active','public'),
      ('${badge}','${c}','badge','active','public'),
      ('${crossMedal}','${other}','medal','active','public'),
      ('${hiddenMedal}','${c}','medal','active','private');
    update public.honor_definitions set name='Testmedalj',image_asset_id='arcane-medal-base',published_variant_id='${uuid(11)}' where id='${medal}';
    insert into public.honor_relief_variants values ('${uuid(11)}','${medal}','published','arcane-medal-variant');
  `);
  await db.exec(sql);
},25000);
afterEach(async()=>db?.close());
describe('campaign presentation migration',()=>{
  it('lets the SL save the description, two image IDs and the existing medal atomically',async()=>{
    await role('gm');
    expect(await save(c,'new',poster,banner,medal)).toEqual([{id:c}]);
    expect(await rows('select * from public.campaign_presentation')).toEqual([
      {campaign_id:c,poster_image_id:poster,banner_image_id:banner,medal_id:medal}
    ]);
    await expect(save(c,'uncommitted',crossImage,banner,medal)).rejects.toThrow();
    expect(await rows('select description from public.campaigns')).toEqual([{description:'new'}]);
  });
  it('cannot attach non-medals, private medals or another campaign medal',async()=>{
    await role('gm');
    for(const id of [badge,crossMedal,hiddenMedal])await expect(save(c,'uncommitted',poster,banner,id)).rejects.toThrow(/medalj/);
    expect(await rows('select * from public.campaign_presentation')).toEqual([]);
    expect(await rows('select description from public.campaigns')).toEqual([{description:'old'}]);
  });
  it('allows players to read only the campaign links and storage objects that were selected',async()=>{
    await role('gm');await save(c,'new',poster,banner,medal);
    await role('player');
    expect(await rows('select id from public.campaign_images order by id')).toEqual([{id:poster},{id:banner}]);
    expect(await rows('select id from storage.objects order by id')).toEqual([{id:poster},{id:banner}]);
    expect(await rows('select id,image_asset_id from public.campaign_linked_medal($1)',[c])).toEqual([{id:medal,image_asset_id:'arcane-medal-variant'}]);
    await expect(save(c,'forbidden',poster,banner,medal)).rejects.toThrow(/SL-behörighet/);
    await role('player',other);
    expect(await rows('select * from public.campaign_presentation')).toEqual([]);
    expect(await rows('select id from storage.objects')).toEqual([]);
    expect(await rows('select id from public.campaign_linked_medal($1)',[c])).toEqual([]);
  });
  it('clears only a deleted asset link, while keeping the other image and original medal',async()=>{
    await role('gm');await save(c,'new',poster,banner,medal);
    await reset();await run('delete from public.campaign_images where id=$1',[poster]);
    expect(await rows('select * from public.campaign_presentation')).toEqual([
      {campaign_id:c,poster_image_id:null,banner_image_id:banner,medal_id:medal}
    ]);
  });
});
