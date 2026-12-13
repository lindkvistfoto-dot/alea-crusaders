"""Offline GM card comparison. Run from repository root with Python Playwright and Chromium.
No connection, user profile, game data, or session is used. Durations are fixed inputs,
not a measurement of network latency. An animation-frame check is a presentation proxy.
"""
import csv
import re
import os
import statistics
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

# PATCH, gap, POST, gap, grouped board read (ms), stripped of game and client data.
profiles = [[91,27,63,14,582],[216,13,133,16,489],[102,15,47,16,413],
            [1415,17,826,52,1526],[143,14,100,14,490],[211,15,89,15,435],
            [118,13,46,17,456],[132,15,97,14,479],[83,29,78,32,458],
            [162,26,118,15,453],[330,12,359,27,446],[59,27,72,14,480],[114,28,77,16,581]]
runtime = Path("features/combat/runtime.js")
base = sys.argv[1] if len(sys.argv)>1 else 'dc16821'
sources = [("Bas",subprocess.check_output(["git","show",base+":"+str(runtime)],text=True)),
           ("Ny",runtime.read_text())]
html = """<!doctype html><meta charset="utf-8"><section id="combatPage">
<div id="combatBody"><div class="combat-shell-live"><div class="combat-left-column" style="width:370px">
<div id="combatActionPanel"></div></div></div></div></section>"""
fixture = r"""
const actor={id:'a',name_snapshot:'A',q:1,r:1,status:'active',state:{}};
const target={id:'b',name_snapshot:'B',q:2,r:1,status:'active',state:{}};
const weapon={name:'Test',fv:12};
const $=id=>document.getElementById(id);
const escAttr=String, activeUser=()=>({admin:true});
const centralCampaignId='demo',combatants=[actor,target];
const activeCombat={id:'demo-battle',campaign_id:'demo',status:'active',round_number:2,active_actor_id:'a'};
let combatActions=[],combatSelectedTargetId='b';
const panel=$('combatActionPanel');
const delay=n=>new Promise(r=>setTimeout(r,n));
const frame=()=>new Promise(r=>requestAnimationFrame(r));
Object.assign(window,{
 ALEA_SUPABASE_CONFIG:{name:'development'},
 combatAntimagicPromptHtml:()=>'',combatSpellCastPanelHtml:()=>'',combatPendingParryOpportunity:()=>null,
 combatOtherPanelHtml:()=>'',combatCannotAct:()=>false,combatCanUseActionMenu:()=>true,
 combatActionWeapon:()=>weapon,combatAttackWeaponOptions:()=>[weapon],
 combatPossibleAttackTargets:()=>new Map([['b',{mode:'melee',distance:1}]]),
 combatAttackTargetInfo:()=>({mode:'melee',distance:1}),
 combatMiniParticipantHtml:(label,a)=>'<div>'+label+' '+a.name_snapshot+'</div>',
 combatDuelCenterHtml:()=>'<div>Test</div>',combatPortraitTargetPickerHtml:()=>'',combatAttackPanelWeaponHtml:()=>'',
 combatAttackFv:()=>12,combatStartMeleeFx:()=>null,combatDevelopmentWeaponSwing:()=>false,
 combatExpertRoll:async()=>({outcome:'fail',success:false,roll:15}),
 combatWeaponKey:()=>'test',combatWeaponCategory:()=>'test',combatAwardAttackErf:()=>null,
 alert:msg=>{throw new Error(msg)}
});
window.replay=async function([patch,gap1,log,gap2,board]){
 window.checkpoint=false;window.logged=false;
 const row={id:'test',campaign_id:'demo',combat_id:activeCombat.id,combatant_id:'a',slot_key:'primary',
   status:'planned',action_type:'attack',round_number:2,source_data:{action_key:'attack'}};
 combatActions=[row];
 panel.innerHTML=combatAttackPanelHtml();
 const button=panel.querySelector('.combat-confirm-attack');
 if(!button||button.disabled)throw Error('Missing button');
 let preview=null,saved,ack,logEnd,start,seen,reads=0,writes=0;
 window.dbJson=async(path,options)=>{
  writes++;
  if(path.startsWith('combat_actions?')){
   start=performance.now();
   await delay(patch);
   saved={...row,...JSON.parse(options.body)};
   ack=performance.now();
   return options.headers.Prefer==='return=representation'?[saved]:null;
  }
  if(path!=='combat_log')throw Error('unexpected write');
  if(log>600)setTimeout(()=>window.checkpoint=true,180);
  await delay(gap1+log);logEnd=performance.now();window.logged=true;
 };
 window.loadActiveCombat=async()=>{
  reads++;await delay(gap2+board);
  combatActions=[saved];panel.innerHTML=combatAttackPanelHtml();
 };
 function visible(){
  const el=panel.querySelector('.combat-attack-result.fail');
  if(!el||!el.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false;
  const r=el.getBoundingClientRect();
  return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&
   el.innerText.includes('MISSLYCKAT SLAG')&&/15.*12/.test(el.innerText);
 }
 const click=performance.now();
 const done=combatAttackButton(null,'a');
 for(let i=0;i<500;i++){
  await frame();
  const note=panel.querySelector('.combat-miss-pending');
  if(note){
   if(ack||!button.hidden||row.status!=='planned'||combatCanEndTurn(actor)||
      combatCanPlanMovement(actor)||combatCanChoosePrimaryAction(actor))throw Error('Pending state is actionable');
   if(note.checkVisibility()&&note.innerText.includes('Preliminärt')&&note.innerText.includes('15 mot FV 12'))preview??=Math.round(performance.now()-click);
  }
  if(visible()){
   if(!ack)throw Error('Unconfirmed result');
   await frame();
   if(visible()){seen=performance.now();break;}
  }
 }
 await done;
 if(!seen||!visible()||writes!==2||reads!==1||!logEnd)throw Error('Card or I/O mismatch: '+panel.innerText);
 return [preview,Math.round(ack-start),Math.round(seen-start),Math.round(seen-ack),seen<logEnd];
}
"""
rows=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),headless=True)
    for name,src in sources:
        ctx=browser.new_context(offline=True,viewport={"width":1440,"height":920},service_workers='block')
        ctx.route("**/*",lambda route:route.abort())
        page=ctx.new_page()
        page.on("pageerror",lambda e: print(e,file=sys.stderr))
        page.on("console",lambda msg:print(msg.text,file=sys.stderr) if msg.type in ("error","warning") else None)
        page.route('https://offline.invalid/',lambda route:route.fulfill(content_type='text/html',body=html))
        page.goto('https://offline.invalid/')
        for css in ['src/styles/app.css']+['features/combat/'+k+'.css' for k in ['attack-participants','desktop-tight','duel-frames']]:
            # Exclude asset requests from this test of the result card.
            style=re.sub(r'url\([^)]*\)','none',Path(css).read_text())
            page.add_style_tag(content=style)
        page.add_script_tag(content=src)
        page.add_script_tag(content=fixture)
        page.evaluate('p=>replay(p)',[5,5,20,5,40])
        for i,p in enumerate(profiles,1):
            if i==4:
                page.evaluate('p=>{window.result=replay(p)}',p)
                if name=='Ny':
                    page.locator('.combat-miss-pending').wait_for(timeout=1200)
                    page.locator('.combat-left-column').screenshot(path='kort-preliminart.png')
                page.wait_for_function('window.checkpoint === true',timeout=5000)
                card=page.locator('.combat-attack-result.fail')
                assert card.is_visible()==(name=='Ny')
                page.locator('.combat-left-column').screenshot(path='kort-'+name+'.png')
                assert not page.evaluate('window.logged')
                values=page.evaluate('window.result')
            else:
                values=page.evaluate('p=>replay(p)',p)
            rows.append([name,i,*p,*values])
        batch=rows[-len(profiles):]
        print(name,statistics.median(r[-3] for r in batch),batch[3],sum(r[-1] for r in batch),flush=True)
        assert all((r[-5] is not None)==(name=='Ny') for r in batch)
        assert all(r[-1]==(name=='Ny') for r in batch)
        ctx.close()
    browser.close()
with open('ALEA_kortprov.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f,delimiter=';')
    w.writerow('Version Fall PATCH_ms Lucka1_ms Logg_ms Lucka2_ms Omläsning_ms Preliminärt_från_klick_ms Svar_ms Kort_ms Efter_svar_ms Före_loggsvar'.split())
    w.writerows(rows)
