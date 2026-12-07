// Exercise both copies of the native combat runtime without a login. Each
// browser context owns its own transport and encounter, including action rows.
import assert from 'node:assert/strict';
import path from 'node:path';import {chromium} from 'playwright';import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const origin='http://127.0.0.1:4194',output=new URL('../../evidence/rpc-browser/',import.meta.url).pathname;await fs.mkdir(output,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--enable-unsafe-swiftshader']});
const md='supabase/migrations/';
const baseline=readFileSync(md+'20261030091654_development_schema_baseline.sql','utf8');
const schemas=['combat_actions','combat_instances','combatants','combat_log'].map(name=>{
 const start=baseline.indexOf('CREATE TABLE IF NOT EXISTS "public"."' + name + '" (');
 return baseline.slice(start,baseline.indexOf('\n);',start)+3)
}).join('\n');
const rpc=readFileSync(md+'20261207000050_combat_atomic_kp_pilot_fence.sql','utf8')+
 readFileSync(md+'20261207000055_combat_atomic_pending_kp.sql','utf8');
async function probe(){
  const starts=[['Astrid Eldhjärta',-1,6,18],['Lyra Gråväv',-2,8,16],['Evalin Hugger',0,7,15],
    ['Skelettvakt 1',5,1,6],['Skelettvakt 2',5,2,6],['Skelettvakt 3',6,4,6],['Skelettvakt 4',4,4,6]];
  const results=[];
  for(const [type,device] of [['after-commit','touch'],['both-responses-lost','desktop']]){ const embedded=true,gm=true;
    const db=new PGlite(); const ctx=await browser.newContext({viewport:device==='touch'?{width:390,height:844}:{width:1536,height:960},isMobile:device==='touch',hasTouch:device==='touch',reducedMotion:'reduce'});
    try{
      await ctx.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.pathname.includes('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
        return url.origin===origin?route.continue():route.abort();
      });
      const campaign=randomUUID(),session=randomUUID(),map={id:randomUUID(),name:'Skelettbyn · regelprov',width:embedded?1535:1254,height:embedded?1024:1254,image_url:''};
      const fight={id:randomUUID(),name:map.name,campaign_id:campaign,map_id:map.id,session_id:session,
        status:'active',phase:'movement',round_number:1,settings:{rows:embedded?30:10,origin:embedded?'adventure':'reference'}};
      const actors=starts.map(([name,q,r,maximum],i)=>({
        id:randomUUID(),combat_id:fight.id,source_id:randomUUID(),source_instance_key:randomUUID(),name_snapshot:name,
        source_type:i<3?'character':'monster',side:i<3?'heroes':'enemies',visible_to_players:true,status:'active',
        current_kp:18,max_kp:18,current_psy:16,max_psy:16,sort_order:i,q,r,movement_max:maximum,
        movement_remaining:i===0?10:maximum,state:{initiative_rank:i+1,smi:12}
      }));
      const hero=actors[0];
      fight.active_actor_id=hero.id;
      const actions=[],moves=[],log=[],observedDialogs=[],lost=new Map();let logSeq=0,faultSeen=false;
      const fixtureGm=randomUUID(),fixturePlayer=randomUUID(),ordinaryFight=randomUUID(),requests=[];
      let directKpAttemptCount=0;
      await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create schema private;
       create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('fixture.uid',true),'')::uuid $$;
       create function private.is_admin() returns bool language sql stable as $$ select false $$;
       create function private.is_campaign_gm(uuid) returns bool language sql stable as $$ select $1='${campaign}'::uuid and auth.uid()='${fixtureGm}'::uuid $$;
       ${schemas} alter table public.combat_log alter column id add generated always as identity;
       alter table combat_instances add primary key(id);alter table combat_actions add primary key(id);
       ${rpc}
       grant update,select on combatants,combat_actions to authenticated;
       create function public.read_atomic_kp_test_capability(p_combat_id uuid) returns text language sql
       stable security definer set search_path='' as $$
        select 'atomic-pending-kp-fixture-v1'::text
        from public.combat_atomic_kp_pilot p join public.combat_instances f on f.id=p.combat_id
        where f.id=p_combat_id and (private.is_campaign_gm(f.campaign_id) or private.is_admin()) is true
       $$;
       revoke all on function public.read_atomic_kp_test_capability(uuid) from public,anon;
       grant execute on function public.read_atomic_kp_test_capability(uuid) to authenticated;
       insert into combat_instances(id,campaign_id,name,status,phase,round_number,active_actor_id)
       values ('${fight.id}','${campaign}','Prov','active','movement',1,'${hero.id}');
       insert into combat_instances(id,campaign_id,name,status,phase,round_number,active_actor_id)
       values ('${ordinaryFight}','${campaign}','Vanlig strid','active','movement',1,'${hero.id}');
       insert into combat_atomic_kp_pilot values ('${fight.id}');
       set fixture.uid='${fixtureGm}';`);
      let dbReady=false;
      const defender=actors[3];Object.assign(defender,{q:hero.q+1,r:hero.r});
      hero.movement_remaining=18;hero.state.attack_profile={weapons:[{id:'stick',name:'Stav',category:'melee',fv:15,damage:'1T4'},{id:'test-sword',name:'Kortsvärd',category:'melee',fv:15,damage:'1T6'}]};
      defender.state.attack_profile={shields:[{id:'shield',name:'Sköld',fv:15,abs:2}],armor:[{name:'Ringbrynja',absorption:2}]};

      const transport=async (key,opts={})=>{
        const [table,query]=key.split('?'),params=new URLSearchParams(query);
        const payload=opts.body?JSON.parse(opts.body):{};
        const byId=rows=>rows.find(row=>'eq.'+row.id===params.get('id'));
        if(table==='rpc/read_atomic_kp_test_capability'){
          await db.exec('set role authenticated');
          try{return (await db.query('select public.read_atomic_kp_test_capability($1) as enabled',[payload.p_combat_id])).rows[0].enabled;}
          finally{await db.exec('reset role');}
        }
        if(table==='rpc/combat_finalize_pending_kp'){
         requests.push(structuredClone(payload));
         if(!dbReady){
          for(const who of actors)await db.query('insert into public.combatants(id,combat_id,campaign_id,source_type,source_id,name_snapshot,side,q,r,current_kp,max_kp,movement_max,movement_remaining,visible_to_players,status) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)',
            [who.id,fight.id,campaign,who.source_type,who.source_id,who.name_snapshot,who.side,who.q,who.r,who.current_kp,who.max_kp,who.movement_max,who.movement_remaining,who.visible_to_players,who.status]);
          if(type==='retry')await db.exec(`create function public.reject_last() returns trigger language plpgsql as $$
            begin if new.result?'kp_resolution_id' then raise exception 'test: avbrott precis före skrivning';end if;return new;end $$;
            create trigger reject_last before update on public.combat_actions for each row execute function public.reject_last()`);
          dbReady=true;
         }
         for(const a of actions.filter(a=>a.id===payload.p_action_id))await db.query('insert into public.combat_actions(id,combat_id,campaign_id,combatant_id,target_combatant_id,round_number,phase,action_type,status,slot_key,source_data,result,updated_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) on conflict do nothing',
             [a.id,fight.id,campaign,a.combatant_id,a.target_combatant_id,a.round_number,a.phase,a.action_type,a.status,a.slot_key,a.source_data,a.result,a.updated_at]);
         if(type==='before-commit'&&!faultSeen){faultSeen=true;throw Error('isolerat anrop avbrutet före commit')}
         const {p_action_id,p_action_at,p_request_id,p_kind,p_expected_kp,p_payload}=payload;
         let saved;try{
          await db.exec('set role authenticated');
          saved=(await db.query('select public.combat_finalize_pending_kp($1,$2,$3,$4,$5,$6) result',[p_action_id,p_action_at,p_request_id,p_kind,p_expected_kp,p_payload])).rows[0].result;
         }catch(e){if(type==='retry'&&!faultSeen){faultSeen=true;await db.exec('reset role;drop trigger reject_last on public.combat_actions');throw e}throw e}
         await db.exec('reset role');
         const live=(await db.query('select current_kp,status from public.combatants where id=$1',[actions.find(a=>a.id===p_action_id).target_combatant_id])).rows[0];Object.assign(actors.find(a=>a.id===actions.find(b=>b.id===p_action_id).target_combatant_id),live);
         const attack=actions.find(a=>a.id===p_action_id);attack.result=saved;
         attack.updated_at=(await db.query('select updated_at::text from public.combat_actions where id=$1',[p_action_id])).rows[0].updated_at;
         for(const e of (await db.query('select * from public.combat_log')).rows)if(!log.some(r=>r.sqlId===e.id))log.push({...e,sqlId:e.id,id:++logSeq});
         const lostCount=lost.get(p_kind)||0;
         if(lostCount<(type==='both-responses-lost'?2:1)){
          lost.set(p_kind,lostCount+1);faultSeen=true;throw Error('svar tappat efter full commit');
         }
         return saved;
        }
        if(table==='combat_instances'){
          if(embedded){
            assert.ok(params.getAll('id').includes('eq.'+fight.id));
            assert.equal(opts.headers['x-client-info'],'alea-adventure-combat');
          }
          if(opts.method==='PATCH')Object.assign(fight,payload);
          return [fight];
        }
        if(table==='rpc/combat_finish_and_recover'){
          assert.equal(payload.p_combat_id,fight.id);
          fight.status='completed';
          return {spent:0,recovered:0};
        }
        if(table==='combatants'){
          if(opts.method==='PATCH'){
              if(payload.current_kp!=null)directKpAttemptCount++;
              const hit=byId(actors);if(!hit)return [];
              if(type==='before-commit'&&!faultSeen&&payload.current_kp!=null){faultSeen=true;throw Error('Isolerat avbrott före KP-ändring')}const before=params.get('current_kp');if(before&&before!=='eq.'+hit.current_kp)return [];Object.assign(hit,payload);return [hit];
           }
          if(!gm && embedded){
            assert.equal(params.get('visible_to_players'),'eq.true');
            assert.ok(params.get('source_instance_key')?.startsWith('in.('));
          }
          return gm?actors:actors.filter(a=>a.visible_to_players);
        }
        if(table==='rpc/haj_restore_combatant'){
        const row=actors.find(a=>a.id===payload.p_combatant_id);Object.assign(row,payload.p_snapshot);return {restored:true};
        }
        if(table==='combat_log'){
        if(opts.method==='DELETE'){const n=Number((params.get('id')||'gt.0').slice(3));for(let i=log.length-1;i>=0;i--)if(log[i].id>n)log.splice(i,1);return [];}

          if(opts.method==='POST')log.push(...[payload].flat().map(row=>({...row,id:++logSeq})));
          return log.slice().reverse();
        }
        if(table==='combat_actions'){
          if(type==='retry'&&!faultSeen&&opts.method==='PATCH'&&payload?.result?.damage?.kp_after!=null){faultSeen=true;throw Error('Isolerat avbrott vid sparande av färdigt anfallsresultat');}
          if(opts.method==='POST')actions.push({id:randomUUID(),updated_at:new Date().toISOString(),...payload});
          if(opts.method==='PATCH'){Object.assign(byId(actions),payload);
            if(type==='after-commit'&&!faultSeen&&payload?.result?.damage?.kp_after!=null){faultSeen=true;throw Error('Isolerat avbrott efter sparat slutresultat')} }
          if(opts.method==='DELETE')actions.splice(actions.indexOf(byId(actions)),1);
          return actions;

        }
        if(table==='rpc/alea_move_multhex'||table==='rpc/move_adventure_combatant'){
          assert.equal(table,embedded?'rpc/move_adventure_combatant':'rpc/alea_move_multhex');
          const args=JSON.parse(opts.body);
          assert.equal(args.p_combatant_id,hero.id);
          assert.equal(args.p_expected_remaining,hero.movement_remaining);
          assert.deepEqual([args.p_from_q,args.p_from_r],[hero.q,hero.r]);
          assert.equal(args.p_path.length,1);
          Object.assign(hero,args.p_path[0]);hero.movement_remaining--;
          moves.push([hero.q,hero.r]);return hero;
        }
        return [];
      };
      await ctx.exposeFunction('encounterTransport',transport);
      const page=await ctx.newPage();page.setDefaultTimeout(8000);page.on('dialog',async d=>{observedDialogs.push(d.message());await d.accept()});
      await page.goto(origin);
      await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
      if(embedded){
        // The host provides the same map/session binding as displayEncounter.
        await page.evaluate(({map,fight,actors,gm})=>{
          const iframe=document.createElement('iframe');
          iframe.id='nativeEncounterFixture';iframe.style='position:fixed;inset:0;width:100vw;height:100vh;background:#15110c;z-index:9999';
          window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
            id:fight.id,gm,map,scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
            visibleFigures:()=>actors.filter(a=>a.visible_to_players).map(a=>a.source_instance_key),finishing:()=>{},refresh:()=>{}
          }:null;
          document.body.append(iframe);iframe.src='?view=adventure-encounter&atomic-kp-fixture=1';
        },{map,fight,actors,gm});
        await page.waitForFunction(()=>document.querySelector('#nativeEncounterFixture')?.contentWindow?.aleaEnterEmbeddedEncounter);
      }
      const frame=embedded?page.frames().find(f=>f.url().endsWith('?view=adventure-encounter&atomic-kp-fixture=1')):page.mainFrame();
      await frame.evaluate(async({fight,map,embedded,gm})=>{
        centralCampaignId=fight.campaign_id;centralCampaignRole=gm?'gm':'player';
        document.querySelector('#loginScreen').classList.add('hidden');
        document.querySelector('main').classList.remove('hidden');
        document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
        window.dbJson=window.encounterTransport;
        if(embedded)await window.aleaEnterEmbeddedEncounter();
        else {
          window.loadCombatRuntimeBackground=async()=>{combatRuntimeMapMeta=map;combatRuntimeMapUrl='';};
          await loadActiveCombat(fight.id);
        }
      },{fight,map,embedded,gm});

      await frame.evaluate(async()=>{await new Promise(r=>setTimeout(r,850));document.querySelector('#loginScreen').classList.add('hidden');document.querySelector('main').classList.remove('hidden');document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));renderCombat()});
      await frame.evaluate(t=>{window.combatRollDice=async(specs,label)=>{const a=t==='miss'||t==='fumble'?19:9;const val=label.startsWith('Parering')?18:label.startsWith('Träffområde')?3:label.startsWith('Skada')?6:label.includes('kontrollslag')?(t==='fumble'?19:9):t==='perfect'?1:t==='fumble'?20:a;return {rolls:specs.flatMap(s=>Array.from({length:s.qty||1},()=>({value:val})))}}},type);
      const playerContext=await browser.newContext({viewport:{width:1350,height:850}});
      await playerContext.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.pathname.includes('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
        return url.origin===origin?route.continue():route.abort();
      });
      await playerContext.exposeFunction('encounterTransport',async (key,opts={})=>{
        assert.ok(!opts.method||opts.method==='GET');
        return transport(key,opts);
      });
      const pp=await playerContext.newPage(); await pp.goto(origin);
      await pp.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
      await pp.evaluate(({map,fight,actors})=>{
        const iframe=document.createElement('iframe');iframe.id='nativeEncounterFixture';
        iframe.style='position:fixed;inset:0;width:100vw;height:100vh;background:#15110c;z-index:9999';
        window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
          id:fight.id,gm:false,map,scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
          visibleFigures:()=>actors.filter(a=>a.visible_to_players).map(a=>a.source_instance_key),finishing:()=>{},refresh:()=>{}
        }:null;
        document.body.append(iframe);iframe.src='?view=adventure-encounter&atomic-kp-fixture=1';
      },{map,fight,actors});
      await pp.waitForFunction(()=>document.querySelector('#nativeEncounterFixture')?.contentWindow?.aleaEnterEmbeddedEncounter);
      const pf=pp.frames().find(f=>f.url().endsWith('?view=adventure-encounter&atomic-kp-fixture=1'));
      await pf.evaluate(async({fight})=>{
        centralCampaignId=fight.campaign_id;centralCampaignRole='player';
        window.dbJson=window.encounterTransport;await window.aleaEnterEmbeddedEncounter();
        document.querySelector('#loginScreen').classList.add('hidden');
        document.querySelector('main').classList.remove('hidden');
        document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));renderCombat();
      },{fight});
      const playerState=async()=>await pf.evaluate(async ({fid,tid})=>{
        await loadActiveCombat(fid);return {manage:combatCanManage(),kp:combatants.find(x=>x.id===tid)?.current_kp,
          committed:combatLogRows.filter(e=>['damage','spell_healing_applied'].includes(e.event_type)).map(e=>e.event_type).sort()};
      },{fid:fight.id,tid:defender.id});
      await frame.locator('.combat-row-attack').click();
      await frame.waitForFunction(()=>combatChosenAction(combatActiveActor())?.status==='planned');
      await frame.evaluate(async()=>await chooseCombatAttackWeapon(combatActiveActor().id,'test-sword'));
      await frame.locator('.combatant-card[data-combatant-id="'+defender.id+'"]').click();
      await frame.evaluate(async()=>await combatAttackButton(null,combatActiveActor().id));
      const attack=actions.find(a=>a.action_type==='attack');
      if(!attack)throw Error('No planned attack');
      const act=async(mode)=>{if(!await frame.evaluate(()=>!!combatPendingParryOpportunity()))return;
       const button=frame.getByRole('button',{name:'Ta smällen utan parering'});await button.waitFor({state:'visible'});if(device==='touch')await button.tap();else await button.click();await frame.waitForFunction(()=>!combatDefenseChoiceBusy);};
      const pending=!!attack.result.awaiting_parry;
      const atStart=defender.current_kp;
      await act(type==='failed-parry'?'parry':'decline');
      const first=defender.current_kp,firstResult=structuredClone(attack.result),firstLogs=log.map(e=>e.event_type);
      if(['retry','before-commit','after-commit'].includes(type)&&faultSeen){await frame.evaluate(id=>loadActiveCombat(id),fight.id);await act('decline')}
      assert.equal(atStart,18);
      assert.equal(first,14);
      assert.deepEqual(requests[0],requests[1]);
      assert.deepEqual(await playerState(),{manage:false,kp:14,committed:['damage']});
      const heal={id:randomUUID(),combat_id:fight.id,campaign_id:campaign,combatant_id:hero.id,target_combatant_id:defender.id,
        round_number:1,phase:'magic',action_type:'spell',status:'resolved',slot_key:'magic:test',updated_at:new Date().toISOString(),
        source_data:{magic_binding:{kind:'heal'},spell_name:'HELA'},player_visible:true,
        result:{outcome:'success',success:true,healing_pending:true,healing_target_id:defender.id}};
      actions.push(heal);
      // The test starts from an already resolved successful cast. Native HELA
      // apply click reads the amount and routes through the installed UI handler.
      await frame.evaluate(async({fight,heal})=>{
        await loadActiveCombat(fight.id);
        const box=document.createElement('div');box.id='pilotHealPanel';
        box.innerHTML=combatSpellResultHtml(combatActions.find(x=>x.id===heal.id));
        box.querySelector('input').value='3';
        document.getElementById('combatPage').prepend(box);
      },{fight,heal});
      await frame.getByRole('button',{name:'Tillämpa läkning'}).click();
      await frame.waitForFunction(id=>combatActions.find(x=>x.id===id)?.result?.healing_applied===true,heal.id);
      assert.deepEqual(requests[2],requests[3]);assert.equal(requests[2].p_kind,'heal');
      assert.deepEqual(await playerState(),{manage:false,kp:17,committed:['damage','spell_healing_applied']});
      // Direct legacy mutations hit the actual P0 SQL triggers, not the mock browser transport.
      await db.exec('set role authenticated');
      try{
        await assert.rejects(db.query('update combatants set current_kp=10 where id=$1',[defender.id]),/atomiska stridsflödet/);
        await assert.rejects(db.query("update combat_actions set result='{}' where id=$1",[attack.id]),/atomiska stridsflödet/);
        assert.equal((await db.query('select public.read_atomic_kp_test_capability($1) enabled',[randomUUID()])).rows[0].enabled,null);
      }finally{await db.exec('reset role')}
      await db.exec(`set fixture.uid='${fixturePlayer}';set role authenticated`);
      try{
        assert.equal((await db.query('select public.read_atomic_kp_test_capability($1) enabled',[fight.id])).rows[0].enabled,null);
        const p=requests[2];
        await assert.rejects(db.query('select public.combat_finalize_pending_kp($1,$2,$3,$4,$5,$6)',
          [p.p_action_id,p.p_action_at,p.p_request_id,p.p_kind,p.p_expected_kp,p.p_payload]),/Endast stridens SL/);
      }finally{await db.exec('reset role')}
      assert.deepEqual(observedDialogs,[]);
      assert.equal(directKpAttemptCount,0);
      // The same local overlay must choose the unchanged legacy implementation
      // for a different non-enrolled fight. A transport failure must choose neither.
      await assert.rejects(frame.evaluate(async()=>combatPrepareLocalAtomicHit({}, {}, {result:{attack_mode:'ranged'}},'declined')),/stöder bara väntande närstrid/);
      const branches=await frame.evaluate(async(id)=>{
        const enrolled=activeCombat,transport=window.dbJson;
        const trace=[];
        try{
          if(combatLocalAtomicFixtureRequested({origin:'https://development.alea-crusaders.pages.dev',search:'?atomic-kp-fixture=1'}))throw Error('Hosted flag bypass');
          if(combatLocalAtomicFixtureRequested({origin:'http://127.0.0.1:4194',search:''}))throw Error('Missing local opt-in bypass');
          if(combatLocalAtomicFixtureRequested({origin:'http://127.0.0.1:4194',search:'?atomic-kp-fixture=1&atomic-kp-fixture=0'}))throw Error('Ambiguous opt-in accepted');
          activeCombat={...enrolled,id};
          if(!await combatRunLocalAtomicFixture(()=>trace.push('pilot')))trace.push('legacy');
          activeCombat=enrolled;window.dbJson=async()=>{throw Error('test: behörighetstjänsten svarar inte')};
          if(!await combatRunLocalAtomicFixture(()=>trace.push('pilot')))trace.push('legacy');
          window.dbJson=async()=>({enabled:true});
          if(!await combatRunLocalAtomicFixture(()=>trace.push('pilot')))trace.push('legacy');
          return trace;
        }finally{activeCombat=enrolled;window.dbJson=transport;}
      },ordinaryFight);
      assert.deepEqual(branches,['legacy']);
      assert.deepEqual(observedDialogs,['Teståtgärden stoppades före skrivning: test: behörighetstjänsten svarar inte','Teståtgärden stoppades före skrivning: Ogiltigt testsvar.']);
      assert.equal(directKpAttemptCount,0);
      const sql=(await db.query("select event_type from combat_log order by id")).rows.map(x=>x.event_type);
      assert.deepEqual(sql,['damage','spell_healing_applied']);
      const info={type,device,final:17,requests:requests.map(x=>[x.p_kind,x.p_request_id]),sql,branches,directKpAttemptCount,player:await playerState()};
      console.log(JSON.stringify(info));results.push(info);
      await page.screenshot({path:path.join(output,type+'-'+device+'.png')});
      await playerContext.close();
    }catch(error){results.push({type,device,exception:error.message});console.log(JSON.stringify(results.at(-1)))}finally{await ctx.close();await db.close()}
  }
  await fs.writeFile(path.join(output,'outcomes.json'),JSON.stringify(results,null,2));
  for(const x of results){assert.equal(x.exception,undefined);assert.equal(x.final,17);}

}
try{await probe()}finally{await browser.close()}
