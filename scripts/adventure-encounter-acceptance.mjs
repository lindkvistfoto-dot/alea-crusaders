// Exercise both copies of the native combat runtime without a login. Each
// browser context owns its own transport and encounter, including action rows.
import assert from 'node:assert/strict';
import path from 'node:path';
import {randomUUID} from 'node:crypto';

export async function compareCombatPanels(browser,origin,output){
  const starts=[['Astrid Eldhjärta',-1,6,18],['Lyra Gråväv',-2,8,16],['Evalin Hugger',0,7,15],
    ['Skelettvakt 1',5,1,6],['Skelettvakt 2',5,2,6],['Skelettvakt 3',6,4,6],['Skelettvakt 4',4,4,6]];
  const results=[];
  for(const [embedded,gm,separate=false] of [[false,true],[true,true],[false,false],[true,false],[true,true,true]]){
    const label=separate?'separat':embedded?'aventyr':'referens';
    const ctx=await browser.newContext({viewport:{width:1536,height:960}});
    try{
      if(separate)await ctx.routeWebSocket('**/*',ws=>ws.close());
      await ctx.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.pathname.includes('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
        return url.origin===origin?route.continue():route.abort();
      });
      const campaign=randomUUID(),session=randomUUID(),map={id:randomUUID(),name:'Skelettbyn · regelprov',width:embedded?1535:1254,height:embedded?1024:1254,image_url:''};
      const fight={id:randomUUID(),name:map.name,campaign_id:campaign,map_id:map.id,session_id:session,
        status:'active',phase:'movement',round_number:1,settings:{rows:embedded?30:10,origin:embedded?'adventure':'reference'}};
      if(separate)fight.settings.position_scope='battle';
      const actors=starts.map(([name,q,r,maximum],i)=>({
        id:randomUUID(),updated_at:new Date().toISOString(),combat_id:fight.id,source_id:randomUUID(),source_instance_key:randomUUID(),name_snapshot:name,
        source_type:i<3?'character':'monster',side:i<3?'heroes':'enemies',visible_to_players:true,status:'active',
        current_kp:18,max_kp:18,current_psy:16,max_psy:16,sort_order:i,q,r,movement_max:maximum,
        movement_remaining:i===0?10:maximum,state:{initiative_rank:i+1,smi:12}
      }));
      const hero=actors[0];
      fight.active_actor_id=hero.id;
      const actions=[],moves=[],log=[];
      let grouped=0,fallbackRosters=0,transitions=0;
      const reads=[];
      await ctx.exposeFunction('encounterTransport',(key,opts={})=>{
        const [table,query]=key.split('?'),params=new URLSearchParams(query);
        const payload=opts.body?JSON.parse(opts.body):{};
        const byId=rows=>rows.find(row=>'eq.'+row.id===params.get('id'));
        // The GM independently polls turn ownership every 3.5 s. A tick
        // inside this window is not a read caused by the confirmed step.
        if(separate&&moves.length===1&&table!=='rpc/adventure_player_turn')reads.push(table);
        // The separate GM board reads the real map and its optional academy
        // together. This fixture has a floor but no academy edits. An empty
        // map result would mean the board could not be verified at all.
        if(table==='campaign_maps'){
          assert.ok(gm&&embedded);
          assert.equal(params.get('id'),'eq.'+map.id);
          assert.ok(params.get('select')?.includes('academy:campaign_map_academy(configuration)'));
          return [{id:map.id,width:map.width,height:map.height,pixels_per_meter:null,
            objects_initialized_at:null,academy:null}];
        }
        if(table==='combat_instances'){
          if(embedded){
            assert.ok(params.getAll('id').includes('eq.'+fight.id));
            assert.equal(opts.headers['x-client-info'],'alea-adventure-combat');
          }
          if(opts.method==='PATCH')Object.assign(fight,payload);
          if(params.get('select')?.includes('actors:combatants!')){
            assert.ok(separate);
            grouped++;
            const board={...fight,actors,actions,log:log.slice().reverse(),triggers:[],indicators:log.filter(r=>r.event_type==='turn_end'),
              objects:[],areas:[],effects:[],hexes:[],ammo:[]};
            // Simulate a partial response just as movement passes half
            // budget. The fallback must read the one saved full action.
            if(grouped===2)delete board.ammo;
            return [board];
          }
          return [fight];
        }
        if(table==='rpc/combat_finish_and_recover_with_reason'){
          assert.equal(payload.p_combat_id,fight.id);
          assert.equal(payload.p_reason,'interrupted');
          fight.status='completed';
          fight.settings={...fight.settings,finish_reason:payload.p_reason};
          return {spent:0,recovered:0};
        }
        if(table==='combatants'){
          if(separate&&moves.length===2&&!opts.method)fallbackRosters++;
          if(opts.method==='PATCH')Object.assign(byId(actors),payload);
          if(!gm && embedded){
            assert.equal(params.get('visible_to_players'),'eq.true');
            assert.ok(params.get('source_instance_key')?.startsWith('in.('));
          }
          return gm?actors:actors.filter(a=>a.visible_to_players);
        }
        if(table==='rpc/dev_round_transition'){
          assert.ok(gm&&embedded);
          assert.equal(payload.p_fight,fight.id);
          assert.equal(payload.p_round,fight.round_number);
          assert.equal(payload.p_actor,fight.active_actor_id);
          transitions++;
          const initiative=payload.p_initiative;
          if(!initiative){
            assert.equal(fight.phase,'movement');
            for(const a of actors)a.movement_remaining=a.movement_max;
            Object.assign(fight,{round_number:fight.round_number+1,phase:'initiative',initiative:{status:'pending',order:[]},
              active_actor_id:null,active_responder_id:null});
          }else{
            assert.equal(fight.phase,'initiative');
            assert.deepEqual(payload.p_roster,Object.fromEntries(actors.map(a=>[a.id,a.updated_at])));
            assert.equal(initiative.results.length,actors.length);
            for(const result of initiative.results){
              const a=actors.find(a=>a.id===result.combatant_id);
              a.sort_order=result.rank-1;
              Object.assign(a.state,{initiative_rank:result.rank,initiative_total:result.total,initiative_roll:result.die});
              log.push({id:randomUUID(),combat_id:fight.id,round_number:fight.round_number,phase:'initiative',
                event_type:'initiative',actor_id:a.id,details:result,player_visible:true,message:a.name_snapshot});
            }
            Object.assign(fight,{phase:'movement',initiative,active_actor_id:initiative.order[0]});
          }
          return {id:fight.id,round:fight.round_number,phase:fight.phase,actor:fight.active_actor_id,order:fight.initiative.order};
        }
        if(table==='rpc/dev_melee_decision'){
          assert.ok(gm&&embedded);
          assert.equal(payload.p_fight,fight.id);
          assert.equal(payload.p_round,fight.round_number);
          assert.equal(payload.p_actor,fight.active_actor_id);
          const action=actions.find(a=>a.id===payload.p_action);
          const target=actors.find(a=>a.id===payload.p_target);
          const result=payload.p_result;
          const opening=action.status==='planned';
          assert.equal(result.awaiting_parry,opening);
          if(!opening){
            assert.equal(action.result.resolution_id,result.resolution_id);
            assert.equal(result.parry_decision,'parried');
          }
          Object.assign(action,{status:'resolved',target_combatant_id:target.id,result});
          log.push({id:randomUUID(),combat_id:fight.id,round_number:fight.round_number,
            actor_id:opening?payload.p_actor:target.id,target_id:opening?target.id:payload.p_actor,
            event_type:opening?'attack':'parry',message:payload.p_message,details:opening?result:result.parry});
          return {id:target.id,current_kp:target.current_kp,status:target.status,result};
        }
        if(table==='combat_log'){
          if(opts.method==='POST')log.push(...[payload].flat().map(row=>({...row,id:randomUUID()})));
          return log.slice().reverse();
        }
        if(table==='combat_actions'){
          if(opts.method==='POST')actions.push({id:randomUUID(),...payload});
          if(opts.method==='PATCH')Object.assign(byId(actions),payload);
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
        if(separate){
          if(table==='rule_effects')return [{name:'fixture'}];
          if(table==='characters'||table==='campaign_monsters')return actors
            .filter(a=>a.source_type===(table==='characters'?'character':'monster')).map(a=>({id:a.source_id,race:'Test'}));
        }
        return [];
      });
      if(!gm)actors.at(-1).visible_to_players=false;
      const page=await ctx.newPage();
      await page.goto(origin);
      await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
      if(embedded){
        // The host provides the same map/session binding as displayEncounter.
        await page.evaluate(({map,fight,actors,gm,separate})=>{
          const iframe=document.createElement('iframe');
          iframe.id='nativeEncounterFixture';iframe.style='position:fixed;inset:0;width:100vw;height:100vh;background:#15110c;z-index:9999';
          window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
            id:fight.id,gm,map,height:()=>{},motion:80,active:true,
            ...(separate?{presented:true,separateBattle:true}:{}),
            scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
            visibleFigures:()=>actors.filter(a=>a.visible_to_players).map(a=>a.source_instance_key),finishing:()=>{},refresh:()=>{window.explorationReloaded=true;},holdReport:()=>true,closeReport:()=>iframe.remove()
          }:null;
          document.body.append(iframe);iframe.src='?view=adventure-encounter';
        },{map,fight,actors,gm,separate});
        await page.waitForFunction(()=>document.querySelector('#nativeEncounterFixture')?.contentWindow?.aleaEnterEmbeddedEncounter);
      }
      const frame=embedded?page.frames().find(f=>f.url().endsWith('?view=adventure-encounter')):page.mainFrame();
      // Wait until unauthenticated startup finishes in this document. Otherwise
      // its late showLogin() can hide the fixture's already-mounted controls.
      await frame.locator('#loginScreen').waitFor({state:'visible'});
      await frame.evaluate(async({fight,map,embedded,gm,separate})=>{
        centralCampaignId=fight.campaign_id;centralCampaignRole=gm?'gm':'player';
        document.querySelector('#loginScreen').classList.add('hidden');
        document.querySelector('main').classList.remove('hidden');
        document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
        window.dbJson=window.encounterTransport;
        if(separate){
          supabaseSession={user:{id:'fixture-gm'},access_token:''};
          // Hold the first authoritative read until the old SVG has travelled.
          // Test displayed position independently of the mutated actor object.
          const probe=window.movementProbe={};
          const token=()=>document.querySelector('[data-token-id="'+fight.active_actor_id+'"]');
          window.dbJson=async(path,options)=>{
            if(path==='rpc/move_adventure_combatant'&&probe.start===undefined){
              probe.start=token().getBoundingClientRect().x;
              const result=await window.encounterTransport(path,options);
              probe.beforeReply=token().getBoundingClientRect().x;
              return result;
            }
            if(probe.beforeReply!==undefined&&probe.arrived===undefined&&path.startsWith('combat_instances?')&&!options?.method){
              const travel=token().getAnimations().find(a=>a.effect.getKeyframes().some(k=>k.transform?.startsWith('translate(')));
              if(travel)await travel.finished;
              probe.arrived=token().getBoundingClientRect().x;
            }
            return window.encounterTransport(path,options);
          };
        }
        if(embedded)await window.aleaEnterEmbeddedEncounter();
        else {
          window.loadCombatRuntimeBackground=async()=>{combatRuntimeMapMeta=map;combatRuntimeMapUrl='';};
          await loadActiveCombat(fight.id);
        }
      },{fight,map,embedded,gm,separate});
      if(!gm){
        assert.equal(await frame.locator('.combatant-card').count(),6);
        assert.equal(await frame.locator('.combat-row-attack').isDisabled(),true);
        assert.equal(await frame.locator('.combat-row-move').isDisabled(),true);
        assert.equal(await frame.locator('#combatBody .sl-control-board').count(),0);
        continue;
      }
      const steps=[];
      for(const [spent,q] of [[8,-1],[9,0],[10,1]]){
        if(spent>8){
          await frame.locator('.combat-row-move').click();
          await frame.locator('.combat-movement-hit[data-q="'+q+'"][data-r="6"]').click();
          await frame.getByRole('button',{name:'Bekräfta förflyttning'}).click();
          await frame.waitForFunction(spent=>combatMovementSpent(combatActiveActor())===spent && !combatMovementCommitting,spent);
        }
        if(separate&&spent===9){
          const probe=await frame.evaluate(()=>({...window.movementProbe,refresh:!!parent.explorationReloaded,
            final:document.querySelector('[data-token-id="'+combatActiveActor().id+'"]').getBoundingClientRect().x}));
          assert.equal(probe.start,probe.beforeReply);
          assert.ok(probe.arrived>probe.start+1,'confirmed step must be visible while the board read is held');
          assert.ok(Math.abs(probe.final-probe.arrived)<1,'redraw must keep the confirmed endpoint');
          assert.equal(probe.refresh,false);
          assert.deepEqual(reads,['combat_instances']);
          assert.equal(grouped,1);
        }
        const state=await frame.evaluate(()=>({
          spent:combatMovementSpent(combatActiveActor()),attack:!document.querySelector('.combat-row-attack').disabled,
          movement:!document.querySelector('.combat-row-move').disabled,
          cards:document.querySelectorAll('#combatBody .combatant-card').length
        }));
        assert.equal(state.spent,spent);assert.equal(state.cards,7);
        assert.equal(state.attack,spent<=9);assert.equal(state.movement,true);
        assert.equal(actions.filter(a=>a.source_data.action_key==='move_full').length,spent>9?1:0);
        steps.push(state);
        await page.screenshot({path:path.join(output,label+'-'+spent+'-av-18.png')});
      }
      assert.deepEqual(moves,[[0,6],[1,6]]);
      if(separate)assert.equal(fallbackRosters,1,'incomplete second snapshot requires exactly one full roster read');
      for(let spent=11;spent<=18;spent++){
        await frame.evaluate(q=>moveActiveCombatantToHex(q,6),spent%2?0:1);
        assert.equal(hero.movement_remaining,18-spent);
      }
      assert.equal(await frame.locator('.combat-row-move').isDisabled(),true);
      assert.equal(await frame.evaluate(()=>combatReachableHexes(combatActiveActor()).has('0,6')),false);
      assert.equal(moves.length,10,'Full movement must stop at 18');
      assert.equal(actions.filter(a=>a.source_data.action_key==='move_full').length,1);
      for(let turn=0;turn<actors.length;turn++){
        const currentId=fight.active_actor_id;
        await frame.evaluate(id=>endCombatTurn(null,id),currentId);
        if(turn<actors.length-1)assert.notEqual(fight.active_actor_id,currentId);
      }
      if(separate)assert.equal(grouped,10+actors.length-1,'one grouped read per step and same-round handoff');
      assert.equal(fight.round_number,2);
      assert.equal(transitions,await frame.evaluate(()=>window.aleaRoundTransition?2:0));
      assert.equal(log.filter(row=>row.event_type==='initiative').length,7);
      assert.equal(hero.movement_remaining,18);
      assert.equal(log.filter(row=>row.event_type==='turn_end').length,7);
      // Independent melee checkpoint after the round reset, with the same
      // adjacent defender in each run. Drive the actual target and parry UI.
      fight.active_actor_id=hero.id;
      const defender=actors[3];
      Object.assign(defender,{q:hero.q+1,r:hero.r});
      hero.state.attack_profile={weapons:[{id:'sword',name:'Svärd',category:'melee',fv:15,damage:'1T6'}]};
      defender.state.attack_profile={shields:[{id:'shield',name:'Sköld',fv:15,abs:5}]};
      await frame.evaluate(async({id,roll})=>{
        window.combatRollDice=async(_specs,label)=>({rolls:[{value:label?.startsWith('Skada ·')?4:roll}]});
        await loadActiveCombat(id);
      },{id:fight.id,roll:embedded?9:8});
      await frame.locator('.combat-row-attack').click();
      await frame.waitForFunction(()=>combatChosenAction(combatActiveActor())?.status==='planned');
      await frame.locator('.combatant-card[data-combatant-id="'+defender.id+'"]').click();
      await frame.evaluate(()=>combatAttackButton(null,combatActiveActor().id));
      const attack=actions.find(a=>a.action_type==='attack');
      assert.equal(attack?.result?.awaiting_parry,true);
      assert.equal(await frame.locator('.combat-defense-attack').isVisible(),true);
      await page.screenshot({path:path.join(output,label+'-forsvar.png')});
      await frame.evaluate(async()=>{
        const pending=combatPendingParryOpportunity();
        await chooseCombatParry(pending.defender.id,pending.attack.id,pending.options[0].key);
      });
      assert.equal(attack.result.parry_decision,'parried');
      assert.equal(attack.result.parry.shield_durability.roll,null,'damage below shield ABS does not roll durability');
      assert.equal(log.filter(r=>r.event_type==='attack').length,1);
      assert.equal(log.filter(r=>r.event_type==='parry').length,1);
      const heroAttackId=attack.id;
      const heroAttackResult=structuredClone(attack.result);
      const striker=actors[4];
      [striker.q,defender.q]=[defender.q,striker.q];
      [striker.r,defender.r]=[defender.r,striker.r];
      fight.active_actor_id=striker.id;
      hero.state.attack_profile.shields=[{id:'shield',name:'Medelstor sköld',fv:13,abs:5}];
      striker.state.attack_profile={weapons:[{id:'npc-blade',name:'Kortsvärd',category:'melee',fv:15,damage:'7'}]};
      await frame.evaluate(async id=>{
        window.combatRollDice=async(_specs,label)=>({rolls:[{value:label?.startsWith('Sköldens tålighet')?2:8}]});
        await loadActiveCombat(id);
      },fight.id);
      await frame.locator('.combat-row-attack').click();
      await frame.waitForFunction(()=>combatChosenAction(combatActiveActor())?.status==='planned');
      await frame.locator('.combatant-card[data-combatant-id="'+hero.id+'"]').click();
      await frame.evaluate(()=>combatAttackButton(null,combatActiveActor().id));
      const shield=frame.locator('.combat-defense-choice.shield');
      const weapon=frame.locator('.combat-defense-choice.weapon');
      assert.ok(await weapon.isDisabled(),'weapon cannot also parry after an attack');
      await shield.click();
      await frame.waitForFunction(()=>combatActions.some(row=>row.slot_key==='shield_parry'&&row.status==='resolved'));
      assert.deepEqual(actions.find(row=>row.id===heroAttackId).result,heroAttackResult);
      assert.equal(actions.filter(row=>row.slot_key==='shield_parry').length,1);
      const reaction=actions.find(row=>row.slot_key==='shield_parry');
      assert.deepEqual(reaction.result.shield_durability,{gross:7,abs:5,excess:2,threshold:2,roll:2,destroyed:true,damage_rolls:[]});
      assert.equal(hero.current_kp,18,'shield durability alone must not change KP');
      assert.equal(log.filter(row=>row.event_type==='parry'&&row.message.includes('totalförstörs')).length,1);
      const shieldAvailable=await frame.evaluate(id=>combatParryOptions(combatants.find(row=>row.id===id))
        .some(option=>option.kind==='shield'),hero.id);
      assert.equal(shieldAvailable,false,'a broken shield is not offered again after reload');

      if(separate&&transitions===2){
        // Reopening between the two receipts should offer a GM-only resume.
        Object.assign(fight,{phase:'initiative',active_actor_id:null,active_responder_id:null,
          round_number:3,initiative:{status:'pending',order:[],results:[]}});
        await frame.evaluate(id=>loadActiveCombat(id),fight.id);
        const resume=frame.getByRole('button',{name:'Fortsätt med initiativ'});
        await resume.click({timeout:5000});
        await frame.waitForFunction(()=>activeCombat?.phase==='movement'&&activeCombat.round_number===3);
        assert.equal(transitions,3);
        assert.equal(log.filter(row=>row.event_type==='turn_end').length,7);
        assert.equal(log.filter(row=>row.event_type==='initiative').length,14);
        assert.equal(await resume.count(),0);
      }
      await frame.locator('#combatBody .slcb-toggle').click();
      await frame.locator('#combatBody .combat-stop-btn').click();
      await frame.locator('#appConfirmOk').click();
      await frame.waitForFunction(()=>activeCombat?.settings?.end_summary?.format===1);
      assert.equal(fight.status,'completed');
      assert.deepEqual([hero.q,hero.r],[1,6]);
      results.push(steps);
    }finally{await ctx.close();}
  }
  assert.deepEqual(results[0],results[1]);
  assert.deepEqual(results[0],results[2]);
}
