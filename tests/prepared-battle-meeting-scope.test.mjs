import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {initializePreparedBattle,applyPreparedBackground} from './fixtures/prepared-battle-db.mjs';

it('upgrades a saved copy and scopes player art and Play across maps and meetings',async()=>{
  const ids=Object.fromEntries(['campaign','overview','detail','session','hero','gm','monster','marker'].map(k=>[k,crypto.randomUUID()]));
  const {campaign,overview,detail,session,gm,hero}=ids;
  const next=crypto.randomUUID(),player=crypto.randomUUID();
  const figure={id:crypto.randomUUID(),kind:'character',source_id:hero,q:3,r:4,player_visible:true};
  const seed=new PGlite();
  let db;
  const existingActor={id:crypto.randomUUID(),figure_id:figure.id,current_kp:9,max_kp:9,current_psy:4,max_psy:4,movement_max:8,sort_order:0,state:{}};
  try{
    await initializePreparedBattle(seed,ids,{withBackground:false});
    await seed.exec('reset role');
    await seed.query('update campaign_maps set fully_revealed=true where id=$1',[overview]);
    await seed.query('insert into campaign_location_state(campaign_id,location_id,status) values ($1,$2,$3)',[campaign,ids.marker,'unknown']);
    await seed.exec(`create function private.is_campaign_member(uuid) returns bool language sql as
      'select $1::text=current_setting(''fixture.member'',true)';
      alter role service_role bypassrls;
      grant usage on schema private to authenticated;
      grant select(id,campaign_id,player_visible,fully_revealed) on campaign_maps to authenticated;
      alter table campaign_maps enable row level security;`);
    const baseline=readFileSync(new URL('../supabase/migrations/20261030091654_development_schema_baseline.sql',import.meta.url),'utf8');
    await seed.exec(baseline.split('\n').find(line=>line.startsWith('CREATE POLICY "campaign_maps_select"')));
    const live=readFileSync(new URL('../supabase/migrations/20261208203000_encounter_live_motion.sql',import.meta.url),'utf8');
    await seed.exec(live.slice(live.indexOf('create function private.adventure_live_access('),live.indexOf('create policy read_active_motion')));
    await seed.exec('set role authenticated');
    await seed.query('select save_adventure_battle_preparation_for_map($1,$2,$3,0,$4)',[campaign,session,overview,JSON.stringify([figure])]);
    const [{fight:existingFight}]=(await seed.query('select play_prepared_adventure_encounter($1,$2,$3,1,null,$4,$5) as fight',
      [campaign,session,overview,JSON.stringify([existingActor]),JSON.stringify({[existingActor.id]:12})])).rows;
    await seed.exec('reset role');
    // Start from a data-directory copy made before the PR migration.
    const snapshot=await seed.dumpDataDir();
    await seed.close();
    db=new PGlite({loadDataDir:snapshot});
    await applyPreparedBackground(db);
    const query=(q,args=[])=>db.query(q,args).then(r=>r.rows);
    async function as(actor,action){
      return db.transaction(async tx=>{
        await tx.exec('set local role authenticated');
        await tx.query("select set_config('fixture.actor',$1,true),set_config('fixture.gm',$2,true),set_config('fixture.member',$3,true)",[actor,actor===gm?campaign:'',campaign]);
        return action(tx);
      });
    }
    const service=(q,args)=>db.transaction(async tx=>{
      await tx.exec('set local role service_role');
      return (await tx.query(q,args)).rows[0].art;
    });
    const art=map=>service('select adventure_raster_plan($1) as art',[map]).then(r=>r.areas);
    const battleArt=(map,fight)=>service('select prepared_adventure_raster_plan($1,$2) as art',[map,fight]);
    const flag=map=>as(player,async tx=>(await tx.query('select fully_revealed from campaign_maps where id=$1 and player_visible',[map])).rows[0].fully_revealed);
    const receivesFight=fight=>as(player,async tx=>(await tx.query('select private.adventure_live_access($1) as allowed',[fight])).rows[0].allowed);
    const current=map=>query('update campaign_map_settings set active_map_id=$1 where campaign_id=$2',[map,campaign]);
    const save=(s,map)=>as(gm,tx=>tx.query('select save_adventure_battle_preparation_for_map($1,$2,$3,0,$4)',[campaign,s,map,JSON.stringify([figure])]));
    const share=(s,map,actor=gm)=>as(actor,tx=>tx.query('select share_prepared_battle_background($1,$2,$3)',[campaign,s,map]));
    const play=(s,map,who=gm,bad=false)=>{
      const actor={id:crypto.randomUUID(),figure_id:figure.id,current_kp:9,max_kp:9,current_psy:4,max_psy:4,movement_max:8,sort_order:0,state:{}};
      return as(who,async tx=>(await tx.query('select play_prepared_adventure_encounter($1,$2,$3,1,null,$4,$5) as fight',
        [campaign,s,map,JSON.stringify([actor]),JSON.stringify(bad?{}:{[actor.id]:12})])).rows[0].fight);
    };
    expect(await battleArt(overview,existingFight)).toMatchObject({encounter:existingFight});
    const oldDraft=await as(gm,tx=>tx.query('select read_adventure_battle_preparation_for_map($1,$2,$3) as draft',[campaign,session,overview]));
    expect(oldDraft.rows[0].draft).toMatchObject({revision:1,background_shared:false,background_available:true});
    await query("update combat_instances set status='completed' where id=$1",[existingFight]);
    await share(session,overview);
    expect(await flag(overview)).toBe(true);
    await db.query("select set_config('fixture.gm',$1,false)",[campaign]);
    await query('select reveal_campaign_map($1)',[overview]);
    expect(await flag(overview)).toBe(true);
    expect(await flag(detail)).toBe(false);
    await current(detail);await save(session,detail);
    await expect(share(session,detail,player)).rejects.toThrow(/Endast SL/);
    await share(session,detail);
    expect(await art(detail)).toHaveLength(1);
    await current(overview);
    expect(await art(detail)).toEqual([]);
    await expect(play(session,detail)).rejects.toThrow(/aktuell/);
    await current(detail);
    await expect(play(session,detail,player)).rejects.toThrow(/Endast SL/);
    expect(await flag(detail)).toBe(false);
    await expect(play(session,detail,gm,true)).rejects.toThrow(/Deltagarna/);
    expect(await flag(detail)).toBe(false);
    const fight=await play(session,detail);
    expect(await battleArt(detail,fight)).toMatchObject({encounter:fight});
    expect(await receivesFight(fight)).toBe(true);
    await current(overview);
    expect(await receivesFight(fight)).toBe(false);
    expect(await flag(detail)).toBe(false);
    expect(await flag(overview)).toBe(true);
    expect(await battleArt(overview,fight)).toBeNull();
    expect(await battleArt(detail,fight)).toBeNull();
    await current(detail);
    expect(await battleArt(detail,fight)).toMatchObject({encounter:fight});
    await query("update game_sessions set status='paused' where id=$1",[session]);
    expect(await flag(detail)).toBe(false);
    expect(await battleArt(detail,fight)).toBeNull();
    await query("update game_sessions set status='active' where id=$1",[session]);
    expect(await flag(detail)).toBe(true);
    // Close the meeting first, even if its encounter was still active.
    await query("update game_sessions set status='closed' where id=$1",[session]);
    expect(await flag(detail)).toBe(false);
    expect(await receivesFight(fight)).toBe(false);
    await query("update combat_instances set status='completed' where id=$1",[fight]);
    await query("insert into game_sessions values ($1,$2,'active')",[next,campaign]);
    await save(next,detail);
    const newDraft=await as(gm,tx=>tx.query('select read_adventure_battle_preparation_for_map($1,$2,$3) as draft',[campaign,next,detail]));
    expect(newDraft.rows[0].draft).toMatchObject({background_shared:false,background_available:false});
    expect(await art(detail)).toEqual([]);
    expect(await battleArt(detail,fight)).toBeNull();
    await expect(play(next,detail)).rejects.toThrow(/hela stridskartan/);
    expect(await receivesFight(fight)).toBe(false);
    expect(await flag(detail)).toBe(false);
    await current(overview);await current(detail);
    expect(await art(detail)).toEqual([]);
    await expect(play(next,detail)).rejects.toThrow(/hela stridskartan/);
    expect(await query('select count(*)::int n from combat_instances where session_id=$1',[next])).toEqual([{n:0}]);
    await share(next,detail);
    const retryFight=await play(next,detail);
    await query("update combat_instances set status='completed' where id=$1",[retryFight]);
    expect(await flag(detail)).toBe(false);
    expect(await art(detail)).toHaveLength(1);
    const deletedFight=await play(next,detail);
    await query('delete from combat_instances where id=$1',[deletedFight]);
    expect(await flag(detail)).toBe(false);
    // Prior deliberate permanent sharing retains its pre-upgrade combat behavior.
    await current(overview);await save(next,overview);
    expect(await art(overview)).toEqual([]);
    const legacyFight=await play(next,overview);
    expect(await battleArt(overview,legacyFight)).toMatchObject({encounter:legacyFight});
    await query("update game_sessions set status='closed' where id=$1",[next]);
    expect(await flag(overview)).toBe(true);
    expect(await query('select status from campaign_location_state')).toEqual([{status:'unknown'}]);
    await query("update combat_instances set status='completed' where id=$1",[legacyFight]);
    const removedMeeting=crypto.randomUUID();
    await query("insert into game_sessions values ($1,$2,'active')",[removedMeeting,campaign]);
    await current(detail);await save(removedMeeting,detail);await share(removedMeeting,detail);
    await play(removedMeeting,detail);
    expect(await flag(detail)).toBe(true);
    await query('delete from game_sessions where id=$1',[removedMeeting]);
    expect(await flag(detail)).toBe(false);
    expect(await flag(overview)).toBe(true);
  }finally{
    await db?.close();
    if(!seed.closed)await seed.close();
  }
},30000);
