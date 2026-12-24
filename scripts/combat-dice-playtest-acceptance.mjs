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
   settings:{origin:'adventure',opening_initiative:true,rows:18}};
  const actors=['Astrid','Skelettvakt','Dolt skelett'].map((name,i)=>({
   id:randomUUID(),combat_id:encounter.id,source_id:randomUUID(),source_instance_key:randomUUID(),
   name_snapshot:name,side:i?'enemies':'heroes',source_type:i?'monster':'character',visible_to_players:i<2,
   status:'active',q:i+1,r:2,current_kp:10,max_kp:10,movement_max:8,movement_remaining:8,
   state:{smi:10},sort_order:i
  }));
  const expectedColors=['#0b3522','#641b1d'];
  const errors=[];
  let commits=0,logs=[];
  const gm=await mount(true),player=await mount(false);
  try{
   assert.equal(await player.frame.getByRole('button',{name:'▶ Play',exact:true}).count(),0);
   assert.equal(await player.frame.locator('[data-token-id="'+actors[2].id+'"]').count(),0);
   // The overlay expires independently of player-frame and WebGL scheduling.
   await gm.frame.evaluate(()=>{
    const observer=new MutationObserver(()=>{
     const text=document.querySelector('#combatRecordedInitiativeDice span')?.textContent;
     if(text?.includes('T10')){window.__initiativeSummary=text;observer.disconnect()}
    });
    observer.observe(document.getElementById('combatDiceLayer'),{subtree:true,childList:true});
   });
   await gm.frame.getByRole('button',{name:'▶ Play',exact:true}).click();
   await gm.frame.waitForFunction(()=>activeCombat?.phase==='movement');
   assert.equal(commits,1);
   await player.frame.evaluate(()=>loadActiveCombat());
   const stage='#combatRecordedInitiativeDice';
   const readList=frame=>frame.evaluate(()=>({
    label:document.querySelector('.combat-participant-list .combat-target-note')?.textContent,
    rows:[...document.querySelectorAll('.combat-participant-list .combatant-card')].map(row=>[
     row.querySelector('.combatant-name-text').textContent,row.querySelector('.combat-order-number').textContent,
     row.querySelector('.combat-row-init b')?.textContent
    ]), announced:document.querySelector('#combatRecordedInitiativeDice')?.textContent
   }));
   const waitForWinner=(frame,name)=>frame.waitForFunction(name=>{
    const row=document.querySelector('.combat-participant-list .combatant-card');
    return row?.querySelector('.combatant-name-text').textContent===name&&
     row.querySelector('.combat-order-number').textContent==='1';
   },name);
   await Promise.all([gm,player].map(async role=>{
    const overlay=role.frame.locator(stage+'.painted');
    await overlay.locator('canvas.arcane-initiative-dice').waitFor({state:'visible',timeout:4300});
    const result=await role.frame.evaluate(()=>({
     random:window.__randomCalls,colors:[...window.__drawnInitiativeColors].sort(),
     summary:document.getElementById('combatRecordedInitiativeDice').textContent,
     busy:combatDiceBusy,initiative:activeCombat.round_number
    }));
    assert.equal(result.random,0);
    assert.deepEqual(result.colors,expectedColors);
    assert.equal(result.busy,false);
    assert.equal(result.initiative,1);
    assert.equal(result.summary,'Slår initiativ …');
    const before=await readList(role.frame);
    assert.equal(before.label,'Slår initiativ …');
    assert.deepEqual(before.rows.slice(0,2),[['Astrid','—','—'],['Skelettvakt','—','—']]);
    assert.doesNotMatch(result.summary,/Dolt skelett/);
    assert.equal(await overlay.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
   }));
   if(process.env.ALEA_CAPTURE){
    await gm.page.waitForTimeout(490);
    await gm.page.screenshot({path:process.env.ALEA_CAPTURE+'/start-'+viewport.width+'.png'});
    await player.page.screenshot({path:process.env.ALEA_CAPTURE+'/roll-'+viewport.width+'.png'});
   }
   await player.frame.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
   assert.equal(await player.frame.locator(stage).count(),0);
   await player.frame.evaluate(()=>loadActiveCombat());
   assert.equal(await player.frame.locator(stage).count(),0);
   await Promise.all([gm,player].map(role=>waitForWinner(role.frame,'Skelettvakt')));
   assert.match(await gm.frame.evaluate(()=>window.__initiativeSummary),/1\. Skelettvakt .*T10 10 = 20.*2\. Astrid .*T10 5 = 15/);
   await gm.frame.locator(stage).waitFor({state:'detached'});
   const colored=await gm.frame.evaluate(async()=>{
    const [hero,foe]=combatants;
    const assertVisible=tag=>{if(getComputedStyle(tag).visibility!=='visible')throw Error('Label missing before landing');};
    window.alea3dCombatRoll=async specs=>{
     window.__last3d=specs;
     const tag=document.getElementById('combatDiceTag');
     window.__whileRolling=tag?.textContent;
     assertVisible(tag);
     const host=document.getElementById('combatDiceHost');
     const c=host.querySelector('canvas')||host.appendChild(document.createElement('canvas'));
     c.width=390;c.height=390;
     const ctx=c.getContext('2d');
     ctx.fillStyle='#956531';ctx.fillRect(268,35,34,32);
     ctx.fillRect(318,48,30,31);
     return [{sides:20,value:12}]
    };
    const labels=[];
    let prior=null;
    for(const [kind,roller,target] of [['attack',hero,foe],['body',hero,foe],['damage',hero,foe],['shield',foe,hero]]){
     const result=await combatRollDice([{qty:1,sides:20}],'Prov',{kind,roller,target});
     const now=performance.now();
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     const tag=document.getElementById('combatDiceTag');
     const canvas=document.querySelector('#combatDiceHost canvas').getBoundingClientRect();
     const plaque=tag.getBoundingClientRect();
     const left=canvas.left+268/390*canvas.width,right=canvas.left+348/390*canvas.width;
     const top=canvas.top+35/390*canvas.height,bottom=canvas.top+79/390*canvas.height;
     if(!tag.hasAttribute('data-landed')||plaque.left<0||plaque.right>innerWidth||
      plaque.top<0||plaque.bottom>innerHeight||
      (plaque.left<right&&plaque.right>left&&plaque.top<bottom&&plaque.bottom>top))
       throw Error('Plaque is offscreen, detached or overlapping the settled dice: '+JSON.stringify({plaque,canvas,innerWidth,innerHeight}));
     labels.push([document.getElementById('combatDiceTag').textContent,window.__whileRolling,window.__last3d[0].themeColor,result.total,prior==null||now-prior>=700]);
     prior=now;
    }
    const groups=[{kind:'weapon',qty:2,sides:8},{kind:'bonus',qty:1,sides:4}];
    window.alea3dCombatRoll=async (specs,split)=>{
     if(!split||specs.length!==2)throw Error('Missing damage groups');
     window.__plates=[...document.querySelectorAll('.combat-dice-tag')].map(n=>n.textContent);
     for(const id of ['combatDiceHost','combatBonusHost']){
      const host=document.getElementById(id);
      const canvas=host.querySelector('canvas')||host.appendChild(document.createElement('canvas'));
      canvas.width=canvas.height=300;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#956531';ctx.fillRect(130,100,40,40);
     }
     return [{sides:8,value:6},{sides:8,value:4},{sides:4,value:3}];
    };
    const damage=await combatRollDice(groups,'Skada',{kind:'damage',roller:hero,target:foe,groups});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const [main,bonus]=[...document.querySelectorAll('.combat-dice-tag[data-landed]')].map(n=>n.getBoundingClientRect());
    if(!main||!bonus||main.right>bonus.left||main.left<0||bonus.right>innerWidth)throw Error('Damage plates overlap or are missing');
    labels.push([...window.__plates,damage.total]);
    return labels;
   });
   assert.deepEqual(colored,[
    ['Attack','Attack','#24543d',12,true],
    ['Träffområde','Träffområde','#24543d',12,true],
    ['Skada','Skada','#24543d',12,true],
    ['Sköldparering','Sköldparering','#6d2723',12,true],
    ['Skada · 2T8','Skadebonus · 1T4',13]
   ]);
   await gm.frame.locator('#combatDiceTag').waitFor({state:'detached'});
   await gm.frame.evaluate(async()=>{
    window.alea3dCombatRoll=undefined;
    await combatRollDice([{qty:1,sides:20}],'Reservprov',{kind:'attack',roller:combatants[0]});
   });
   assert.equal(await gm.frame.locator('#combatDiceTag[data-landed]').count(),0);
   assert.match(await gm.frame.locator('#combatDiceReadout').textContent(),/Reservprov/);
   await gm.frame.locator('#combatDiceTag').waitFor({state:'detached'});
   await gm.frame.evaluate(()=>{
    let count=0;
    window.combatRollD10=()=>{window.__tens=++count;return 10-count;};
    window.alea3dCombatRoll=()=>{window.__randomCalls++;throw Error('unexpected roll')};
   });
   await gm.frame.evaluate(()=>endCombatTurn(null,activeCombat.active_actor_id));
   assert.equal(await gm.frame.locator(stage).count(),0);
   // Measure inside the frame from a real click. Exclude Playwright's own
   // polling, screenshots and the other client's controlled transport.
   const endButton=gm.frame.locator('.combat-row-end:visible:not(:disabled)').first();
   await gm.frame.evaluate(()=>{
    document.addEventListener('click',event=>{
     if(!event.target.closest('.combat-row-end'))return;
     const start=performance.now();
     const check=()=>{
      const button=document.querySelector('.combat-row-end:not(:disabled)');
      if(activeCombat?.round_number===2&&combatCanEndTurn(combatActiveActor())&&
          !combatDiceBusy&&button?.getClientRects().length){
       window.__turnReady=Math.round(performance.now()-start);
      }else requestAnimationFrame(check);
     };
     requestAnimationFrame(check);
    },{capture:true,once:true});
   });
   await endButton.click();
   await gm.frame.waitForFunction(()=>Number.isFinite(window.__turnReady));
   const ready=await gm.frame.evaluate(()=>window.__turnReady);
   assert.equal(encounter.round_number,2);
   assert.deepEqual(encounter.initiative.results.map(result=>result.die),[9,8]);
   assert.equal(await gm.frame.evaluate(()=>window.__tens),2);
   assert.equal(await gm.frame.evaluate(()=>window.__randomCalls),0);
   const winner=actors.find(a=>a.id===encounter.active_actor_id).name_snapshot;
   assert.equal(winner,'Astrid','fixture must reverse the round order');
   await player.frame.evaluate(()=>loadActiveCombat());
   for(const role of [gm,player]){
    const held=await readList(role.frame);
    assert.equal(held.label,'Föregående runda');
    assert.deepEqual(held.rows.slice(0,2),[['Skelettvakt','1','20'],['Astrid','2','15']]);
    assert.equal(held.announced,'Slår initiativ …');
    assert.equal(await role.frame.evaluate(()=>combatDiceBusy),false);
   }
   await player.frame.evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
   await waitForWinner(player.frame,'Astrid');
   const before=encounter.active_actor_id;
   await endButton.click();
   await gm.frame.waitForFunction(id=>activeCombat?.active_actor_id&&activeCombat.active_actor_id!==id,before);
   assert.equal(await gm.frame.locator(stage).count(),0);
   await waitForWinner(gm.frame,'Astrid');
   assert.equal(encounter.round_number,2);
   assert.equal(await gm.frame.evaluate(()=>window.__tens),2);
   // Reuse the same renderer with a larger party, including an allied SLP.
   for(const [name,side,type] of [
    ['Lyra','heroes','character'],['Evalin','heroes','character'],
    ['Gravgast','enemies','monster'],['Väktare','heroes','npc']
   ]){
    actors.push({...actors[0],name_snapshot:name,side,source_type:type,id:randomUUID(),
      source_id:randomUUID(),source_instance_key:randomUUID(),q:actors.length+1,sort_order:actors.length});
   }
   const visible=actors.filter(a=>a.visible_to_players);
   encounter.round_number=3;
   encounter.active_actor_id=visible[0].id;
   encounter.initiative={status:'resolved',order:visible.map(a=>a.id)};
   visible.forEach((a,i)=>logs.push({combat_id:encounter.id,round_number:3,actor_id:a.id,
    event_type:'initiative',player_visible:true,created_at:new Date().toISOString(),
    details:{rank:i+1,smi:10,die:10-i,total:20-i}}));
   await gm.frame.evaluate(()=>loadActiveCombat());
   const crowd=gm.frame.locator(stage+'.painted[data-renderer="threejs"]');
   await crowd.waitFor({state:'visible'});
   await gm.frame.waitForFunction(()=>document.querySelector('#combatRecordedInitiativeDice span')?.textContent.includes('6. Väktare'));
   assert.match(await crowd.textContent(),/6\. Väktare \(SLP\) · SMI 10 \+ T10 5 = 15/);
   await player.page.emulateMedia({reducedMotion:'reduce'});
   await player.frame.evaluate(()=>loadActiveCombat());
   await player.frame.locator(stage+'.painted[data-renderer="fallback"]').waitFor({state:'visible'});
   assert.equal(await player.frame.locator('canvas.arcane-initiative-dice').count(),0);
   assert.doesNotMatch(await player.frame.locator(stage).textContent(),/Dolt skelett/);
   assert.deepEqual(await gm.frame.evaluate(()=>[...window.__drawnInitiativeColors].sort()),['#0b3522','#102e52','#641b1d']);
   if(process.env.ALEA_CAPTURE){
    await gm.page.waitForTimeout(410);
    await crowd.screenshot({path:process.env.ALEA_CAPTURE+'/group-'+viewport.width+'.png'});
   }
   assert.deepEqual(errors,[]);
   console.log(viewport.width+': GM + player, WebGL, reduced motion, hidden actor, single Play, saved faces, colors, attacks, skip, ordinary turns and round 2 passed. GM click to usable controls (local fixture): '+ready+' ms');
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
    // DEV commits the round boundary in two steps, with one receipt per write.
    if(key==='rpc/dev_round_transition'){
     const {p_fight,p_actor,p_round,p_initiative}=JSON.parse(options.body);
     assert.equal(gm,true);
     assert.equal(p_fight,encounter.id);
     assert.equal(p_actor,encounter.active_actor_id);
     assert.equal(p_round,encounter.round_number);
     if(!p_initiative)encounter.round_number++;
     encounter.initiative=p_initiative||{status:'pending',order:[],results:[]};
     encounter.phase=p_initiative?'movement':'initiative';
     encounter.active_actor_id=encounter.initiative.order[0]??null;
     for(const result of encounter.initiative.results){
      const actor=actors.find(a=>a.id===result.combatant_id);
      actor.state={...actor.state,initiative_rank:result.rank,initiative_total:result.total,initiative_roll:result.die};
      logs.push({combat_id:p_fight,actor_id:actor.id,round_number:p_round,event_type:'initiative',
       player_visible:true,created_at:new Date().toISOString(),details:result});
     }
     return {id:p_fight,round:encounter.round_number,phase:encounter.phase,actor:encounter.active_actor_id,
      order:encounter.initiative.order};
    }
    if(key.startsWith('combat_instances?')){
     if(options.method==='PATCH')Object.assign(encounter,JSON.parse(options.body));
     return [{...encounter,opening_initiative:true,rows:18}];
    }
    if(key.startsWith('combatants?')){
     if(options.method==='PATCH'){
      const id=new URLSearchParams(key.split('?')[1]).get('id')?.slice(3);
      Object.assign(actors.find(actor=>actor.id===id),JSON.parse(options.body));
     }
     return actors.filter(a=>gm||a.visible_to_players);
    }
    if(key.startsWith('combat_log')){
     if(options.method==='POST')logs.push(...[JSON.parse(options.body)].flat().map(x=>({...x,created_at:new Date().toISOString()})));
     return logs;
    }
    return [];
   });
   const page=await ctx.newPage();
   page.on('pageerror',err=>errors.push(err.message));
   page.on('console',msg=>{if(msg.text().includes('Visar sparad'))errors.push(msg.text())});
   page.setDefaultTimeout(16000);
   await page.goto(origin);
   await page.waitForFunction(()=>window.aleaEnterEmbeddedEncounter);
   await page.evaluate(({encounter,map,actors,gm})=>{
    const iframe=document.createElement('iframe');
    iframe.id='diceFixture';iframe.style='position:fixed;inset:0;width:100vw;height:100vh;background:#15110c;z-index:9999';
    window.aleaAdventureEncounterContext=child=>child===iframe.contentWindow?{
     id:encounter.id,gm,map,active:true,presented:true,
     scope:'campaign_id=eq.'+encounter.campaign_id+'&session_id=eq.'+encounter.session_id+'&map_id=eq.'+map.id,
     visibleFigures:()=>actors.filter(a=>a.visible_to_players).map(a=>a.source_instance_key),
     refresh:async()=>{},height:()=>{}
    }:null;
    document.body.append(iframe);iframe.src='?view=adventure-encounter';
   },{encounter,map,actors,gm});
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
    const context=CanvasRenderingContext2D.prototype,fill=context.fillRect;
    window.__drawnInitiativeColors=new Set();
    context.fillRect=function(...rect){
     if(['#0b3522','#641b1d','#102e52'].includes(this.fillStyle))window.__drawnInitiativeColors.add(this.fillStyle);
     return fill.apply(this,rect);
    };
    await window.aleaEnterEmbeddedEncounter();
   },{campaign,gm});
   await frame.locator('.combat-map-svg').waitFor({state:'visible'});
   return {page,frame,ctx}
  }
 }
}finally{await browser.close()}
