// Run via run.py against a temporary local PostgreSQL container and built DEV client.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {concurrentClose} from './devastating-blow.mjs';
import {chromium,devices} from 'playwright';

const [origin,container,database]=process.argv.slice(2);
const automatic=process.argv.includes('--devastating-blow');
assert.equal(new URL(origin).hostname,'127.0.0.1');
assert.match(container,/^alea-shared-endings-[a-z0-9]+$/);
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [gm,player,absent,other,campaign,session,fight]=[1,2,3,4,10,20,40].map(id);
const quote=x=>"'"+String(x).replaceAll("'","''")+"'";
function sql(statement,who){
  const actor=who?'set role authenticated; set request.jwt.claim.sub='+quote(who)+';':'';
  return execFileSync('docker',['--host=unix:///var/run/docker.sock','exec','-i',container,'psql','-U','postgres','-XqAt','-v','ON_ERROR_STOP=1','-d',database],{input:actor+statement,encoding:'utf8'}).trim();
}
function endings(who,c=campaign,before=null,limit=20,meetings=null){
  return JSON.parse(sql('select coalesce(json_agg(x),\'[]\') from public.read_group_endings('+quote(c)+','+(before===null?'null':Number(before))+','+Number(limit)+','+(meetings?'ARRAY['+meetings.map(quote).join(',')+']::uuid[]':'null')+') x;',who));
}
function report(who,action,r=null,offset=0,c=campaign){
  return JSON.parse(sql('select coalesce(public.battle_report('+quote(c)+','+quote(action)+','+
    (r===null?'null':Number(r))+','+Number(offset)+"),'null'::jsonb);",who));
}
function closeFight(f,reason,who=gm){
  return sql('select public.combat_finish_and_recover_with_reason('+quote(f)+',false,85,'+quote(reason)+');',who);
}
function table(query){ return JSON.parse(sql("select coalesce(json_agg(v),'[]') from ("+query+") v;")); }
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
const errors=[];
let dropNext=false,dropped=0,finishRequests=0;
async function enter(who,{mobile=false,combat=false}={}){
  const ctx=await browser.newContext({...mobile?devices['Pixel 7']:{viewport:{width:1366,height:900}},serviceWorkers:'block'});
  const page=await ctx.newPage();
  page.on('pageerror', e=>console.error('Browser error:',e.message));
  page.setDefaultTimeout(22000);
  await ctx.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    const reply=json=>route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*'}});
    if(url.origin===origin)return route.continue();
    if(url.pathname.endsWith('dice-box.es.min.js'))return route.fulfill({contentType:'text/javascript',body:'export default class DiceBox {}'});
    if(url.pathname==='/auth/v1/token')return reply({user:{id:who},access_token:'local.'+Buffer.from(JSON.stringify({iss:url.origin+'/auth/v1',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.fixture',refresh_token:'fixture'});
    if(url.pathname.includes('/storage/v1/object/public/alea-hermes-public/'))return route.fulfill({
      contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'},
      body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')});
    if(!url.pathname.startsWith('/rest/v1/'))return route.abort();
    const key=url.pathname.slice(9),args=req.postData()?req.postDataJSON():{},q=url.searchParams;
    try{
      switch(key){
      case 'profiles':return reply([{id:who,display_name:'Fixture '+who.slice(-1),is_admin:false}]);
      case 'campaigns':return reply([{id:who===other?id(11):campaign,name:'Provkampanj'}]);
      case 'campaign_members':return reply([{user_id:who,role:who===gm||who===other?'gm':'player'}]);
      case 'rpc/battle_report':return reply(report(who,args.p_action,args.p_id,args.p_offset,args.p_campaign));
      case 'arcane_trophy_public_definitions':return reply(table("select id,category,name,case when category='badge' then 'arcane-test-relief' else 'arcane-test-award' end image_asset_id from honor_definitions where id="+quote(q.get('id').slice(3))));
      case 'arcane_system_assets':return reply(q.get('asset_key').slice(4,-1).split(',').map(asset_key=>({asset_key,asset_path:'hermes/system-asset/'+asset_key+'/'+'a'.repeat(64)+'.webp'})));
      case 'rpc/read_group_endings':
        if(req.method()==='GET')return reply(endings(who,q.get('p_campaign'),null,1,[q.get('p_meetings').slice(1,-1)]));
        return reply(endings(who,args.p_campaign,args.p_before,args.p_limit,args.p_meetings));
      case 'rpc/combat_finish_and_recover_with_reason':{
        finishRequests++;
        if(automatic&&dropNext)await concurrentClose(container,database,sql,who,args.p_combat_id,args.p_reason);
        const result=automatic&&dropNext?null:JSON.parse(closeFight(args.p_combat_id,args.p_reason,who));
        if(dropNext){dropNext=false;dropped++;return route.abort('timedout');}
        return reply(result);
      }
      case 'rpc/close_group_meeting':
        assert.equal(args.p_session,session);assert.equal(args.p_campaign,campaign);
        sql('select public.close_group_meeting('+[campaign,session,args.p_message].map(quote).join(',')+');',who);
        return reply(null);
      case 'game_sessions':
        return reply(table("select * from game_sessions where campaign_id="+quote(campaign)+(q.get('status')==='eq.closed'?" and status='closed'":q.has('status')?" and status in ('active','paused')":'')));
      case 'game_session_participants':return reply(table('select * from game_session_participants where left_at is null'));
      case 'combat_instances':
        if(who!==gm)return reply([]);
        if(req.method()==='PATCH')return reply([]);
        return reply(table('select * from combat_instances where campaign_id='+quote(campaign)+(q.has('id')?' and id='+quote(q.get('id').slice(3)):q.get('status')==='eq.completed'?" and status='completed'":" and status in ('active','paused')")+' order by updated_at desc limit 1'));
      case 'combatants':return reply(who===gm?table('select * from combatants where combat_id='+quote(q.get('combat_id')?.slice(3)||fight)):[]);
      case 'characters':return reply([{id:id(30),campaign_id:campaign,name:'Astrid',owner_id:player,is_npc:false,data:{identity:{namn:'Astrid'}}}]);
      default:return reply([]);
      }
    }catch(error){errors.push([key,error.message]);return route.fulfill({status:400,json:{message:error.message}});}
  });
  await page.goto(origin+(combat?'/?view=combat':''));
  await page.locator('#loginEmail').fill('synthetic@example.invalid');await page.locator('#loginPassword').fill('fixture');
  await page.locator('#loginForm [type=submit]').click();
  await page.waitForFunction(()=>centralReady&&!!window.aleaGroupEndings);
  return {ctx,page};
}
const dialog=p=>p.locator('dialog.group-ending[open]');
async function readView(p,title){
  await dialog(p).getByRole('heading',{name:title,exact:true}).waitFor();
  return dialog(p).innerText();
}
async function acknowledge(p){await dialog(p).getByRole('button',{name:'Stäng',exact:true}).click();}
async function fightButton(p){
  const board=p.locator('#combatPage .slcb-toggle');
  await board.waitFor();
  if(await board.getAttribute('aria-expanded')!=='true')await board.click();
  await p.locator('#combatStopBtn').click();
  await p.locator('#appConfirmOk').dblclick();
}
try{
  const sl=await enter(gm,{combat:true}), reader=await enter(player,{mobile:true});
  const manualSql="select row_to_json(g)::text from honor_grants g where reason='Astrids äldre manuella silver';";
  const previousSilver=automatic?sql(manualSql):null;
  dropNext=true;
  await fightButton(sl.page);
  await readView(sl.page,'Stridsrapport');
  const text=await readView(reader.page,'Stridsrapport');
  const mobile=dialog(reader.page);
  await mobile.locator('.trophy-room-badge-relief').waitFor();
  await mobile.locator('.trophy-room-badge-stars img').waitFor();
  assert.match(text,/Skelettbane/);
  assert.match(text,/Rond 1 · Astrid anföll Visible skeleton/);
  assert.equal(await mobile.locator('.br-stats dd').nth(3).innerText(),String(automatic?2:1));
  assert.equal(await mobile.locator('.br-scroll').evaluate(n=>n.scrollWidth<=n.clientWidth+1),true);
  await mobile.getByRole('button',{name:'Nästa utmärkelse'}).click();
  await mobile.locator('.arcane-award-motif').waitFor();
  assert.match(await mobile.innerText(),/Förödande slag/);
  assert.match(await mobile.innerText(),/Guld/);
  if(automatic)assert.match(await mobile.innerText(),/20 skada före rustning/);
  assert.match(await dialog(sl.page).innerText(),/Skelettbane/);
  await reader.page.keyboard.press('ArrowLeft');
  await mobile.locator('.trophy-room-badge-relief').waitFor();
  await mobile.locator('.br-honours').evaluate(box=>{
    for(const [type,clientX] of [['touchstart',210],['touchend',50]]){
      const touch=new Touch({identifier:1,target:box,clientX,clientY:100});
      box.dispatchEvent(new TouchEvent(type,{touches:type==='touchstart'?[touch]:[],changedTouches:[touch]}));
    }
  });
  await mobile.locator('.arcane-award-motif').waitFor();
  await mobile.getByRole('button',{name:'Föregående utmärkelse'}).click();
  await mobile.getByText('Visa stridsloggen').click();
  await mobile.locator('.br-log li').first().waitFor();
  assert.doesNotMatch(await mobile.innerText(),/SECRET|Private GM|989/);
  await dialog(sl.page).getByText('Spelledarens detaljer och fullständiga logg').click();
  await dialog(sl.page).getByText('Private GM name').waitFor();
  assert.doesNotMatch(text,/SECRET|Private GM|989|Äldre manuell|Ångrad träff/);
  assert.equal(dropped,1);assert.equal(finishRequests,2);
  assert.equal(await reader.page.evaluate(()=>document.documentElement.clientWidth>=document.querySelector('.group-ending').getBoundingClientRect().right),true);
  const first=endings(player)[0];
  closeFight(fight,first.reason);assert.equal(endings(player).length,1);
  assert.equal(first.report.participants,2);assert.equal(first.report.defeated,1);
  assert.equal(first.events.spells,1);assert.equal(first.events.damage,10);
  assert.equal(first.awards[0].stars,1);
  assert.equal(report(player,'details',first.id),null);
  assert.equal(sql('select count(*) from combat_instances where id='+quote(fight)+';',player),'0');
  for(const who of [absent,other])for(const action of ['read','dismiss','log','details','access'])
    assert.equal(report(who,action,first.id),null);
  await acknowledge(sl.page);
  assert.equal(await mobile.isVisible(),true);
  assert.equal(report(player,'next').id,first.id);
  const reconnect=await enter(player);
  await readView(reconnect.page,'Stridsrapport');
  await reconnect.ctx.close();
  // Losing connectivity while closing must not bring the report back.
  let offline=true;
  await reader.page.route('**/rpc/battle_report',route=>offline?route.abort('internetdisconnected'):route.fallback());
  const failed=reader.page.waitForEvent('requestfailed',r=>r.url().endsWith('/rpc/battle_report') && r.postDataJSON()?.p_action==='dismiss');
  await acknowledge(reader.page);
  await failed;
  assert.equal(report(player,'next').id,first.id);
  offline=false;
  await reader.page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await reader.page.waitForFunction(()=>localStorage.getItem('alea.pendingClosures/'+centralCampaignId+'/'+activeUser().id)==='[]');
  assert.equal(report(player,'next'),null);
  const archive=await enter(player);
  await archive.page.evaluate(()=>window.aleaGroupEndings.openHistory());
  await dialog(archive.page).getByRole('button',{name:/Stridsrapport/}).click();
  await readView(archive.page,'Stridsrapport');
  await archive.ctx.close();
  sql("insert into combat_instances(id,campaign_id,session_id,name,status,settings) values("+[id(41),campaign,session,'Second','active','{}'].map(quote).join(',')+");");
  closeFight(id(41),'party_fled');
  assert.deepEqual(endings(player)[0].awards,[]);
  assert.match(await readView(sl.page,'Stridsrapport'),/Inga utdelningar/);await acknowledge(sl.page);
  const heldBattle=await readView(reader.page,'Stridsrapport');
  assert.match(heldBattle,/Inga utdelningar/);
  assert.equal(await mobile.locator('.br-next,.br-prev').count(),0);
  await sl.page.locator('#gameSessionBtn').click();
  await sl.page.locator('#gameSessionSummary').fill('Vi återvänder till byn.');
  await sl.page.locator('#gameSessionEndBtn').click();
  await sl.page.locator('#appConfirmOk').click();
  const summary=await readView(sl.page,'Spelmötet är avslutat');
  // Closing the meeting must leave the player's open battle in their hands.
  assert.equal(await dialog(reader.page).innerText(),heldBattle);
  await acknowledge(reader.page);
  assert.equal(await readView(reader.page,'Spelmötet är avslutat'),summary);
  assert.match(summary,/Vi återvänder till byn/);assert.match(summary,/Astrid · Kvällens insats · Silver/);
  assert.equal(summary.split('Förödande slag').length,2);
  await reader.page.waitForTimeout(5200);
  assert.equal(await dialog(reader.page).isVisible(),true);
  await acknowledge(reader.page);
  await reader.page.locator('#gameSessionBtn').click();await reader.page.locator('#groupEndingHistory').click();
  await dialog(reader.page).getByRole('button',{name:/Spelmötet är avslutat/}).click();
  assert.equal(await readView(reader.page,'Spelmötet är avslutat'),summary);
  sql("select public.close_group_meeting("+[campaign,session,'SHOULD NOT REPLACE'].map(quote).join(',')+");",gm);
  assert.equal(endings(player)[0].message,'Vi återvänder till byn.');
  assert.equal(sql('select summary from game_sessions where id='+quote(session)+';',absent),'');
  assert.equal(endings(player).length,3);assert.deepEqual(endings(gm),endings(player));
  for(const who of [absent,other]){
    assert.deepEqual(endings(who),[]);
    const denied=await enter(who);
    await denied.page.locator('#gameSessionBtn').click();await denied.page.locator('#groupEndingHistory').click();
    await dialog(denied.page).getByText('Inga avslut att visa.').waitFor();
  }
  for(const who of [player,absent]){
    const book=await enter(who);
    await book.page.goto(origin+'/?kampanjbok=1');
    const mod=book.page.locator('dialog.campaign-book-preview[open]');
    await mod.getByRole('button',{name:'Läs spelmötet'}).click();
    await mod.getByRole('heading',{name:'Sammanfattning',exact:true}).waitFor();
    await mod.getByText(who===player?'Vi återvänder till byn.':'Ingen sammanfattning är sparad.',{exact:true}).waitFor();
    await book.ctx.close();
  }
  assert.equal(sql('select count(*) from honor_grants;'),automatic?'7':'6');
  if(automatic){
    const grant=sql("select id from honor_grants where devastating_blow_combat_id="+quote(fight)+";");
    assert.match(grant,/^[a-f0-9-]{36}$/);
    const notice="select count(*) from messenger_messages m join messenger_receipts r on r.msg=m.seq where m.event_type='honor-granted' and m.event_ref="+quote(grant)+" and r.recipient="+quote(player)+";";
    assert.equal(sql(notice),'1');
    assert.equal(sql("select count(*) from messenger_messages where event_ref="+quote(grant)+";"),'1');
    sql("update combat_actions set status='cancelled' where id="+quote(id(80))+";",gm);
    for(const row of endings(player).filter(r=>r.kind==='meeting'||r.id===first.id)){
      assert.deepEqual(row.awards.filter(a=>a.title==='Förödande slag').map(a=>a.tier),['silver']);
    }
    sql("update combat_actions set status='cancelled' where id="+quote(id(84))+";",gm);
    assert.ok(endings(player).every(r=>r.awards.every(a=>a.title!=='Förödande slag')));
    assert.equal(sql("select revoked_at is not null from honor_grants where id="+quote(grant)+";"),'t');
    assert.equal(sql("select count(*) from honor_grants where devastating_blow_combat_id="+quote(fight)+";"),'1');
    assert.equal(sql(manualSql),previousSilver);
    assert.equal(sql(notice),'1');
    console.log('PASS: concurrent close waited on the row lock, one grant + recipient notification, late gold → silver → revoked; manual Astrid silver unchanged.');
  }
  if(!automatic)sql("update honor_grants set revoked_at=now(),revoked_by='10000000-0000-4000-8000-000000000001',revocation_reason='fixture' where honor_id="+quote(id(70))+';');
  assert.ok(endings(player).every(row=>row.awards.every(a=>a.title!=='Förödande slag')));
  sql("update combat_actions set status='cancelled' where id="+quote(id(90))+";",gm);
  assert.ok(endings(player).every(row=>row.awards.every(a=>a.title!=='Skelettbane')));
  assert.deepEqual(errors,[]);
  console.log('PASS: built DEV, GM + mobile player, timeout and repeated close, visible/undone/hidden attacks, two battles, empty awards, reconnect, session, denied and other campaign, revocation, no extra grants. Finish requests:',finishRequests);
}finally{await browser.close();}
