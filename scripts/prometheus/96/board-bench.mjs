// Run from the repo root with Playwright installed and CHROMIUM_PATH set.
// Measure the combat controller and the SVG projection on a tactical board.
// A synchronous stand-in for scene.draw excludes model work and GPU time.
// The stepped clock drives animation only. Durations use real elapsed time.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';

// --interruptions injects the same 437 rejected submissions in each revision.
// Compare board/controller work, not the throughput of a physical device.
const interruptions=process.argv.includes('--interruptions');
const server=await createServer({configFile:false,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
  optimizeDeps:{noDiscovery:true},plugins:[{name:'board-bench',configureServer(server){
    server.middlewares.use('/board-bench',(_,res)=>{
      res.setHeader('content-type','text/html');
      res.setHeader('Cross-Origin-Opener-Policy','same-origin');
      res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
      res.end('<body style="margin:0"><main id="combatBody"></main></body>');
    });
  }}]});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const page=await browser.newPage({viewport:{width:944,height:944}});
  page.on('pageerror',e=>console.error(e.message));
  await page.goto(server.resolvedUrls.local[0]+'board-bench');
  await page.addScriptTag({path:'features/combat/footprint.js'});
  await page.addScriptTag({path:'features/combat/runtime.js'});
  const results=await page.evaluate(async pressure=>{
    const {prometheus}=await import('/features/map/prometheus/controller.js');
    const root=document.querySelector('main');
    const actors=['Astrid Eldhjärta','Skelettvakt 1','Lyra Gråväv','Evalin Hugger',
      'Skelettvakt 2','Skelettvakt 3','Skelettvakt 4'].map((name,i)=>{
      const hero=!name.startsWith('Skelett');
      return {id:'p'+i,source_type:hero?'character':'monster',name_snapshot:name,
        side:hero?'heroes':'enemies',q:i,r:0,current_kp:9,status:'active',visible_to_players:true};
    });
    const grid=Array.from({length:1200},(_,i)=>
      '<polygon class="combat-hex" points="0,-14 12,-7 12,7 0,14 -12,7 -12,-7" transform="translate('+
      ((i%40)*24)+' '+(Math.floor(i/40)*21)+')"/>').join('');
    root.innerHTML='<div style="width:944px;height:944px;position:relative" class="combat-board">'+
      '<svg width="944" height="944" viewBox="0 0 944 944" class="combat-map-svg">'+grid+
      actors.map(({id,q})=>'<g class="combat-token-group" data-token-id="'+id+'">'+
        '<g data-icarus="ground" data-preparing="0" data-size="24" data-x="'+(336+q*24*Math.sqrt(3))+
        '" data-y="418"><circle data-face="" r="20"/></g><g class="combat-indicator-status"/></g>').join('')+'</svg></div>';
    const fight={id:'f',campaign_id:'c',status:'active',active_actor_id:'p0',round_number:1};
    const clock=performance.now.bind(performance);
    let time=0,count=0,frame,submitted=0,contacts=0,actions=[];
    Object.defineProperty(performance,'now',{value:()=>time});
    window.requestAnimationFrame=fn=>{frame=fn;return ++count;};
    window.cancelAnimationFrame=id=>{if(id===count)frame=null;};
    const canvas=document.createElement('canvas');
    let blocked=false,drawCalls=0;
    const acquireRoom=async()=>({canvas,name:'probe',destroy(){},canDraw:()=>!blocked,draw(items,rect){
      drawCalls++;
      if(blocked)return null;
      if(items.length===7&&rect.w===1888&&rect.h===1888)submitted++;
      if(items.some(p=>p.target&&p.t===1.343))contacts++;
      return items;
    }});
    const {kitsForActor,encounterKit,graveKit}=await import('/features/map/prometheus/events.js');
    const sword={kind:'weapon',itemId:'one'},shield={kind:'shield',itemId:'two'};
    const hero={currentEquipment:{leftHand:sword,rightHand:shield},weapons:[{id:'one',name:'Dödsbringaren'}]};
    const guard={currentEquipment:{leftHand:shield,rightHand:sword},weapons:[{id:'one',name:'Kortsvärd'}]};
    const key=combatWeaponKey,hand=p=>p.currentEquipment.leftHand.kind==='weapon'?'left':'right';
    for(const a of actors)a.state={attack_profile:a===actors[0]?hero:guard,sty:14,sto:13,smi:16};
    let heroReads=0;
    const profile=a=>{if(a===actors[0])heroReads++;return combatAttackProfile(a);};
    const equipment=kitsForActor?{kitsFor:a=>kitsForActor(a,profile,combatFootprintCells,hand,key)}:{
      // Allow the same script to measure the previous revision.
      soloKit:a=>combatFootprintCells(a).length===1&&graveKit(profile(a),null,null,hand,key),
      loadout:(a,b,id,weapon,parry,incoming)=>combatFootprintCells(a).length===1&&combatFootprintCells(b).length===1&&
        encounterKit(profile(a),profile(b),id,parry,hand,key,incoming)
    };
    const engine=prometheus({mode:'max3d',...equipment,view:()=>({
      root,fight,actors,actions,viewer:'gm',motion:true,camera:'map',enabled:true,filmScale:2,
      evalinKit:()=>({key:'',armed:false,mirror:false}),acquireRoom
    })});
    engine.confirmed();await Promise.resolve();
    const times={duel:[],idle:[]};
    if(pressure){engine.measurement.start();times.blocked=[];}
    for(let i=0;i<3600;i++){
      if(i%180===0&&i){
        actions=[{id:'one'+i,action_type:'attack',status:'resolved',combat_id:'f',round_number:1,
          combatant_id:'p0',target_combatant_id:'p1',player_visible:true,result:{
            weapon_key:'one',weapon_name:'Dödsbringaren',attack_mode:'melee',resolution_id:'hit'+i,
            success:true,outcome:'success',parry_decision:'unavailable',awaiting_parry:false,
            hit_resolved:true,damage:{kp_before:10,kp_after:9,net_damage:1,defeated:false}}}];
        engine.confirmed();
      }
      // In each of 20 idle periods, skip 17 isolated frames plus a burst
      // of 5 (4 in the last three cycles). No contact should be suppressed.
      const k=i%180;
      blocked=pressure&&((k>=120&&k<154&&k%2===0)||(k>=160&&k<(i<17*180?165:164)));
      time+=1000/60;
      const start=clock();
      if(!frame)throw Error('Missing callback at '+i+' '+JSON.stringify(engine.stats().scene));
      const next=frame;frame=null;next(time);
      const duration=clock()-start;
      if(i>=720)times[blocked?'blocked':i%180<114?'duel':'idle'].push(duration);
    }
    const result={submitted,contacts,heroReads};
    if(pressure){
      const {events,gaps,queue}=engine.measurement.stop();
      Object.assign(result,{drawCalls,skips:events.queue,waits:queue?.count,
        missed:gaps.missed,brief:gaps.short,long:gaps.count});
    }
    for(const [phase,list] of Object.entries(times)){
      list.sort((a,b)=>a-b);
      const ms=n=>Number(n.toFixed(4));
      result[phase]={steps:list.length,meanMs:ms(list.reduce((a,b)=>a+b)/list.length),
        medianMs:ms(list[Math.ceil(list.length*.5)-1]),p95Ms:ms(list[Math.ceil(list.length*.95)-1])};
    }
    engine.stop();
    return result;
  },interruptions);
  assert.equal(results.submitted,interruptions?3163:3600);
  if(interruptions){
    assert.equal(results.skips,437);
    // Previous meters had no separate counts for short gaps or wait episodes.
    if(results.missed!=null){
      assert.equal(results.missed,437);
      assert.equal(results.brief,340);
      assert.equal(results.long,20);
      assert.equal(results.waits,360);
      assert.equal(results.drawCalls,results.submitted);
    }
  }
  assert.equal(results.contacts,19);
  console.log(JSON.stringify(results));
}finally{
  await browser?.close();
  await server.close();
}
