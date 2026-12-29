"""Offline GM and three viewer frames. Run with CHROMIUM set to a local binary."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


def source(path, start='', end=None):
    text = Path('features/' + path + '.js').read_text()
    i = text.index(start)
    return text[i:text.index(end, i) if end else None].replace('export ', '')


client = '\n'.join([
    source('map/adventure-direct', 'export function cueGate', 'export function frameTrace'),
    source('map/adventure-live', 'function mergeHint', 'export function encounterStream'),
    source('map/turn-dice'),
    source('map/adventure-live', 'export function liveDice'),
    source('map/combat-roll-publisher'),
    source('map/combat-replay'),
    source('audio/combat-cues'),
    source('audio/board', 'const writeCues=', 'async function sendCue'),
])
fixture = r"""
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const $=id=>document.getElementById(id),activeUser=()=>({admin:true}),escAttr=String;
const actor={id:'a',name_snapshot:'A'},target={id:'b',name_snapshot:'B'};
const activeCombat={id:'fight',active:true,status:'active',campaign_id:'local',round_number:2};
const centralCampaignId='local',action={id:'move',status:'planned'},combatSelectedTargetId='b';
const store={campaign:'local'},authenticated=()=>true,user=()=>'owner',campaign=()=>store.campaign,
  isGM=()=>true,markSeen=()=>{},audio=()=>({cues:()=>['dice.land','melee.miss','melee.swing','dice.roll'].map(cue_key=>({cue_key}))});

window.compare=async ({combine,latency})=>{
 const writes=[],sounds=[],local=[],events=[],stages=[],times=[],views=[],start=performance.now();
 let settled,dispatched,draws=0;
 const marks=[[],[],[],[]];
 function record(i,e){
   if(!e||!combine)return;
   marks[i].push([e.data.stage,Math.round(performance.now()-dispatched),e.data.faces]);
 }
 Object.assign(window,{
   combatChosenAction:()=>action,combatIsActiveTurn:()=>true,combatAttackFv:()=>12,combatStartMeleeFx:()=>null,
   combatWeaponKey:()=>'',combatWeaponCategory:()=>'',combatCanManage:()=>true,combatDevelopmentWeaponSwing:()=>false,
   combatAwardAttackErf:()=>null,combatHideMagicResultPopup:()=>{},
   aleaBatchCombatAudio:combine?()=>true:null,aleaSoundboard:{broadcastCue},
   alea3dCombatRoll:async()=>{draws++;await wait(65);settled=performance.now();return [{sides:20,value:15}];},
   dbJson:async(path,options)=>{
     const data=JSON.parse(options.body);
     if(path==='campaign_audio_events'){sounds.push([data].flat());return;}
     writes.push(path.split('?')[0]);
     if(path.startsWith('combat_actions?')){await wait(180);return [{id:'move',...data}];}
     if(path!=='combat_log'||data.details.outcome!=='fail')throw Error('wrong action');
     await wait(50);
   }
 });
 for(let i=0;i<3;i++){
   const frame=document.body.appendChild(document.createElement('iframe'));
   const layer=frame.contentDocument.body,roster=new Map([['a',actor],['b',target]]);
   local[i]=[];
   const replay=(...args)=>{
     window.aleaAudio={play:key=>local[i].push(key)};
     try{return paintReplay(...args);}finally{delete window.aleaAudio;}
   };
   const display=liveDice(layer,()=>true,e=>{
     record(i,e);
     if(combine&&e?.data.stage==='result'){
       if(!layer.innerText.includes('Misslyckat')||!layer.innerText.includes('15')||times[i]!=null)throw Error('wrong landing');
       times[i]=performance.now()-settled;
     }
   },combine?replay:null);
   const dice=combine?rollSequence(display,()=>roster,()=>true,()=>performance.now(),()=>640):display;
   const viewer=liveReader({available:()=>true,responsive:combine,reload:()=>{throw Error('unexpected board');},
     read:async after=>({revision:events.length,state:0,events:events.slice(after??events.length)}),
     deliver(event){
       const shown=dice.show(event,roster,combatDicePresentation);
       if(!combine&&layer.innerText.includes('Misslyckat')){
         if(!layer.innerText.includes('15')||times[i]!=null)throw Error('wrong die or duplicate');
         times[i]=performance.now()-settled;
       }
       return shown;
     }});
   await viewer.start();
   views.push(viewer);
 }
 window.aleaShareCombatRoll=combatRollPublisher(activeCombat,async b=>{
   stages.push(b.p_stage);
   if(b.p_stage==='result')dispatched=performance.now();
   const sentAt=Date.now();
   await wait(b.p_stage==='rolling'?10:latency);
   const e={kind:'dice',sentAt,revision:events.length+1,previous:events.length,actor:b.p_actor,target:b.p_target,
      data:{kind:'attack',stage:b.p_stage,faces:b.p_faces,outcome:b.p_outcome}};
   events.push(e);
   // Direct delivery, duplicate delivery, then a missed push recovered by ordered read.
   views[0].push(e);views[1].push(e);views[1].push(e);
   await wait(10);
   await Promise.all(views.map(v=>v.refresh()));
 },combine,null,combine?()=>{throw Error("unexpected batch")}:null);
 if(combine){
   window.combatSecureDie=()=>{settled=performance.now();draws++;return 15;};
   const send=window.aleaShareCombatRoll;
   window.aleaAheadRoll=castAhead(send,{show:e=>{record(3,e);return true;}},()=>true,()=>false);
   window.aleaShareCombatRoll=(d,stage,...args)=>{
     send(d,stage,...args);
     if(stage==='outcome')window.aleaAheadRoll.outcome(args[2],args[1]);
   };
 }
 const result=await combatResolveAttackAction(actor,target,action,{name:'test'});
 while((times.filter(Number.isFinite).length!==3||combine&&marks[3].at(-1)?.[0]!=='result')&&performance.now()-start<5500)await wait(10);
 await wait(20);
 views.forEach(v=>v.stop());
 return {combine,latency,draws,marks,local,stages,writes,result:result.outcome,audio:sounds.length,
   cues:sounds.flat().map(s=>s.cue_key),times:times.map(Math.round)};
};
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    for latency in [90, 670]:
        for combine in [False, True]:
            context = browser.new_context(offline=True, service_workers='block')
            context.route('**/*', lambda route: route.abort())
            page = context.new_page()
            page.route('https://offline.invalid/', lambda route: route.fulfill(content_type='text/html', body='<body></body>'))
            page.goto('https://offline.invalid/')
            page.add_script_tag(content=source('combat/runtime'))
            page.add_script_tag(content=client + '\n' + fixture)
            result = page.evaluate('args=>compare(args)', {'latency': latency, 'combine': combine})
            print(result, flush=True)
            assert result['result'] == 'fail' and result['writes'] == ['combat_actions', 'combat_log']
            assert result['stages'] == (['result'] if combine else ['rolling', 'result', 'outcome'])
            assert result['audio'] == (1 if combine else 4)
            if combine:
                assert result['cues'] == ['melee.swing', 'melee.miss']
                assert result['draws'] == 1
                for mark in result['marks']:
                    assert mark[-1][0] == 'result' and mark[-1][2] == [[20, 15]]
                    assert mark[0][1] >= 0
                assert result['local'] == [['dice.roll', 'dice.land']] * 3
                assert all(m[0][0] == 'rolling' and m[0][2] == [] for m in result['marks'])
            else:
                assert result['cues'] == ['melee.swing', 'dice.roll', 'dice.land', 'melee.miss']
            assert len(result['times']) == 3 and all(result['times'])
            context.close()
    # Hold the first RPC open until the complete unopposed chain is
    # calculated. No wall-clock threshold is needed to detect a regression.
    page = browser.new_page(offline=True, service_workers='block')
    page.add_script_tag(content=source('combat/runtime'))
    page.add_script_tag(content=client + '\n' + fixture)
    chain = page.evaluate("""async () => {
      const start=performance.now(),sent=[],shown=[];
      const gate=Promise.withResolvers();
      const send=combatRollPublisher(activeCombat,()=>{throw Error("unexpected single")},true,null,async bodies=>{
        for(const body of bodies)sent.push([body.p_kind,body.p_outcome,Math.round(performance.now()-start)]);
        await gate.promise;
        await wait(90);
      });
      window.aleaAheadRoll=castAhead(send,{show:e=>{
        shown.push([e.data.kind,e.data.stage,e.data.outcome]);
        return true;
      }},()=>true,()=>false);
      window.aleaShareCombatRoll=(d,stage,...args)=>{
        send(d,stage,...args);
        if(stage==='outcome')window.aleaAheadRoll.outcome(args[2],args[1]);
      };
      window.combatSecureDie=s=>Math.min(7,s);
      window.combatCanManage=()=>true;
      window.combatDamageBonusSpec=()=>({qty:0,sides:0,modifier:0});
      await combatExpertRoll('Attack',13,{kind:'attack',roller:actor,target,attackMode:'melee'});
      await combatResolveHitLocation(actor,target,'melee','undefended');
      await combatRollGrossDamage(actor,target,{damage:'1T8'});
      const rules=performance.now()-start;
      await wait(10);
      if(shown.length||sent.length!==3)throw Error('presentation blocked rules or concurrent writes');
      gate.resolve();
      while(shown.length<6&&performance.now()-start<5000)await wait(20);
      return {rules,sent,shown};
    }""")
    print(chain, flush=True)
    assert [row[0] for row in chain['sent']] == ['melee', 'body', 'damage']
    assert [row[:2] for row in chain['shown']] == [
        [kind, stage] for kind in ['attack', 'body', 'damage'] for stage in ['rolling', 'result']]
    assert chain['sent'][0][1] == 'success' and chain['sent'][1][1]
    assert [row[2] for row in chain['shown'][1::2]] == [row[1] for row in chain['sent']]
    browser.close()
