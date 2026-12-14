import {it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createAdminScope} from '../features/campaign-suite/admin-scope.js';

const source=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const section=(file,from,to)=>{
  const src=source(file),i=src.indexOf(from),end=src.indexOf(to,i);
  if(i<0||end<i)throw Error(from);
  return src.slice(i,end);
};
const host=section('features/map/adventure-encounter.js','let mounted;','const work=document.querySelector');
function playing(){
  const entry={id:'fight',session:'session',backgroundOwner:'user',
    frame:{isConnected:true,hidden:false,inert:false},
    view:{campaign:'camp',session:'session',encounter:'fight',ready:true}};
  const page={hidden:false,classList:{contains:()=>page.hidden}};
  const window={ALEA_SUPABASE_CONFIG:{name:'production'}};
  window.parent=window;
  const env={window,entry,centralCampaignId:'camp',supabaseSession:{user:{id:'user'}},document:{getElementById:()=>page}};
  runInNewContext(host+'\nmounted=entry;',env);
  return {env,page,entry,foreground:window.aleaCombatForeground};
}

it.each(['paused','report','finishing','removed','account','campaign','session','different','map','inert','owner','loading'])(
  'restores normal polling on %s',reason=>{
    const {entry,page,env,foreground}=playing();
    expect(foreground()).toBe(true);
    if(reason==='account')env.supabaseSession.user.id='other';
    else if(reason==='campaign')env.centralCampaignId='another';
    else if(reason==='session')entry.view.session='other';
    else if(reason==='different')entry.view.encounter='later';
    else if(reason==='map')page.hidden=true;
    else if(reason==='removed')entry.frame.isConnected=false;
    else if(reason==='inert')entry.frame.inert=true;
    else if(reason==='owner')entry.backgroundOwner=null;
    else if(reason==='loading')entry.view.ready=false;
    else entry[reason]=true;
    expect(foreground()).toBe(false);
  });
it('delegates campaign reads only after the parent verifies the account',async()=>{
 const code=section('legacy/app.js','async function enterPreparedAdventureFrame','async function enterApp');
 const env={window:{},canAttachAdventureFrame:()=>true,activeUser:()=>({id:'owner'}),
   useAdventureEncounterBootstrap:vi.fn(),setupAdventureRuntime:async()=>null};
 const enter=runInNewContext(code+'\nenterPreparedAdventureFrame',env);
 const context={map:{},bootstrap:vi.fn(()=>null),fail:vi.fn()};
 await enter(context);
 expect(env.window.aleaHostedCombatFrame).toBeFalsy();
 expect(context.bootstrap).toHaveBeenCalledWith('owner');
 context.bootstrap.mockReturnValue({campaign:'camp'});
 await enter(context);
 expect(env.window.aleaHostedCombatFrame).toBe(true);
});
it('keeps the host gather identity and never opens a duplicate in the verified frame',()=>{
 const code=section('features/session/gather-ui.js','function identity()', 'function connect(');
 const window={};
 const identity=runInNewContext(code+'\nidentity',{window,centralCampaignId:'campaign',
   supabaseSession:{user:{id:'owner'},access_token:'local'},activeUser:()=>({admin:true})});
 expect(identity()).toEqual({campaign:'campaign',user:'owner',gm:true});
 window.aleaHostedCombatFrame=true;
 expect(identity()).toBeNull();
 window.aleaHostedCombatFrame=false;
 expect(identity().gm).toBe(true);
});

it('stops idle admin requests, expires hidden choices, rechecks explicit edits and reloads on return',async()=>{
 const id=i=>'00000000-0000-0000-0000-00000000000'+i;
 const read=vi.fn(async()=>[{id:id(2),name:'A'}]),readArchive=vi.fn(async()=>[]);
 let now=0,user=id(1);
 const ctl=createAdminScope({read,readArchive,now:()=>now,getIdentity:()=>({user,admin:true})});
 ctl.sync(id(2));await ctl.refresh();
 const old=ctl.state.scope;
 expect(await ctl.verify(old)).toBe(true);
 for(now=1000;now<120000;now+=1000)ctl.sync(id(2),true);
 expect(read).toHaveBeenCalledTimes(2);
 expect(readArchive).toHaveBeenCalledTimes(2);
 expect(ctl.valid(old)).toBe(false);
 expect(ctl.state.rows).toEqual([]);
 ctl.sync(id(2));await ctl.refresh();
 expect(read).toHaveBeenCalledTimes(3);
 expect(ctl.state.scope).toEqual(old);
 user=id(3);ctl.sync(id(2),true);
 expect(ctl.state.scope).toBeNull();
 expect(ctl.state.rows).toEqual([]);
});

const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function endings(){
 const {env,entry}=playing();
 const events={},calls=[],replies=[];
 const dialog={classList:{remove(){}},addEventListener(){},setAttribute(){},replaceChildren(){},
   showModal(){this.open=true;},close(){this.open=false;},focus(){}};
 let now=0,tick;
 Object.assign(env.window,{addEventListener:(k,fn)=>events[k]=fn,setInterval:(fn,ms)=>{expect(ms).toBe(12000);tick=fn;}});
 Object.assign(env.document,{addEventListener:(k,fn)=>events[k]=fn,createElement:()=>dialog,body:{append(){}}});
 Object.assign(env,{AbortSignal,centralReady:true,activeUser:()=>({id:'user',admin:true}),performance:{now:()=>now},
   renderBattle:()=>{},dbJson:async(_,opts)=>{
    calls.push(JSON.parse(opts.body).p_action);
    const answer=replies.shift();
    if(answer instanceof Error)throw answer;
    return answer;
   }});
 runInNewContext(source('features/chronicle/group-endings.js').split('function installGroupEndings() {').at(-1)
   .replace(/}\s*$/,'')+'\n',env);
 await settle();
 return {entry,calls,replies,events,dialog,refresh:env.window.aleaGroupEndings.refresh,
   tick:async()=>{now+=12000;await tick();await settle();}};
}
it('retains a bounded backup, bypasses the limit for completion, focus and reconnect',async()=>{
 const {tick,calls,refresh,entry,events}=await endings();
 for(let i=0;i<9;i++)await tick();
 expect(calls).toEqual(Array(4).fill('next'));
 await refresh();await events.focus({});await events.online({});
 expect(calls).toHaveLength(7);
 entry.paused=true;await tick();await tick();
 expect(calls).toHaveLength(9);
});
it('keeps checking access while the report is open and retries failed requests at the next tick',async()=>{
 const {tick,calls,refresh,replies,dialog}=await endings();
 replies.push(Error('offline'),{kind:'battle',id:'1'},true,false);
 await refresh();await tick();
 expect(dialog.open).toBe(true);
 await tick();await tick();
 expect(calls).toEqual(['next','next','next','access','access']);
 expect(dialog.open).toBe(false);
});
it('does not delay a requested completion while a safety read is in flight',async()=>{
 const {tick,calls,refresh,replies}=await endings();
 let resolve;
 replies.push(new Promise(r=>resolve=r));
 const pending=refresh();
 await refresh();resolve();await pending;await settle();
 expect(calls).toHaveLength(3);
 await tick();
 expect(calls).toHaveLength(3);
});
it('reads the journal on opening either surface and resumes ordinary refresh on pause',async()=>{
 const {env,entry}=playing();
 const state={scope:'same',visible:false},dbJson=vi.fn(async()=>[]);
 let book=false;
 Object.assign(env,{jState:state,jAuth:()=>true,jCampaign:()=>1,jScope:()=>state.scope,
   jRender(){},jGet:()=>({closest:()=>book}),dbJson});
 const code=section('features/journal/journal.js','function journalOnScreen()', 'async function jRecord');
 const run=runInNewContext(code+'\njRefresh',env);
 await run();expect(dbJson).not.toHaveBeenCalled();
 book=true;await run();book=false;
 state.visible=true;await run();state.visible=false;
 entry.paused=true;await run();
 expect(dbJson).toHaveBeenCalledTimes(3);
 env.window.aleaHostedCombatFrame=true;
 await run();expect(dbJson).toHaveBeenCalledTimes(3);
});
