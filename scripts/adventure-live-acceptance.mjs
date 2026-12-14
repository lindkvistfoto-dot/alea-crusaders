// Two independent browser sessions, real embedded combat UI. Only transport
// and the physical dice result are fixtures. SQL permissions have separate tests.
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {mapSignalConfig} from '../features/map/realtime.js';

export async function verifyLiveEncounter(browser,origin,probe=null){
  const map={id:uuid(),width:1535,height:1024,name:'Kandra',image_url:''};
  const fight={id:uuid(),campaign_id:uuid(),session_id:uuid(),map_id:map.id,name:map.name,
    status:'active',phase:'movement',round_number:1,settings:{origin:'adventure',rows:30}};
  const actors=['Skelett','Krigare'].map((name,i)=>({id:uuid(),combat_id:fight.id,source_id:uuid(),
    source_instance_key:uuid(),name_snapshot:name,source_type:i?'character':'monster',side:i?'heroes':'enemies',
    visible_to_players:true,status:'active',current_kp:12,max_kp:12,current_psy:0,max_psy:0,sort_order:i,
    q:4+i*4,r:4,movement_max:12,movement_remaining:12,state:{initiative_rank:i+1,smi:12}}));
  if(probe){
    assert.equal(new URL(origin).hostname,'127.0.0.1');
    assert.equal(probe.fight,'c6204268-7835-4775-b539-1037a198482d');
    mapSignalConfig(probe.fight); // Fail early if the legacy signal would silently fall back to polling.
    fight.id=probe.fight;
    fight.campaign_id='bb40ffad-3691-5335-a47e-0d35f0cda7d8';
    fight.session_id='cded19ec-cdcc-b065-4122-a861558aa833';
    map.id=fight.map_id='0b06e1ee-be83-3901-a21c-16635c478b77';
    actors.forEach((a,i)=>Object.assign(a,{combat_id:fight.id,id:i?probe.target:probe.actor,source_instance_key:i?probe.target:probe.actor}));
  }
  const [enemy,hero]=actors;fight.active_actor_id=enemy.id;
  const events=[],logs=[],contexts=[];
  let revision=0,state=0,player;
  async function signal(event,board){
    revision++;if(board)state++;
    if(event)events.push({...event,revision});
    await player.evaluate(n=>window.notifyFight(n),revision);
  }
  let releaseArt;
  const delayedArt=new Promise(resolve=>{releaseArt=resolve;});
  async function transport(path,options={}){
    const table=path.split('?')[0],body=JSON.parse(options.body||'{}');
    if(table==='combat_instances')return [fight];
    if(table==='combatants')return actors;
    if(table==='combat_log')return logs;
    if(table==='rpc/read_adventure_figure_art')return delayedArt;
    if(table==='rpc/read_adventure_live')return {revision,state,events:body.p_after===null?[]:events.filter(e=>e.revision>body.p_after)};
    if(table==='rpc/move_adventure_combatant'){
      const cells=[[enemy.q,enemy.r],...body.p_path.map(c=>[c.q,c.r])];
      Object.assign(enemy,body.p_path.at(-1));await signal({actor:enemy.id,kind:'move',data:cells},true);
      return enemy;
    }
    if(table==='rpc/share_adventure_roll'){
      await signal({actor:body.p_actor,target:body.p_target,kind:'dice',data:{kind:body.p_kind,
        stage:body.p_stage,faces:body.p_faces,outcome:body.p_outcome}},false);
      return null;
    }
    return [];
  }
  async function open(gm,session=null){
    const ctx=await browser.newContext({viewport:{width:1440,height:900}});contexts.push(ctx);
    await ctx.route('**/*',r=>probe&&r.request().url().startsWith('https://wkiuyklzzroavclnsxna.supabase.co/rest/v1/')?r.continue():r.request().url().includes('dice-box.es.min.js')?r.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'}):new URL(r.request().url()).origin===origin?r.continue():r.abort());
    if(probe?.faults&&!gm)await ctx.addInitScript(()=>{
      const sockets=new Set();
      window.WebSocket=class extends WebSocket{
        constructor(...args){super(...args);sockets.add(this);this.addEventListener('close',()=>sockets.delete(this));}
      };
      window.disconnectProbe=()=>{for(const socket of sockets)socket.close();};
    });
    await ctx.exposeFunction('fixtureRead',transport);
    if(probe?.dropCues&&!gm)await ctx.addInitScript(()=>{
      // Keep the real signal subscription and all HTTP reads. Suppress only
      // incoming private animations to exercise recovery on the same build.
      window.WebSocket=class extends WebSocket{
        constructor(...args){
          super(...args);
          this.addEventListener('message',e=>{
            // Phoenix v2 uses binary broadcasts or five-element arrays.
            // The independent change signal uses JSON objects.
            if(typeof e.data!=='string'){
              if(this.cueSocket)e.stopImmediatePropagation();
              return;
            }
            let frame;
            try{frame=JSON.parse(e.data);}catch{return;}
            const event=Array.isArray(frame)?frame[3]:frame.event;
            if(this.cueSocket&&event==='broadcast')e.stopImmediatePropagation();
          },true);
        }
        send(data){
          if(typeof data==='string'&&data.includes('realtime:alea-cues:'))this.cueSocket=true;
          return super.send(data);
        }
      };
    });
    const page=await ctx.newPage();
    if(probe&&!gm){
      let changes=0;
      page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
        if(typeof payload!=='string')return;
        try{
          const frame=JSON.parse(payload);
          if(frame.event==='postgres_changes'&&frame.payload?.data?.table==='adventure_live_signals')changes++;
        }catch{/* Other transports can use binary frames. */}
      }));
      page.on('close',()=>console.log('Encounter change notifications received',changes));
    }
    await page.goto(origin);await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
    await page.evaluate(({gm,map,fight,actors,testArt,testFastSignals,testMoveSync,separateBattle})=>{
      const frame=document.createElement('iframe');
      frame.style='position:fixed;inset:0;width:100vw;height:100vh;z-index:9999';
      window.aleaAdventureEncounterContext=()=>({id:fight.id,active:true,presented:true,height:()=>{},gm,map,testFastSignals,separateBattle,
        get testMoveSync(){return window.probeMoveSync??testMoveSync;},
        scope:'campaign_id=eq.'+fight.campaign_id+'&session_id=eq.'+fight.session_id+'&map_id=eq.'+map.id,
        ...(testArt?{loadFigureArt:async()=>{},drawFigure:(actor,w)=>window.aleaCombatPaperDollMap.renderAdventureToken(actor,w)}:{}),
        visibleFigures:()=>actors.map(a=>a.source_instance_key),refresh:()=>{},fail:e=>{throw e;}});
      document.body.append(frame);frame.src='?view=adventure-encounter';
    },{gm,map,fight,actors,testArt:!probe,separateBattle:probe?.separateBattle===true,testMoveSync:process.env.ALEA_PROBE_MOVE_SYNC!=='0',testFastSignals:!!probe&&process.env.ALEA_PROBE_FAST_SIGNALS==='1'});
    await page.waitForFunction(()=>document.querySelector('iframe[src="?view=adventure-encounter"]')?.contentWindow?.aleaEnterEmbeddedEncounter);
    const frame=page.frames().find(f=>f.url().endsWith('?view=adventure-encounter'));
    await frame.locator('#loginScreen').waitFor({state:'visible'});
    await frame.evaluate(async({gm,fight,session})=>{
      centralCampaignId=fight.campaign_id;centralCampaignRole=gm?'gm':'player';
      supabaseSession=session?{user:{id:session.uid},access_token:session.token}:{user:{id:crypto.randomUUID()},access_token:'fixture'};
      document.querySelector('#loginScreen').classList.add('hidden');
      document.querySelector('main').classList.remove('hidden');
      document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
      window.dbJson=window.fixtureRead;
      if(session){
        if(SUPABASE_URL!=='https://wkiuyklzzroavclnsxna.supabase.co')throw Error('DEV only');
        window.dbJson=async(path,options={})=>{
          if(!['rpc/share_adventure_roll','rpc/read_adventure_live','rpc/move_adventure_combatant',
            'rpc/adventure_player_turn','rpc/read_adventure_eldsalamander_poses','rpc/encounter_sync','rpc/kandra_sync_board','rpc/encounter_board','combatants','combat_instances','combat_log'].includes(path.split('?')[0]))return window.fixtureRead(path,options);
          const r=await fetch(SUPABASE_URL+'/rest/v1/'+path,{method:options.method||'GET',signal:options.signal,
            headers:{...options.headers,apikey:SUPABASE_KEY,'x-client-info':'alea-adventure-combat',
              Authorization:'Bearer '+supabaseSession.access_token,'Content-Type':'application/json'},body:options.body});
          if(!r.ok)throw Object.assign(Error('DEV RPC '+r.status),{status:r.status});
          const text=await r.text();return text?JSON.parse(text):null;
        };
        window.probeRequest=window.dbJson;
      }else window.WebSocket=class {
        readyState=1;
        constructor(){queueMicrotask(()=>this.onopen?.());}
        close(){}
        send(raw){
          const {event,topic,ref,payload}=JSON.parse(raw);
          if(event!=='phx_join'||payload.config.postgres_changes[0].table!=='adventure_live_signals')return;
          const emit=(event,payload)=>this.onmessage({data:JSON.stringify({event,topic,ref,payload})});
          window.notifyFight=revision=>emit('postgres_changes',{data:{schema:'public',table:'adventure_live_signals',
            type:'UPDATE',record:{encounter_id:fight.id,revision}}});
          queueMicrotask(()=>emit('phx_reply',{status:'ok',response:{postgres_changes:[{id:1}]}}));
        }
      };
      if(!session&&!gm){
        const read=window.dbJson;
        window.historyReadFailures=0;
        window.dbJson=(path,options)=>{
          if(path.startsWith('combat_log?')&&path.includes('turn_undo')&&!window.historyReadFailures){
            window.historyReadFailures++;
            throw new TypeError('Simulated transient history failure');
          }
          return read(path,options);
        };
      }
      await window.aleaEnterEmbeddedEncounter();
    },{gm,fight,session});
    return frame;
  }
  try{
    if(probe)return await probe.run(open,actors);
    player=await open(false);
    assert.equal(await player.evaluate(()=>window.historyReadFailures),1);
    const gm=await open(true);
    const token='[data-token-id="'+enemy.id+'"]';
    await player.locator(token).waitFor();
    await player.locator(token+' .adventure-initials').waitFor({timeout:3500});
    const path='hermes/battle-pose-cutout/'+uuid()+'/'+'a'.repeat(64)+'.webp';
    releaseArt([{actor_id:enemy.id,poses:{standard:path}}]);
    for(const frame of [player,gm])await frame.locator(token+' image[href$="'+path+'"]').waitFor({state:'attached',timeout:3500});
    await gm.evaluate(id=>dbJson('rpc/alea_move_multhex',{method:'POST',body:JSON.stringify({
      p_combatant_id:id,p_path:[{q:5,r:4},{q:5,r:5},{q:6,r:5}]})}),enemy.id);
    await player.waitForFunction(sel=>document.querySelector(sel)?.getAnimations().some(a=>
      a.effect.getKeyframes().length===4),token,{timeout:3500});
    await player.waitForFunction(()=>combatants[0]?.q===6,null,{timeout:3500});
    await gm.evaluate(async()=>{
      window.alea3dCombatRoll=async()=>[{sides:20,value:7,rolls:[{value:7}]}];
      await combatRollDice([{sides:20,qty:1}],'Anfall',{kind:'attack',roller:combatants[0],target:combatants[1]});
    });
    await player.locator('#combatDiceLayer [role=status]').filter({hasText:'T20'}).waitFor({timeout:3500});
    const result=await player.locator('#combatDiceLayer [role=status]').innerText();
    assert.match(result,/7/);assert.match(result,/Skelett/);
    hero.current_kp=9;fight.active_actor_id=hero.id;
    logs.push({id:1,actor_id:enemy.id,target_id:hero.id,phase:'damage',round_number:1,player_visible:true,
      event_type:'damage',details:{kp_before:12,kp_after:9}});
    await signal(null,true);
    await player.locator('.combat-indicator-loss').filter({hasText:'−3 KP'}).waitFor({timeout:3500});
    assert.equal(await player.evaluate(()=>activeCombat.active_actor_id),hero.id);
    await player.evaluate(()=>renderCombat());
    assert.equal(await player.locator('.combat-indicator-loss').textContent(),'−3 KP');
    return 'Bent movement, T20 = 7, −3 KP and next turn reached the player.';
  }finally{await Promise.all(contexts.map(c=>c.close()));}
}
