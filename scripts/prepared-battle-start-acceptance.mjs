// Run against the local built LIVE entry. All non-local transport is fixture-owned.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {PGlite} from '@electric-sql/pglite';
import {initializePreparedBattle} from '../tests/fixtures/prepared-battle-db.mjs';
import {redactRaster} from '../supabase/functions/adventure-player-map/mask.js';

const origin=process.argv[2]||'http://127.0.0.1:4755';
const baseline=process.argv.includes('--baseline');
assert.equal(new URL(origin).hostname,'127.0.0.1');
const ids=Object.fromEntries(['campaign','overview','detail','session','hero','gm','monster','marker','player'].map(key=>[key,randomUUID()]));
const {campaign,overview,detail,session,hero,gm,monster,player}=ids;
const db=new PGlite();
const sql=(q,args=[])=>db.query(q,args).then(r=>r.rows);
const figures=[{id:randomUUID(),kind:'character',source_id:hero,q:3,r:4,player_visible:true},
  {id:randomUUID(),kind:'monster',source_id:monster,q:4,r:4,player_visible:false}];
const config={version:1,environment:'outdoor',darkness:0,pixelsPerMeter:10,geometry:[],lights:[]};
const audit={play:0,sessionWrites:0,playerActors:[]};
const scoped=async(who,rpc,params)=>db.transaction(async tx=>{
  await tx.exec("set local role authenticated");
  await tx.query("select set_config('fixture.actor',$1,true),set_config('fixture.gm',$2,true)",[who,who===gm?campaign:'']);
  return (await tx.query(rpc,params)).rows[0].value;
});
function raster(areas){
  const image=new PNG({width:320,height:320});
  for(let i=0;i<image.data.length;i+=4)image.data.set([55,165,96,255],i);
  return PNG.sync.write(redactRaster(image,areas));
}
const whole=[{status:'explored',shape_type:'rect',shape_data:{x:0,y:0,width:320,height:320}}];
async function data(path,query,body,who){
  const isGM=who===gm;
  switch(path){
    case 'rpc/battle_report':return null;
    case 'profiles':return [{id:who,display_name:isGM?'Test SL':'Testspelare',is_admin:false}];
    case 'campaigns':return [{id:campaign,name:'Disponibel kampanj'}];
    case 'campaign_members':return [{role:isGM?'gm':'player',user_id:who}];
    case 'game_sessions':return sql("select * from game_sessions where status in ('active','paused')");
    case 'campaign_maps':{
      const rows=await sql('select * from campaign_maps');
      return rows.filter(row=>!query.has('id')||query.get('id')==='eq.'+row.id).map(row=>{
        if(isGM)row.image_path=campaign+'/'+row.id+'/fixture.png';else delete row.image_path;
        return row;
      });
    }
    case 'campaign_map_settings':return sql('select active_map_id from campaign_map_settings');
    case 'campaign_map_academy':return [{configuration:config,revision:1}];
    case 'rpc/read_prepared_adventure_capability':return {version:1,campaign_id:campaign,prepared_raster:true};
    case 'rpc/read_campaign_map_academy_player':return config;
    case 'rpc/read_adventure_hex':return {round:0,epoch:1,prefs:{},budgets:{},gridPixelsPerMeter:10};
    case 'rpc/read_adventure_battle_preparation_for_map':
      return scoped(who,'select read_adventure_battle_preparation_for_map($1,$2,$3) as value',[body.p_campaign,body.p_session,body.p_map]);
    case 'rpc/share_prepared_battle_background':
      return scoped(who,'select share_prepared_battle_background($1,$2,$3) as value',[body.p_campaign,body.p_session,body.p_map]);
    case 'rpc/play_prepared_adventure_encounter':
      audit.play++;
      return scoped(who,'select play_prepared_adventure_encounter($1,$2,$3,$4,$5,$6,$7) as value',
        [body.p_campaign,body.p_session,body.p_map,body.p_revision,body.p_scene,JSON.stringify(body.p_actors),JSON.stringify(body.p_smi)]);
    case 'combat_instances':
    case 'adventure_player_encounters':return sql("select *, settings->>'position_scope' as position_scope,settings->'opening_initiative' as opening from combat_instances where status='active'");
    case 'combatants':{
      if(!isGM)assert.equal(query.get('visible_to_players'),'eq.true');
      const rows=await sql('select * from combatants where $1 or visible_to_players',[isGM]);
      if(!isGM)audit.playerActors.push(...rows.map(r=>r.source_instance_key));
      return rows;
    }
    case 'characters':return [{id:hero,campaign_id:campaign,name:'Testhjälte',owner_id:player,is_npc:false,data:{identity:{namn:'Testhjälte'}}}];
    case 'campaign_monsters':return isGM?[{id:monster,campaign_id:campaign,name:'Dold testfiende',active:true}]:[];
    default:return [];
  }
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--enable-unsafe-swiftshader','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
async function enter(who){
  const ctx=await browser.newContext({serviceWorkers:'block',viewport:{width:1366,height:900}});
  const page=await ctx.newPage();page.setDefaultTimeout(12000);
  const gate={hold:false,pending:[]};
  await ctx.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url()),headers={'Access-Control-Allow-Origin':'*'};
    const reply=json=>route.fulfill({json,headers});
    if(u.origin===origin)return route.continue();
    if(u.pathname.endsWith('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}',headers});
    if(u.pathname.startsWith('/auth/v1/token')){
      const token='local.'+Buffer.from(JSON.stringify({iss:u.origin+'/auth/v1',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.fixture';
      return reply({user:{id:who},access_token:token,refresh_token:'fixture'});
    }
    if(u.pathname.includes('/storage/v1/object/authenticated/campaign-maps/'))return route.fulfill({contentType:'image/png',body:raster(whole),headers});
    if(u.pathname.endsWith('/adventure-player-map')){
      const {map_id,encounter_id}=req.postDataJSON();
      const [row]=encounter_id?await sql('select prepared_adventure_raster_plan($1,$2) as plan',[map_id,encounter_id]):
        await sql('select adventure_raster_plan($1) as plan',[map_id]);
      assert.ok(row.plan);
      return route.fulfill({contentType:'image/png',body:raster(row.plan.areas),headers:{...headers,'Access-Control-Expose-Headers':'X-Alea-Projection-Scope','X-Alea-Projection-Scope':encounter_id?'prepared-battle':''}});
    }
    if(!u.pathname.startsWith('/rest/v1/'))return route.abort();
    const key=u.pathname.slice(9);
    if(key==='game_sessions'&&req.method()!=='GET')audit.sessionWrites++;
    if(gate.hold&&key==='game_sessions'){
      gate.pending.push(route);
      return;
    }
    try{return await reply(await data(key,u.searchParams,req.postData()?req.postDataJSON():{},who));}
    catch(error){return route.fulfill({status:400,json:{message:error.message},headers});}
  });
  await page.goto(origin);await page.locator('#loginEmail').fill('person@example.invalid');await page.locator('#loginPassword').fill('fixture');
  await page.locator('#loginForm [type=submit]').click();
  await page.waitForFunction(()=>centralReady&&typeof window.aleaAdventureFigures?.sync==='function');
  return {page,gate};
}
async function expectPixel(page,rgb){
  await page.waitForFunction(async expected=>{
    const image=document.getElementById('mapImage');
    if(!image.naturalWidth)return false;
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
    const c=canvas.getContext('2d');c.drawImage(image,0,0,1,1);
    return expected.every((v,i)=>c.getImageData(0,0,1,1).data[i]===v);
  },rgb);
  const canvas=page.locator('#mapViewport > canvas.kartakademin-canvas');
  await canvas.waitFor();
  const viewport=page.locator('#mapViewport');await viewport.scrollIntoViewIfNeeded();
  const point=await page.evaluate(()=>{
    const viewport=document.getElementById('mapViewport');
    return [Math.round(viewport.clientWidth/2+mapView.x+160*mapView.scale),
      Math.round(viewport.clientHeight/2+mapView.y+160*mapView.scale)];
  });
  let observed;
  for(let i=0;i<15;i++){
    const shot=PNG.sync.read(await viewport.screenshot());
    const offset=(point[1]*shot.width+point[0])*4;
    observed=[...shot.data.subarray(offset,offset+3)];
    if(observed.length===3&&rgb.every((v,i)=>Math.abs(v-observed[i])<8))return;
    await page.waitForTimeout(100);
  }
  assert.deepEqual(observed,rgb,'Projected color in the rendered WebGL canvas');
}
try{
  await initializePreparedBattle(db,ids);
  await sql('select save_adventure_battle_preparation_for_map($1,$2,$3,0,$4)',[campaign,session,detail,JSON.stringify(figures)]);
  await db.exec('reset role');await sql('update campaign_map_settings set active_map_id=$1',[detail]);
  const sl=await enter(gm),client=await enter(player);
  await client.page.locator('#mapNavBtn').click();await expectPixel(client.page,[0,0,0]);
  sl.gate.hold=true;
  await sl.page.locator('#mapNavBtn').click();await sl.page.locator('#adventureSlBoard .slcb-toggle').click();
  await sl.page.getByText('Läser spelmötet…',{exact:true}).waitFor();
  assert.ok(!await sl.page.locator('[data-action=start-encounter]').count());
  if(baseline){
    await sl.page.waitForTimeout(10500);
    await sl.page.getByText('Läser spelmötet…',{exact:true}).waitFor();
    assert.equal(await sl.page.getByRole('button',{name:'Läs spelmötet igen'}).count(),0);
    sl.gate.hold=false;
    for(const pending of sl.gate.pending)await pending.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[{id:session,campaign_id:campaign,status:'active'}]});
    const blocked=sl.page.locator('[data-action=start-encounter]');
    await blocked.waitFor();assert.equal(await blocked.isDisabled(),true);
    assert.equal(await sl.page.locator('[data-action=share-background]').count(),0);
    console.log('BASELINE: black background, meeting read waiting with no retry, Play disabled for the valid saved setup.');
  }else{
    const retry=sl.page.getByRole('button',{name:'Läs spelmötet igen'});
    await retry.waitFor();
    await sl.page.getByText('Spelmötet kunde inte läsas.',{exact:true}).waitFor({timeout:15000});
    assert.ok(sl.gate.pending.length);
    sl.gate.hold=false;await retry.click();
    const play=sl.page.locator('[data-action=start-encounter]');
    await play.waitFor();assert.equal(await play.isDisabled(),true);
    assert.equal(await play.locator('..').locator('h3').innerText(),'Figurer');
    // Deliver the superseded read after the newer result.
    for(const stale of sl.gate.pending)await stale.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[]}).catch(()=>{});
    sl.gate.pending=[];sl.gate.hold=true;
    await sl.page.locator('#mapPicker').selectOption(overview);
    await sl.page.getByText('Läser spelmötet…',{exact:true}).waitFor();
    sl.gate.hold=false;
    await sl.page.locator('#mapPicker').selectOption(detail);
    await play.waitFor();
    assert.ok(sl.gate.pending.length);
    for(const stale of sl.gate.pending)await stale.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:[]}).catch(()=>{});
    assert.equal(await sl.page.locator('#mapPicker').inputValue(),detail);
    await sl.page.getByRole('button',{name:'Dela stridsbakgrunden',exact:true}).click();
    await sl.page.locator('#appConfirmOk').click();
    await sl.page.waitForFunction(()=>document.querySelector('[data-action=start-encounter]')?.disabled===false);
    await client.page.locator('#mapNavBtn').click();await expectPixel(client.page,[55,165,96]);
    await play.click();
    await sl.page.waitForFunction(()=>!!document.querySelector('.adventure-encounter-frame'),null,{timeout:15000});
    await client.page.locator('#mapNavBtn').click();
    await client.page.waitForFunction(()=>!!document.querySelector('.adventure-encounter-frame'),null,{timeout:20000});
    const visible=await client.page.evaluate(()=>{
      const frame=document.querySelector('.adventure-encounter-frame');
      return window.aleaAdventureEncounterContext(frame.contentWindow).visibleFigures();
    });
    assert.deepEqual(visible,[figures[0].id]);
    assert.equal(audit.play,1);assert.equal(audit.sessionWrites,0);
    assert.equal((await sql('select count(*)::int n from game_sessions'))[0].n,1);
    assert.equal((await sql("select count(*)::int n from combat_instances where status='active' and round_number=1"))[0].n,1);
    assert.equal((await sql('select visible_to_players from combatants where source_id=$1',[monster]))[0].visible_to_players,false);
    assert.ok(audit.playerActors.includes(figures[0].id));assert.ok(!audit.playerActors.includes(figures[1].id));
    // Arrange the next meeting in this disposable database. Both users keep
    // their browser profiles and re-enter through the ordinary map navigation.
    const nextSession=randomUUID();
    await sql("update game_sessions set status='closed' where id=$1",[session]);
    await sql("update combat_instances set status='completed' where session_id=$1",[session]);
    await sql("insert into game_sessions values ($1,$2,'active')",[nextSession,campaign]);
    await scoped(gm,'select save_adventure_battle_preparation_for_map($1,$2,$3,0,$4) as value',
      [campaign,nextSession,detail,JSON.stringify(figures)]);
    const readCurrentMap=async map=>{
      await client.page.locator('#mapNavBtn').click();
      await client.page.waitForFunction(id=>activeCampaignMap?.id===id,map);
      await expectPixel(client.page,[0,0,0]);
    };
    await sql('update campaign_map_settings set active_map_id=$1',[overview]);
    await readCurrentMap(overview);
    await sql('update campaign_map_settings set active_map_id=$1',[detail]);
    await readCurrentMap(detail);
    await sl.page.reload();
    await sl.page.waitForFunction(()=>centralReady&&typeof window.aleaAdventureFigures?.sync==='function');
    await sl.page.locator('#mapNavBtn').click();
    await sl.page.waitForFunction(id=>window.aleaCurrentGameSessionId===id,nextSession);
    const board=sl.page.locator('#adventureSlBoard .slcb-toggle');
    if(await board.getAttribute('aria-expanded')!=='true')await board.click();
    await sl.page.getByRole('button',{name:'Dela stridsbakgrunden',exact:true}).waitFor();
    await play.waitFor();
    assert.equal(await play.isDisabled(),true);
    assert.equal(audit.play,1);
    assert.equal((await sql('select count(*)::int n from combat_instances where session_id=$1',[nextSession]))[0].n,0);
    console.log('PASS: separate GM/player browsers, retry, scoped art, one fight, hidden enemy. After closing A and changing maps, B has black player art and disabled Play.');
  }
}finally{await browser.close();await db.close();}
