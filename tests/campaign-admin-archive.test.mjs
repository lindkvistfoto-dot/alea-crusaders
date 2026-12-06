import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {it,expect} from 'vitest';
import {createAdminScope} from '../dev-tests/campaign-book/admin-scope.js';

const sql=readFileSync(new URL('../supabase/migrations/20261206223000_campaign_admin_archive.sql',import.meta.url),'utf8');

it('archives and restores only an admin marker; active and paused meetings are protected',async()=>{
  const db=new PGlite();
  const [a,b,c,admin]=Array.from({length:4},()=>crypto.randomUUID());
  try{
    await db.exec(`
      create schema auth; create schema private;
      create role anon; create role authenticated;
      grant usage on schema auth,private to authenticated;
      create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''fixture.actor'',true),'''')::uuid';
      create function private.is_admin() returns boolean language sql as 'select current_setting(''fixture.admin'',true)=''yes''';
      create function private.is_campaign_gm(uuid) returns boolean language sql as 'select false';
      create table campaigns(id uuid primary key,name text not null);
      create table game_sessions(campaign_id uuid references campaigns(id),status text not null);
      create table content(campaign_id uuid references campaigns(id), body text);
      insert into campaigns values('${a}','Skelettbyn'),('${b}','Kandra'),('${c}','Pausat prov');
      insert into game_sessions values('${a}','active'),('${b}','closed'),('${c}','paused');
      insert into content values('${b}','Ska ligga kvar');
    `);
    await db.exec(sql);
    const set=(id,archived)=>db.query('select public.set_campaign_admin_archived($1,$2) as id',[id,archived]).then(r=>r.rows);
    await db.exec("set role anon");
    await expect(set(b,true)).rejects.toThrow(/permission denied/);
    await db.exec(`reset role; set role authenticated; set fixture.actor='${admin}'; set fixture.admin='no'`);
    await expect(set(b,true)).rejects.toThrow(/systemadministratörer/);
    await db.exec("set fixture.admin='yes'");
    await expect(set(a,true)).rejects.toThrow(/pågående/);
    await expect(set(c,true)).rejects.toThrow(/pausade/);
    await expect(db.query('insert into public.campaign_admin_archive(campaign_id) values($1)',[b])).rejects.toThrow(/permission denied/);
    expect(await set(b,true)).toEqual([{id:b}]);
    expect(await set(b,true)).toEqual([{id:b}]);
    expect((await db.query('select campaign_id from public.campaign_admin_archive')).rows).toEqual([{campaign_id:b}]);
    await db.exec("set fixture.admin='no'");
    expect((await db.query('select campaign_id from public.campaign_admin_archive')).rows).toEqual([]);
    await expect(set(b,false)).rejects.toThrow(/systemadministratörer/);
    await db.exec("set fixture.admin='yes'");
    expect(await set(b,false)).toEqual([{id:b}]);
    expect((await db.query('select campaign_id from public.campaign_admin_archive')).rows).toEqual([]);
    await db.exec('reset role');
    expect((await db.query('select body from content where campaign_id=$1',[b])).rows).toEqual([{body:'Ska ligga kvar'}]);
    expect((await db.query('select status from game_sessions where campaign_id=$1',[a])).rows).toEqual([{status:'active'}]);
  }finally{await db.close();}
},15000);

it('moves archived records out of the admin list without touching play scope',async()=>{
  const [a,b,user]=Array.from({length:3},()=>crypto.randomUUID());
  let markers=[];
  const ctl=createAdminScope({read:async()=>[{id:a,name:'Skelettbyn'},{id:b,name:'Kandra'}],
    readArchive:async()=>markers,getIdentity:()=>({user,admin:true})});
  ctl.sync(a);await ctl.refresh();
  const editing=ctl.select(b);
  markers=[{campaign_id:b}];
  await ctl.refresh(true);
  expect(ctl.state.rows.map(x=>x.id)).toEqual([a]);
  expect(ctl.state.archived.map(x=>x.id)).toEqual([b]);
  expect(ctl.state.playId).toBe(a);
  expect(ctl.valid(editing)).toBe(false);
  markers=[];
  await ctl.refresh(true);
  expect(ctl.state.rows.map(x=>x.id)).toEqual([a,b]);
});

it('keeps archive disabled when the isolated preview has no migration yet',async()=>{
  const [a,user]=Array.from({length:2},()=>crypto.randomUUID());
  const ctl=createAdminScope({read:async()=>[{id:a,name:'Skelettbyn'}],
    readArchive:async()=>{throw Error("Could not find the table 'public.campaign_admin_archive' in the schema cache");},
    getIdentity:()=>({user,admin:true})});
  ctl.sync(a);await ctl.refresh();
  expect(ctl.state.rows).toHaveLength(1);
  expect(ctl.state.archiveReady).toBe(false);
});
