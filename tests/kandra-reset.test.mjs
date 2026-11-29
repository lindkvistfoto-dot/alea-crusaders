import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';

const db=new PGlite();
const campaign='573a14eb-6ffe-4060-967f-f55354ce0495';
const other='00000000-0000-4000-8000-000000000098';
const reset=readFileSync(new URL('../ops/kandra/reset.sql',import.meta.url),'utf8');
const call=part=>"select kandra.reset(kandra.campaign(),'"+part+"',kandra.fingerprint(kandra.campaign(),'"+part+"'),'ÅTERSTÄLL KANDRA')";
beforeAll(async()=>{
  await db.exec(`
    create role anon;create role authenticated;create schema kandra;
    create function kandra.campaign() returns uuid language sql as $$select '${campaign}'::uuid$$;
    create function kandra.assert_dev(c uuid) returns void language plpgsql as $$
    begin if c is distinct from kandra.campaign() then raise insufficient_privilege;end if;end$$;
    create table campaign_maps(id integer primary key,campaign_id uuid,name text);
    create table campaign_map_academy(map_id int primary key,campaign_id uuid,revision int,configuration jsonb);
    create table adventure_map_figures(id int primary key,campaign_id uuid,q int,r int,unique(campaign_id,q,r));
    create table adventure_hex_state(id int primary key,campaign_id uuid);
    create table combat_instances(id int primary key,campaign_id uuid,active_actor_id int,active_responder_id int,status text);
    create table combatants(id int primary key,campaign_id uuid,combat_id int references combat_instances on delete cascade,kp int);
    alter table combat_instances add foreign key(active_actor_id) references combatants on delete set null;
    create table messenger_threads(id int primary key,campaign_id uuid);
    create table messenger_messages(seq int generated always as identity primary key,thread_id int references messenger_threads,period text,period_session uuid);
    create table messenger_receipts(msg int primary key references messenger_messages on delete cascade,seen boolean);
    create table another_feature(id int primary key,campaign_id uuid,map_id int references campaign_maps on delete cascade);
    insert into campaign_maps values(1,'${campaign}','Kandra'),(2,'${other}','Ordinarie');
    insert into adventure_map_figures values(1,'${campaign}',2,4),(2,'${campaign}',3,4);
    insert into combat_instances values(1,'${campaign}',null,null,'active');
    insert into combatants values(1,'${campaign}',1,14);
    update combat_instances set active_actor_id=1;
    insert into messenger_threads values(1,'${campaign}');
    insert into messenger_messages(thread_id,period,period_session) values(1,'after',null);
    insert into messenger_receipts values(1,false);
    create function stamp() returns trigger language plpgsql as $$begin new.period:='meeting';return new;end$$;
    create trigger stamp before insert on messenger_messages for each row execute function stamp();
  `);
  // Compile the actual reset implementation against a disposable PostgreSQL database.
  await db.exec(reset.slice(reset.indexOf('create table if not exists'),reset.indexOf('do $capture$')));
  const scope='t.campaign_id=$1';
  const messages='exists(select from public.messenger_threads h where h.id=t.thread_id and h.campaign_id=$1)';
  const receipts='exists(select from public.messenger_messages m join public.messenger_threads h on h.id=m.thread_id where m.seq=t.msg and h.campaign_id=$1)';
  const specs=[['campaign_maps','maps',scope,'id'],['adventure_map_figures','figures',scope,'id'],
    ['combat_instances','combat',scope,'id'],['combatants','combat',scope,'id'],
    ['messenger_threads','messages',scope,'id'],['messenger_messages','messages',messages,'seq'],['messenger_receipts','messages',receipts,'msg']];
  for(const [i,[rel,area,where,key]] of specs.entries()) await db.query(
    'insert into kandra.baseline values($1,$2::regclass,$3,$4,kandra.rows_for($2::regclass,$4),array[$5::text])',[i,rel,area,where,key]);
  await db.exec(reset.slice(reset.indexOf('create or replace function kandra.semantic'),reset.lastIndexOf('commit;')));
},30000);
afterAll(()=>db.close());

it('restores turn pointers, missing actors, swapped positions and historical message sections twice',async()=>{
  await db.exec('begin isolation level serializable');
  try{
    const before=(await db.query('select kandra.fingerprint(kandra.campaign()) digest')).rows[0].digest;
    await db.exec(`delete from combat_instances where id=1;delete from messenger_messages where seq=1;
      update adventure_map_figures set q=8 where id=1;update adventure_map_figures set q=2 where id=2;
      update adventure_map_figures set q=3 where id=1;
      insert into combat_instances values(7,'${campaign}',null,null,'active');
      insert into combatants values(7,'${campaign}',7,1);update combat_instances set active_actor_id=7 where id=7;`);
    await db.exec(call('all'));
    await db.exec(call('all'));
    expect((await db.query('select kandra.fingerprint(kandra.campaign()) digest')).rows[0].digest).toBe(before);
    expect((await db.query('select period from messenger_messages')).rows).toEqual([{period:'after'}]);
  }finally{await db.exec('rollback');}
});

it('aborts before a cascading foreign-key delete could reach another campaign',async()=>{
  await db.exec('begin isolation level serializable');
  try{
    await db.exec(`insert into campaign_maps values(7,'${campaign}','Temporary');
      insert into another_feature values(1,'${other}',7);savepoint preflight`);
    await expect(db.exec(call('maps'))).rejects.toThrow(/Dependent row/);
    await db.exec('rollback to preflight');
    expect((await db.query('select map_id from another_feature')).rows).toEqual([{map_id:7}]);
  }finally{await db.exec('rollback');}
});
