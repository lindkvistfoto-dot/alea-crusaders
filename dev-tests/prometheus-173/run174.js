import {openViews} from './views.js';
import {warm,measure} from './runner.js';
import {landscape174} from './landscape174.js';
import {models174} from './models174.js';
import {proof174} from './proof174.js';
import {foliage} from './foliage.js';

function setup({study,part,key,variant}){
  if(study==='hybrid176')return variant==='sharedGround'?models174(variant):undefined;
  if(key==='reference')return;
  if(part==='C'||part==='F')return landscape174(variant);
  if(part==='D'||variant==='sharedGround')return models174(variant);
}
const noop=()=>{};

// Browser networking errors have different messages in Chromium, Firefox
// and Safari. Never retry a cancellation, a bad pose or a WebGPU error.
function fetchFault(error){
  return error?.name==='NetworkError'||/^(failed to fetch|fetch failed|networkerror when attempting to fetch resource)\.?$/i.test(error?.message??error)||
    error?.name==='TypeError'&&error.message==='Load failed';
}

// A fresh scene per change prevents a trial from inheriting hidden meshes,
// materials, queue credits or shadow state. Only 174 I reuses a scene.
export async function run174({plan,signal,world,ui,onStep,onRow,onLost}){
  let group,reference,views,owner,experiment,lensExperiment,errors=0;
  // Only 176 carries reference pixels across letters. Drop each group at
  // its last comparison, and never retain pixels across separate runs.
  const groups=new Map();
  for(const test of plan)if(test.study==='hybrid176'&&test.proofGroup)
    groups.set(test.proofGroup,{base:{},last:test});
  function release(){
    signal.removeEventListener('abort',abort);
    owner?.abort();
    try{experiment?.destroy();}finally{
      try{lensExperiment?.destroy();}finally{views?.close();}
    }
    owner=experiment=lensExperiment=views=undefined;
  }
  function abort(){owner?.abort();}
  try{
    for(const test of plan){
      signal.throwIfAborted();
      const {part,config}=test;
      const hybrid=test.study==='hybrid176';
      const batch=hybrid?groups.get(test.proofGroup):undefined;
      if(group!==part){reference={};group=part;}
      const trial={...test,stage:'I',classic:false};
      const reuse=!hybrid&&part==='I'&&test.window>1;
      const failures=[];
      let row,phase,first,warmTurn,evidence,attempts=0;
      function check(){
        signal.throwIfAborted();
        if(hybrid&&globalThis.document?.hidden)throw new DOMException('Avbrutet när fliken doldes','AbortError');
      }
      async function runOnce(){
        phase='open';
        ui.battle.reset(true,false);
        ui.lensBox.hidden=!test.dual;
        if(!reuse){
          release();
          onStep(test,'värmer upp');
          check();
          const local=owner=new AbortController();
          signal.addEventListener('abort',abort,{once:true});
          experiment=setup(test);
          if(test.study==='splitPlants'&&test.key==='plantsOff'){
            experiment=foliage();
            lensExperiment=foliage();
          }
          const lost=()=>{if(!local.signal.aborted&&!signal.aborted)onLost();};
          views=await openViews(config,trial,world,ui,local.signal,{lost,onSelect:noop,onPlan:noop,experiment,lensExperiment});
          check();
          ui.hardware.textContent=views.hardware?'WebGPU · '+(views.board.adapterLabel||'hårdvara'):
            'Mjukvarurendering · endast funktionstest';
        }
        // Software WebGPU can take many seconds per pose. It can verify
        // the two render paths but cannot produce a performance verdict.
        const twoWindows=hybrid||test.study==='maxPair';
        const functional=(twoWindows||test.study==='splitPlants')&&!views.hardware;
        if(twoWindows&&functional&&test.firstSeconds)
          throw Error('Hela serien kräver hårdvaruaccelererad WebGPU. Välj kort funktionstest för mjukvara.');
        phase='warm';
        const proof=functional?{}:proof174(test,hybrid?(batch?.base??{}):reference);
        const context={config,world,ui,trial,views,signal};
        if(!reuse)warmTurn=await warm({...context,proof:proof.proof},functional);
        check();
        phase='proof';
        if(test.dual&&(views.camera.paired!==(test.queue!=='split')||
          views.camera.pairedSlots!==['serial','overlap'].includes(test.queue)))
          throw Error('Köernas konfiguration kunde inte verifieras.');
        evidence=proof.finish?.();
        if(batch?.last===test)batch.base=undefined;
        if(twoWindows&&test.firstSeconds){
          // Run a continuous battle cycle after pose checks. Record its own
          // counters and receipts but start a fresh meter on the same views.
          phase='first';
          onStep(test,'första varvet');
          check();
          const startConfig={...config,seconds:test.firstSeconds};
          const opening=await measure({...context,config:startConfig,trial:{...trial,config:startConfig}});
          check();
          first=opening;
          ui.battle.reset(true,false);
        }
        // Exclude warm-up and the separate first loop from measured contacts.
        const initial=experiment?.beginPair&&experiment.stats();
        phase='measure';
        onStep(test,'mäter');
        check();
        const result=await measure(context);
        check();
        const stats=experiment?.stats();
        if(initial){
          for(const k of ['mapContacts','lensContacts','sharedContacts','fallbackContacts'])stats[k]-=initial[k];
          stats.applied=stats.sharedContacts>0;
        }
        return {...result,stage:part,proof:evidence,experiment:stats,lensExperiment:lensExperiment?.stats(),
          ...(twoWindows?{first,functional}:{}),
          ...(test.study==='splitPlants'?{lensAdapter:views.camera?.adapterLabel,functional}:{}),
          sharedDevice:views.camera?.paired,sharedBudget:views.camera?.pairedSlots};
      }
      while(!row){
        check();
        attempts++;
        try{
          row=await runOnce();
          errors=0;
        }catch(error){
          if(!hybrid)signal.throwIfAborted();
          const stopped=hybrid&&(signal.aborted||error?.name==='AbortError'||globalThis.document?.hidden);
          const network=hybrid&&!stopped&&fetchFault(error);
          const message=signal.aborted?String(signal.reason?.message||signal.reason):
            hybrid&&globalThis.document?.hidden?'Avbrutet när fliken doldes':String(error?.message||error);
          failures.push({attempt:attempts,phase,error:message});
          // Recreate both views on a transient asset failure. Once either
          // clock has started, keep the failed row instead of retiming it.
          if(network&&attempts===1&&(phase==='open'||phase==='warm'))continue;
          row={...test,stage:part,error:message};
          if(hybrid)Object.assign(row,{errorPhase:phase,first,proof:evidence});
          if(stopped){
            onRow({...row,attempts,failures,warmTurn});
            check();
            throw error;
          }
          errors=network?0:errors+1;
        }
      }
      if(hybrid)Object.assign(row,{attempts,failures,warmTurn});
      if(batch?.last===test)groups.delete(test.proofGroup);
      onRow(row);
      if(row.error&&errors&&(!test.id||!hybrid&&part==='I'||errors>=2))throw Error(row.error);
      if(hybrid||part!=='I'||test.window===3)release();
    }
  }finally{release();}
}
