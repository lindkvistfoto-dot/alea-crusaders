import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {it,expect} from 'vitest';
const sql=readFileSync(new URL('../supabase/migrations/20261206212500_create_campaign_from_admin.sql',import.meta.url),'utf8');

it('creates campaign and initial GM atomically without changing the existing play campaign',async()=>{
  const db=new PGlite();
  const [active,admin,next,fail]=Array.from({length:4},()=>crypto.randomUUID());
  try{
    await db.exec(`
      create schema auth; create schema private;
      create role anon; create role authenticated;
      grant usage on schema auth,private to authenticated;
      create function auth.uid() returns uuid language sql as 'select nullif(current_setting(''fixture.actor'',true),'''')::uuid';
      create function private.is_admin() returns boolean language sql as 'select current_setting(''fixture.admin'',true)=''yes''';
      create table campaigns(id uuid primary key,name text not null,created_by uuid not null);
      create table campaign_members(campaign_id uuid references campaigns(id),user_id uuid not null,role text,
        unique(campaign_id,user_id),check(campaign_id<>'${fail}'));
      create table play_state(campaign_id uuid references campaigns(id));
      insert into campaigns values('${active}','Skelettbyn','${admin}');
      insert into play_state values('${active}');
      grant select,insert on campaigns,campaign_members to authenticated;
    `);
    await db.exec(sql);
    const create=(id,name)=>db.query('select create_campaign_from_admin($1,$2) as id',[id,name]).then(r=>r.rows);
    await db.exec("set role anon");
    await expect(create(next,'Kandra')).rejects.toThrow(/permission denied/);
    await db.exec(`reset role; set role authenticated; set fixture.actor='${admin}'; set fixture.admin='no'`);
    await expect(create(next,'Kandra')).rejects.toThrow(/systemadministratörer/);
    await db.exec("set fixture.admin='yes'");
    await expect(create(next,' ')).rejects.toThrow(/kampanjnamn/);
    await expect(create(fail,'Avbruten')).rejects.toThrow(/violates check constraint/);
    expect((await db.query('select id from campaigns order by name')).rows).toEqual([{id:active}]);
    expect(await create(next,' Kandra ')).toEqual([{id:next}]);
    expect(await create(next,'Kandra')).toEqual([{id:next}]);
    await expect(create(next,'Dubblett')).rejects.toThrow(/kunde inte skapas/);
    expect((await db.query('select * from campaign_members')).rows).toEqual([{campaign_id:next,user_id:admin,role:'gm'}]);
    await db.exec('reset role');
    expect((await db.query('select * from play_state')).rows).toEqual([{campaign_id:active}]);
  }finally{await db.close();}
},15000);
