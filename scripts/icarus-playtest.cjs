// CHROMIUM_PATH=... ICARUS_LYRA=/path/to/verified.webp node scripts/adventure-player-turns.cjs http://127.0.0.1:5187 --icarus
const assert=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
module.exports=async({tables,spell,id})=>{
 const asset=require('../tests/fixtures/adventure-figure-art.json').assets.find(x=>x.asset_key==='arcane-hero-class-lyra');
 const body=fs.readFileSync(process.env.ICARUS_LYRA);
 assert.equal(crypto.createHash('sha256').update(body).digest('hex'),asset.app_sha256);
 const db=await (await import('../tests/fixtures/icarus-db.mjs')).icarusDB(-1,7);
 const query=async(q,args=[])=>(await db.query(q,args)).rows;
 const f=id(1),a=id(2),hero=tables.combatants[0];
 Object.assign(spell,{name:'LUFTVÄG',spell_key:'luftvag',range_text:'Beröring',duration_text:'Sx1 minuter',kvick:false});
 Object.assign(hero,{name_snapshot:'Lyra Gråväv',q:-1,r:7});
 Object.assign(tables.combatants[1],{visible_to_players:false,flying:true,q:10,r:8});
 Object.assign(tables.combatants[2],{q:11,r:8});
 tables.arcane_system_assets=[asset];
 tables.rule_effects=await query('select * from rule_effects');
 tables.combatant_effects=[];
 tables.campaign_map_academy=[{configuration:{}}];
 tables.campaign_map_objects=[];
 tables.combat_hexes=[{q:0,r:7,movement_mode:'blocked',notes:'air-floor'}];
 for(const r of [6,8])for(let q=-4;q<=16;q++)tables.combat_hexes.push({q,r,movement_mode:'blocked',notes:'wall'});
 for(const h of tables.combat_hexes)await query('insert into combat_hexes values ($1,$2,$3,$4,$5)',[f,h.q,h.r,h.movement_mode,h.notes]);
 const out=process.env.ICARUS_OUT||'/tmp/icarus';
 fs.mkdirSync(out,{recursive:true});
 return {
  options:role=>role==='gm'?{viewport:{width:1540,height:1000}}:{viewport:{width:412,height:850},hasTouch:true,isMobile:true,reducedMotion:'reduce'},
  asset:url=>url.endsWith(asset.asset_path)?{body,contentType:'image/webp',headers:{'Access-Control-Allow-Origin':'*'}}:null,
  edges:async()=>(await query('select adventure_movement_edges($1) e',[a]))[0].e,
  async move(args){
   await query('delete from combatant_effects');
   for(const e of tables.combatant_effects)await query("insert into combatant_effects values ($1,$2,$3,$4,1,null,null,null)",[f,a,e.effect_id,e.status||'active']);
   const moved=(await query('select move_adventure_combatant($1,$2,$3,$4,$5) m',[a,args.p_from_q,args.p_from_r,args.p_expected_remaining,JSON.stringify(args.p_path)]))[0].m;
   Object.assign(hero,moved);return moved;
  },
  async run({gm,p,page,done,advance}){
   const click=sel=>p.locator(sel).first().click({timeout:5000});
   const sync=async()=>{advance();await p.evaluate(()=>aleaPlayerTurns.refresh());for(const view of [gm,p])await view.evaluate(()=>loadActiveCombat(activeCombat.id));};
   const zoom=()=>gm.evaluate(()=>{combatMapView={zoom:2.85,x:45,y:184};combatMapPreset=null;combatMapApplyView()});
   const shot=async(name)=>gm.locator('.combat-map-svg').screenshot({path:out+'/'+name+'.png',timeout:4000});
   const cast=async()=>{
    await click('.combat-row-magic');await done('select');
    await p.evaluate(()=>selectCombatPreparedSpell(combatActiveActor().id,combatSpellKey(combatSpellOptions(combatActiveActor())[0])));await done('spell');
    await click('.combat-confirm-magic');await done('prepare');
   };
   const lyra='[data-token-id="'+a+'"]';
   const wait=ms=>gm.waitForTimeout(ms);
   let session,frames=[];
   async function record(name){
    if(!process.env.ICARUS_RECORD)return;
    const board=gm.locator('.combat-map-svg');await board.scrollIntoViewIfNeeded();
    const box=await board.boundingBox();
    fs.writeFileSync(out+'/'+name+'.json',JSON.stringify(box));
    session=await gm.page().context().newCDPSession(gm.page());
    frames=[];
    session.on('Page.screencastFrame',({data,metadata,sessionId})=>{
     session.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
     const file=name+'-'+frames.length+'.jpg';
     fs.writeFileSync(out+'/'+file,Buffer.from(data,'base64'));
     frames.push({file,t:metadata.timestamp});
    });
    await session.send('Page.startScreencast',{format:'jpeg',quality:94,everyNthFrame:1});
    await wait(350);
   }
   async function stop(name){
    if(!session)return;
    await session.send('Page.stopScreencast');await session.detach();session=null;
    frames.sort((a,b)=>a.t-b.t);
    fs.writeFileSync(out+'/'+name+'.txt',frames.map(({file,t},i)=>"file '"+file+"'\nduration "+(frames[i+1]?frames[i+1].t-t:.5)).join('\n')+'\n');
   }
   async function preview(expected,beyond=1){
    for(const view of [gm,p]){
     const result=await view.evaluate(async beyond=>{
      const actor=combatActiveActor();
      await aleaPrepareMovement(actor);
      return [!!combatMovementHexPath(actor,0,7),!!combatMovementHexPath(actor,beyond,7)];
     },beyond);
     assert.deepEqual(result,[false,expected]);
    }
   }
   async function obstacle(note,door=false){
    tables.combat_hexes[0].notes=note;
    await query('update combat_hexes set notes=$1 where q=0 and r=7',[note]);
    const geometry=door?[{movement:true,closed:false,points:[[173,310],[173,390]]}]:[];
    tables.campaign_map_academy[0].configuration={geometry};
    await query('update campaign_map_academy set configuration=$1',[JSON.stringify({geometry})]);
    await sync();
   }
   try{
    // Send a previously planned route to the same SQL lock even when the
    // updated UI correctly refuses the destination. Nothing may move.
    const rejected=async(end=1)=>{
     const path=[{q:0,r:7},...(end?[{q:end,r:7}]:[])];
     await assert.rejects(query('select move_adventure_combatant($1,-1,7,8,$2)',[a,JSON.stringify(path)]),/blockerad/);
     assert.equal((await query('select q from combatants where id=$1',[a]))[0].q,-1);
    };
    await preview(false);await rejected();
    await zoom();await shot('ground');
    assert.equal(await gm.locator('[data-hero-class="lyra"]').count(),1);
    const sigil=lyra+' [data-casting-rune]';
    const wheel=view=>view.locator(sigil+' image').first().getAttribute('transform');
    const pulse=view=>view.locator(lyra+' [data-rim="cast"]').evaluate(node=>node.style.opacity);
    assert.equal(await gm.locator(sigil).count(),0);
    await cast();
    await sync();
    for(const view of [gm,p]){
     await view.locator(lyra+' [data-rim="cast"]').waitFor({state:'attached',timeout:5000});
     assert.equal(await view.locator(sigil).count(),1);
     assert.equal(await view.locator(sigil).getAttribute('pointer-events'),'none');
     assert.equal(await view.locator(lyra+' [data-casting-ready]').getAttribute('data-casting-ready'),'0');
    }
    const a1=await wheel(gm),mobile=await wheel(p),mobilePulse=await pulse(p);
    await wait(420);
    assert.notEqual(await wheel(gm),a1);
    assert.equal(await wheel(p),mobile);
    assert.equal(await pulse(p),mobilePulse);
    await shot('preparing');
    tables.combat_instances[0].round_number=2;await sync();
    for(const view of [gm,p]){
     assert.equal(await view.locator(lyra+' [data-casting-ready]').getAttribute('data-casting-ready'),'1');
     assert.equal(await view.locator(sigil).count(),1);
    }
    await wait(620);await shot('ready');

    await record('lift');
    // Select during an in-flight board read. The response must not
    // restore an older empty selection and disable the confirm button.
    assert.equal(await p.evaluate(async()=>{
     combatSelectedTargetId=null;
     const reading=loadActiveCombat(activeCombat.id,{preserveSelectedTarget:true});
     combatChooseMagicTarget(combatActiveActor().id);
     await reading;
     return combatSelectedTargetId;
    }),a);
    await click('.combat-confirm-magic');await done('cast');
    await wait(3000);await stop('lift');await shot('air');
    for(const view of [gm,p]){
     assert.equal(await view.locator(sigil).count(),0);
     assert.equal(await view.locator(lyra+' [data-rim="cast"]').count(),0);
    }
    assert.equal(tables.combatant_effects[0].effect_id,tables.rule_effects.find(d=>d.code==='spell_luftvag').id);
    await preview(true);
    await query("insert into combatant_effects values ($1,$2,$3,'active',1,null,null,null)",[f,a,tables.combatant_effects[0].effect_id]);
    await rejected(0);
    await obstacle('wall');await preview(false);await rejected();
    await obstacle('air-floor',true);await preview(false);await rejected();
    await obstacle('air-floor');await preview(true);
    assert.equal(await p.locator('.combat-flight-status').count(),1);
    assert.equal(await p.locator('[data-token-id="'+id(3)+'"]').count(),0);
    tables.combat_instances[0].round_number=3;await sync();await cast();
    await wait(400);await shot('both');
    for(const view of [gm,p]){
     assert.equal(await view.locator(lyra+' [data-casting-rune]').count(),1);
     assert.equal(await view.locator(lyra+' [data-rim]').count(),2);
    }
    const before=JSON.stringify(tables.combat_actions);
    await click('.combat-cancel-spell');await click('#appConfirm button:not(#appConfirmOk)');
    assert.equal(JSON.stringify(tables.combat_actions),before);
    const rejoined=await page('player');
    assert.equal(await rejoined.locator(lyra+' [data-icarus="air"] [data-casting-rune]').count(),1);
    const still=()=>rejoined.locator(lyra+' [data-icarus] > g').nth(1).getAttribute('transform');
    const first=await still();await wait(300);assert.equal(await still(),first);assert.ok(first.includes('-65.'));
    await rejoined.page().close();
    await p.evaluate(()=>combatMapSetPreset('near'));await p.locator('.combat-map-svg').screenshot({path:out+'/phone.png'});
    await click('.combat-row-move');
    await p.waitForFunction(()=>combatMovementHexPath(combatActiveActor(),1,7),null,{timeout:5000});
    assert.equal(await p.evaluate(()=>combatSetMovementPreview(0,7)),false);
    assert.equal(await p.evaluate(()=>combatSetMovementPreview(1,7)),true);
    await record('travel');await click('.combat-row-move');await done('move');await wait(2000);await stop('travel');
    assert.equal(hero.q,1);assert.equal(JSON.stringify(tables.combat_actions),before);
    await click('.combat-cancel-spell');await click('#appConfirmOk');await done('cancelSpell');
    await sync();
    for(const view of [gm,p])assert.equal(await view.locator(sigil).count(),0);
    await record('land');
    await gm.evaluate(()=>combatRemoveEffect(combatActiveEffects[0].id));
    await wait(3000);await stop('land');await shot('landed');
    await sync();assert.equal(await p.locator(lyra+' [data-icarus="ground"]').count(),1);
    await obstacle('air-roof');await preview(false,-1);
    tables.combatant_effects[0].effect_id=tables.rule_effects.find(d=>d.code==='spell_flyga').id;
    tables.combatant_effects[0].status='active';await sync();await preview(true,-1);
    assert.equal(await gm.evaluate(()=>moveActiveCombatantToHex(-1,7)),true);
    assert.equal(hero.q,-1);
    // Replay the prepared turn with an incoming reaction. Declining on
    // the owner's phone must leave both the reaction and the spell pending.
    hero.state.attack_profile.weapons=[{id:'staff',name:'Stav',fv:12,damage:'1T4'}];
    const enemy=tables.combatants[2];
    tables.combat_instances[0].active_actor_id=enemy.id;
    tables.combat_actions=JSON.parse(before);
    tables.combat_actions.push({id:id(890),combat_id:f,round_number:3,combatant_id:enemy.id,target_combatant_id:a,
     action_type:'attack',player_visible:true,status:'resolved',source_data:{mode:'melee'},
     result:{attack_mode:'melee',success:true,awaiting_parry:true}});
    await sync();
    const pending=JSON.stringify(tables.combat_actions);
    const parry='.combat-defense-drawer button[onclick*="parry"]';
    await click(parry);await click('#appConfirm button:not(#appConfirmOk)');
    await p.waitForFunction(()=>!combatDefenseChoiceBusy,null,{timeout:3000});
    assert.equal(JSON.stringify(tables.combat_actions),pending);
    assert.ok(await p.locator(parry).first().isEnabled());
    assert.equal(await p.locator(lyra+' [data-casting-rune]').count(),1);
    console.log('PASS ICARUS');
   }catch(e){await gm.page().screenshot({path:out+'/error.png'});await p.page().screenshot({path:out+'/mobile.png'});throw e;}
   finally{await db.close();}
  }
 };
};
