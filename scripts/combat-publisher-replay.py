"""Offline GM and three viewer frames. Run with CHROMIUM set to a local binary."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


def source(path, start='', end=None):
    text = Path('features/' + path + '.js').read_text()
    i = text.index(start)
    return text[i:text.index(end, i) if end else None].replace('export function ', 'function ')


client = '\n'.join([
    source('map/adventure-direct', 'export function cueGate', 'export function frameTrace'),
    source('map/adventure-live', 'function mergeHint', 'export function encounterStream'),
    source('map/adventure-live', 'export function liveDice'),
    source('map/combat-roll-publisher'),
    source('map/combat-replay'),
    source('audio/combat-cues'),
    source('audio/board', 'const writeCues=', 'async function sendCue'),
])
fixture = r"""
const $=id=>document.getElementById(id),activeUser=()=>({admin:true}),escAttr=String;
const actor={id:'a',name_snapshot:'A'},target={id:'b',name_snapshot:'B'};
const activeCombat={id:'fight',active:true,status:'active',campaign_id:'local',round_number:2};
const centralCampaignId='local',action={id:'move',status:'planned'},combatSelectedTargetId='b';
const store={campaign:'local'},authenticated=()=>true,user=()=>'owner',campaign=()=>store.campaign,
  isGM=()=>true,markSeen=()=>{},audio=()=>({cues:()=>['dice.land','melee.miss','melee.swing','dice.roll'].map(cue_key=>({cue_key}))});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
window.compare=async ({combine,latency})=>{
 const writes=[],sounds=[],local=[],events=[],stages=[],times=[],views=[],start=performance.now();
 let settled;
 Object.assign(window,{
   combatChosenAction:()=>action,combatIsActiveTurn:()=>true,combatAttackFv:()=>12,combatStartMeleeFx:()=>null,
   combatWeaponKey:()=>'',combatWeaponCategory:()=>'',combatCanManage:()=>true,combatDevelopmentWeaponSwing:()=>false,
   combatAwardAttackErf:()=>null,combatHideMagicResultPopup:()=>{},
   aleaLocalRollAudio:combine?()=>true:null,aleaBatchCombatAudio:combine?()=>true:null,aleaSoundboard:{broadcastCue},
   alea3dCombatRoll:async()=>{await wait(65);settled=performance.now();return [{sides:20,value:15}];},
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
   const display=liveDice(layer,()=>true,null,combine?replay:null);
   const dice=combine?rollSequence(display,()=>roster,()=>true):display;
   const viewer=liveReader({available:()=>true,responsive:combine,reload:()=>{throw Error('unexpected board');},
     read:async after=>({revision:events.length,state:0,events:events.slice(after??events.length)}),
     deliver(event){
       const shown=dice.show(event,roster,combatDicePresentation);
       if(layer.innerText.includes('Misslyckat')){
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
   await wait(b.p_stage==='rolling'?10:latency);
   const e={kind:'dice',revision:events.length+1,previous:events.length,actor:b.p_actor,target:b.p_target,
      data:{kind:'attack',stage:b.p_stage,faces:b.p_faces,outcome:b.p_outcome}};
   events.push(e);
   // Direct delivery, duplicate delivery, then a missed push recovered by ordered read.
   views[0].push(e);views[1].push(e);views[1].push(e);
   await wait(10);
   await Promise.all(views.map(v=>v.refresh()));
 },combine);
 const result=await combatResolveAttackAction(actor,target,action,{name:'test'});
 while(times.filter(Number.isFinite).length!==3&&performance.now()-start<5500)await wait(10);
 await wait(20);
 views.forEach(v=>v.stop());
 return {combine,latency,local,stages,writes,result:result.outcome,audio:sounds.length,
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
            assert result['stages'] == (['rolling', 'result'] if combine else ['rolling', 'result', 'outcome'])
            assert result['audio'] == (2 if combine else 4)
            if combine:
                assert result['cues'] == ['melee.swing', 'melee.miss']
                assert result['local'] == [['dice.roll', 'dice.land']] * 3
            else:
                assert result['cues'] == ['melee.swing', 'dice.roll', 'dice.land', 'melee.miss']
            assert len(result['times']) == 3 and all(result['times'])
            context.close()
    browser.close()
