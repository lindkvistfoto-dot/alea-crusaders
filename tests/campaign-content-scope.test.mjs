import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {expect,it,vi} from 'vitest';
import {createCampaignContentClient} from '../dev-tests/campaign-book/campaign-content.js';
const [A,B,E,U]=Array.from({length:4},()=>crypto.randomUUID());
const wire=path=>new URL('https://example.test/'+path);
const original={id:E,campaign_id:B,name:'Patrullen',status:'planned',player_visible:false,updated_at:'2026-12-06T10:00:00+00:00'};

it('uses only the selected campaign for every content kind and paginates without mixing results',async()=>{
  const transport=vi.fn(async()=>[{id:E,campaign_id:A,name:'A'},original]);
  const api=createCampaignContentClient({scope:{id:B,user:U,mode:'admin'},rest:transport});
  for(const kind of ['events','npcs','sites','locations','maps','enemies','scenes','images'])
    expect(await api.list(kind,1)).toEqual({rows:[original],hasMore:false});
  expect(transport.mock.calls.every(([p])=>wire(p).searchParams.get('campaign_id')==='eq.'+B&&wire(p).searchParams.get('offset')==='25')).toBe(true);
  await expect(api.list('constructor')).rejects.toThrow(/Ogiltigt/);
});

it('creates hidden planned events and protects a scoped edit against stale or mismatched records',async()=>{
  let authorized=true;
  const verify=vi.fn(async()=>authorized),transport=vi.fn(async()=>[original]);
  const api=createCampaignContentClient({scope:{id:B,user:U,mode:'admin'},rest:transport,verify});
  await api.saveEvent({id:E,name:' Ny ',summary:' Text '});
  const [url,create]=transport.mock.calls[0];
  expect(url).toBe('campaign_events');
  expect(JSON.parse(create.body)).toEqual({id:E,campaign_id:B,created_by:U,name:'Ny',summary:'Text',status:'planned',player_visible:false});
  await expect(api.saveEvent({id:E,original:{...original,campaign_id:A},name:'Fel'})).rejects.toThrow(/valda kampanjen/);
  await expect(api.saveEvent({id:E,original:{...original,player_visible:true},name:'Fel'})).rejects.toThrow(/privata/);
  await api.saveEvent({id:E,original,name:'Rätt'});
  const [patch,options]=transport.mock.calls.at(-1),q=wire(patch).searchParams;
  expect(options.method).toBe('PATCH');
  expect(q.get('campaign_id')).toBe('eq.'+B);
  expect(q.get('id')).toBe('eq.'+E);
  expect(q.get('updated_at')).toBe('eq.'+original.updated_at);
  expect(q.get('status')).toBe('eq.planned');
  expect(q.get('player_visible')).toBe('eq.false');
  expect(JSON.parse(options.body)).toEqual({name:'Rätt',summary:''});
  transport.mockResolvedValueOnce([]);
  await expect(api.saveEvent({id:E,original,name:'Föråldrad'})).rejects.toThrow(/Läs om/);
  authorized=false;
  await expect(api.saveEvent({id:E,original,name:'Behörighet borttagen'})).rejects.toThrow(/behörigheten/);
  expect(transport).toHaveBeenCalledTimes(3);
});

it('rejects links from a fight scene to an event in the other campaign and preserves the scene when the event is removed',async()=>{
  const db=new PGlite();
  const [e1,e2,s1,s2]=Array.from({length:4},()=>crypto.randomUUID());
  try{
    await db.exec(`
      create table campaign_events(id uuid primary key,campaign_id uuid not null,unique(id,campaign_id));
      create table campaign_combat_scenes(id uuid primary key,campaign_id uuid not null,source_event_id uuid,
        constraint campaign_combat_scenes_source_event_fkey foreign key(source_event_id) references campaign_events on delete set null);
      insert into campaign_events values('${e1}','${A}'),('${e2}','${B}');
      insert into campaign_combat_scenes values('${s1}','${A}','${e1}');
    `);
    await db.exec(readFileSync(new URL('../supabase/migrations/20261206213500_campaign_scene_event_scope.sql',import.meta.url),'utf8'));
    await expect(db.query('insert into campaign_combat_scenes values($1,$2,$3)',[s2,B,e1])).rejects.toThrow(/foreign key/);
    await db.query('insert into campaign_combat_scenes values($1,$2,$3)',[s2,B,e2]);
    await db.query('delete from campaign_events where id=$1',[e1]);
    expect((await db.query('select campaign_id,source_event_id from campaign_combat_scenes where id=$1',[s1])).rows)
      .toEqual([{campaign_id:A,source_event_id:null}]);
    expect((await db.query('select campaign_id,source_event_id from campaign_combat_scenes where id=$1',[s2])).rows)
      .toEqual([{campaign_id:B,source_event_id:e2}]);
  }finally{await db.close();}
},15000);
