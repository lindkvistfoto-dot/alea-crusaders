// Standalone browser acceptance of the actual map-encounter Play button.
// No credentials/database; the transport returns a controlled RPC receipt.
// Run: CHROMIUM_PATH=... node scripts/combat-dice-playtest-acceptance.mjs http://127.0.0.1:4173
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';

const [origin]=process.argv.slice(2);
assert.equal(new URL(origin).hostname,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
const viewports=[{width:1366,height:850},{width:390,height:844}];
try{
 for(const viewport of viewports){
  const session=randomUUID(),campaign=randomUUID();
  const map={id:randomUUID(),name:'Bystrid',width:1160,height:840,image_url:''};
  const encounter={id:randomUUID(),name:'Bystrid',campaign_id:campaign,map_id:map.id,session_id:session,
   status:'active',round_number:1,phase:'initiative',active_actor_id:null,
   settings:{origin:'adventure',position_scope:'battle',opening_initiative:true,rows:18}};
  const actors=['Astrid','Skelettvakt','Dolt skelett'].map((name,i)=>({
   id:randomUUID(),combat_id:encounter.id,source_id:randomUUID(),source_instance_key:randomUUID(),
   name_snapshot:name,side:i?'enemies':'heroes',source_type:i?'monster':'character',visible_to_players:i<2,
   status:'active',q:i+1,r:2,current_kp:10,max_kp:10,movement_max:8,movement_remaining:8,
   state:{smi:10},sort_order:i
  }));
  const expectedColors=Object.fromEntries(actors.filter(a=>a.visible_to_players).map(a=>a.id).sort()
   .map((id,index)=>[id,['#d7544d','#4f86c6'][index]]));
  let commits=0,logs=[];
  const gm=await mount(true),player=await mount(false);
  try{
   assert.equal(await player.frame.getByRole('button',{name:'▶ Play',exact:true}).count(),0);
   assert.equal(await player.frame.locator('[data-token-id="'+actors[2].id+'"]').count(),0);
   await gm.frame.getByRole('button',{name:'▶ Play',exact:true}).click();
   await gm.frame.waitForFunction(()=>activeCombat?.phase==='movement');
   assert.equal(commits,1);
   await player.frame.evaluate(()=>loadActiveCombat());
   await Promise.all([gm,player].map(async role=>{
    await role.frame.waitForFunction(()=>window.__recordedFaces?.length===2||window.__replayError);
    const result=await role.frame.evaluate(()=>({
     faces:window.__recordedFaces,error:window.__replayError,random:window.__randomCalls,canvas:window.__recordedCanvas
    }));
    assert.deepEqual(result,{faces:[10,5],error:undefined,random:0,canvas:true});
    const palette=await role.frame.evaluate(()=>({
     textures:[...window.__drawnInitiativeColors].sort(),
     legend:Object.fromEntries([...document.querySelectorAll('#combatInitiativeLegend .combat-initiative-chip')].map(chip=>
      [chip.dataset.combatantId,chip.style.getPropertyValue('--initiative-color')]))
    }));
    assert.deepEqual(palette.textures,Object.values(expectedColors).sort());
    assert.deepEqual(palette.legend,expectedColors);
    const legend=role.frame.locator('#combatInitiativeLegend');
    assert.equal(await legend.getByText('Dolt skelett').count(),0);
    assert.equal(await legend.getByText(/T10 10/).count(),1);
    assert.equal(await legend.getByText(/T10 5/).count(),1);
   }));
   for(const role of [gm,player]){
    await role.frame.locator('#combatRecordedInitiativeDice').waitFor({state:'detached'});
    await role.frame.locator('#combatInitiativeLegend.show').waitFor({state:'detached'});
   }
   const colored=await gm.frame.evaluate(async()=>{
    const [hero,foe]=combatants;
    window.alea3dCombatRoll=async specs=>{
     window.__last3d=specs;
     window.__whileRolling=document.getElementById('combatDiceTag')?.textContent;
     return [{sides:20,value:12}]
    };
    const labels=[];
    let prior=null;
    for(const [kind,roller,target] of [['attack',hero,foe],['body',hero,foe],['damage',hero,foe],['shield',foe,hero]]){
     const result=await combatRollDice([{qty:1,sides:20}],'Prov',{kind,roller,target});
     const now=performance.now();
     labels.push([document.getElementById('combatDiceTag').textContent,window.__whileRolling,window.__last3d[0].themeColor,result.total,prior==null||now-prior>=700]);
     prior=now;
    }
    return labels;
   });
   assert.deepEqual(colored,[
    ['Färdighetsslag · Astrid','Färdighetsslag · Astrid','#24543d',12,true],
    ['Kroppsdel · Astrid','Kroppsdel · Astrid','#24543d',12,true],
    ['Skada · Astrid','Skada · Astrid','#24543d',12,true],
    ['Sköldparering · Skelettvakt','Sköldparering · Skelettvakt','#6d2723',12,true]
   ]);
   await gm.frame.locator('#combatDiceTag').waitFor({state:'detached'});
   await gm.frame.evaluate(()=>{
    const diceHost=document.getElementById('combatDiceHost');
    window.alea3dCombatClear=async()=>{diceHost.replaceChildren()};
    window.alea3dCombatRoll=async specs=>{
     window.__laterNotation=specs;
     diceHost.append(document.createElement('canvas'));
     return specs.map((spec,groupId)=>({sides:spec.sides,groupId,value:9-groupId}));
    };
   });
   for(let i=0;i<2;i++)await gm.frame.evaluate(()=>endCombatTurn(null,activeCombat.active_actor_id));
   assert.equal(encounter.round_number,2);
   assert.deepEqual(encounter.initiative.results.map(result=>result.die),[9,8]);
   const later=await gm.frame.evaluate(()=>({
    notation:window.__laterNotation.map(spec=>spec.themeColor),
    participants:[...combatInitiativeVisuals.values()].map(entry=>entry.combatant_id)
   }));
   assert.deepEqual(later.notation,later.participants.map(id=>expectedColors[id]));
   await gm.frame.locator('#combatDiceHost canvas').waitFor({state:'detached'});
   console.log(viewport.width+': Play committed once; real WebGL matched [10,5] and both die textures; private actor absent; matching later-round colors, cleanup and sided attack/defense labels passed');
  }finally{await Promise.all([gm.ctx.close(),player.ctx.close()])}

  async function mount(gm){
   const ctx=await browser.newContext({viewport,hasTouch:viewport.width<600});
   await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname.includes('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
    return url.origin===origin?route.continue():route.abort();
   });
   await ctx.exposeFunction('diceFixtureTransport',(key,options={})=>{
    if(key.startsWith('rpc/roll_prepared_adventure_opening_initiative')){
     assert.equal(gm,true);
     assert.equal(++commits,1);
     const args=JSON.parse(options.body);
     assert.equal(args.p_encounter,encounter.id);
     assert.deepEqual(Object.keys(args.p_smi).sort(),[actors[0].id,actors[1].id].sort());
     const results=actors.slice(0,2).reverse().map((actor,index)=>{
      const die=index===0?10:5,rank=index+1,smi=10;
      actor.state={...actor.state,initiative_rank:rank,initiative_roll:die,initiative_total:smi+die};
      logs.push({combat_id:encounter.id,round_number:1,actor_id:actor.id,
       event_type:'initiative',player_visible:true,created_at:new Date().toISOString(),
       details:{rank,die,smi,total:smi+die}});
      return {id:actor.id,die}
     });
     // The mock server deliberately preserves the same saved result. No client
     // RNG or 3D result is sent back to it.
     encounter.active_actor_id=results[0].id;encounter.phase='movement';
     encounter.initiative={status:'resolved',order:results.map(item=>item.id)};
     return {status:'resolved'}
    }
    if(key.startsWith('combat_instances?')||key.startsWith('adventure_player_encounters?')){
     if(!gm&&!options.method)assert.ok(key.startsWith('adventure_player_encounters?'));
     if(options.method==='PATCH')Object.assign(encounter,JSON.parse(options.body));
     return [{...encounter,position_scope:'battle',opening_initiative:true,rows:18}];
    }
    if(key.startsWith('combatants?')){
     if(options.method==='PATCH'){
      const id=new URLSearchParams(key.split('?')[1]).get('id')?.slice(3);
      Object.assign(actors.find(actor=>actor.id===id),JSON.parse(options.body));
     }
     return actors.filter(a=>gm||a.visible_to_players);
    }
    if(key.startsWith('combat_log')){
     if(options.method==='POST')logs.push(...[JSON.parse(options.body)].flat());
     return logs;
    }
    return [];
   });
   const page=await ctx.newPage();
   page.setDefaultTimeout(16000);
   await page.goto(origin);
   await page.waitForFunction(()=>window.aleaAdventureInitializer);
   await page.evaluate(async campaign=>{
    window.aleaReadAdventureCapability=async()=>({version:1,campaign_id:campaign,prepared_raster:true});
    window.aleaAdventureScopeCurrent=()=>true;
    await window.aleaAdventureInitializer({authenticated:true,campaign,userId:'fixture'});
   },campaign);
   await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
   await page.evaluate(({encounter,map,actors,gm})=>{
    const iframe=document.createElement('iframe');
    iframe.id='diceFixture';iframe.style='position:fixed;inset:0;width:100vw;height:100vh;background:#15110c;z-index:9999';
    window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
     id:encounter.id,gm,map,active:true,presented:true,separateBattle:true,
     scope:'campaign_id=eq.'+encounter.campaign_id+'&session_id=eq.'+encounter.session_id+'&map_id=eq.'+map.id,
     visibleFigures:()=>actors.filter(a=>a.visible_to_players).map(a=>a.source_instance_key),
     refresh:async()=>{},height:()=>{}
    }:null;
    document.body.append(iframe);iframe.src='?view=adventure-encounter';
   },{encounter,map,actors,gm});
   await page.waitForFunction(()=>document.querySelector('#diceFixture')?.contentWindow?.aleaAdventureInitializer);
   await page.evaluate(async campaign=>{
    const w=document.querySelector('#diceFixture').contentWindow;
    w.aleaReadAdventureCapability=async()=>({version:1,campaign_id:campaign,prepared_raster:true});
    w.aleaAdventureScopeCurrent=()=>true;
    await w.aleaAdventureInitializer({authenticated:true,campaign,userId:'fixture'});
   },campaign);
   await page.waitForFunction(()=>document.querySelector('#diceFixture')?.contentWindow?.aleaPlayRecordedInitiative);
   const frame=page.frames().find(f=>f.url().endsWith('?view=adventure-encounter'));
   await frame.locator('#loginScreen').waitFor({state:'visible'});
   await frame.evaluate(async({campaign,gm})=>{
    centralCampaignId=campaign;centralCampaignRole=gm?'gm':'player';
    document.querySelector('#loginScreen').classList.add('hidden');
    document.querySelector('main').classList.remove('hidden');
    document.querySelectorAll('main > section').forEach(el=>el.classList.toggle('hidden',el.id!=='combatPage'));
    window.dbJson=window.diceFixtureTransport;
    window.alea3dCombatPrepare=()=>{};
    window.__randomCalls=0;
    window.alea3dCombatRoll=()=>{window.__randomCalls++;throw Error('played random dice during authoritative replay')};
    const play=window.aleaPlayRecordedInitiative;
    window.aleaPlayRecordedInitiative=async(...args)=>{
     const context=CanvasRenderingContext2D.prototype;
     const fill=context.fillRect;
     window.__drawnInitiativeColors=new Set();
     const wanted=new Set(args[2]);
     context.fillRect=function(...rect){
      if(wanted.has(this.fillStyle))window.__drawnInitiativeColors.add(this.fillStyle);
      return fill.apply(this,rect);
     };
     try{
      const faces=await play(...args);
      window.__recordedCanvas=!!document.querySelector('#combatRecordedInitiativeDice[data-renderer="threejs"] canvas');
      return window.__recordedFaces=faces;
     }
     catch(e){window.__replayError=e.message;throw e}
     finally{context.fillRect=fill}
    };
    await window.aleaEnterEmbeddedEncounter();
   },{campaign,gm});
   await frame.locator('.combat-map-svg').waitFor({state:'visible'});
   return {page,frame,ctx}
  }
 }
}finally{await browser.close()}
