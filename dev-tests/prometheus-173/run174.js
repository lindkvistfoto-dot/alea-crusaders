import {openViews} from './views.js';
import {warm,measure} from './runner.js';
import {landscape174} from './landscape174.js';
import {models174} from './models174.js';
import {proof174} from './proof174.js';
import {foliage} from './foliage.js';

function setup({part,key,variant}){
  if(key==='reference')return;
  if(part==='C'||part==='F')return landscape174(variant);
  if(part==='D'||variant==='sharedGround')return models174(variant);
}
const noop=()=>{};

// A fresh scene per change prevents a trial from inheriting hidden meshes,
// materials, queue credits or shadow state. Only I reuses the same scene.
export async function run174({plan,signal,world,ui,onStep,onRow,onLost}){
  let group,reference,views,owner,experiment,lensExperiment,errors=0;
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
      if(group!==part){reference={};group=part;}
      const trial={...test,stage:'I',classic:false};
      const reuse=part==='I'&&test.window>1;
      ui.battle.reset(true,false);
      ui.lensBox.hidden=!test.dual;
      let row;
      try{
        if(!reuse){
          release();
          onStep(test,'värmer upp');
          const local=owner=new AbortController();
          signal.addEventListener('abort',abort,{once:true});
          experiment=setup(test);
          if(test.study==='splitPlants'&&test.key==='plantsOff'){
            experiment=foliage();
            lensExperiment=foliage();
          }
          const lost=()=>{if(!local.signal.aborted&&!signal.aborted)onLost();};
          views=await openViews(config,trial,world,ui,local.signal,{lost,onSelect:noop,onPlan:noop,experiment,lensExperiment});
          signal.throwIfAborted();
          ui.hardware.textContent=views.hardware?'WebGPU · '+(views.board.adapterLabel||'hårdvara'):
            'Mjukvarurendering · endast funktionstest';
        }
        // Software WebGPU can take many seconds per pose. It can verify
        // the two render paths but cannot produce a performance verdict.
        const resolution=test.study==='maxPair';
        const functional=(resolution||test.study==='splitPlants')&&!views.hardware;
        if(resolution&&functional&&test.firstSeconds)
          throw Error('Hela serien kräver hårdvaruaccelererad WebGPU. Välj kort funktionstest för mjukvara.');
        const proof=functional?{}:proof174(test,reference);
        const context={config,world,ui,trial,views,signal,proof:proof.proof};
        if(!reuse)await warm(context,functional);
        signal.throwIfAborted();
        if(test.dual&&(views.camera.paired!==(test.queue!=='split')||
          views.camera.pairedSlots!==['serial','overlap'].includes(test.queue)))
          throw Error('Köernas konfiguration kunde inte verifieras.');
        const evidence=proof.finish?.();
        // Exclude warm-up contacts from G/J. The same renderer, poses and
        // lighting remain alive. The cache itself is scoped to one pair.
        const initial=experiment?.beginPair&&experiment.stats();
        let first;
        if(resolution&&test.firstSeconds){
          // Run a continuous battle cycle after pose checks. Record its own
          // counters and receipts but start a fresh meter on the same views.
          onStep(test,'första varvet');
          const startConfig={...config,seconds:test.firstSeconds};
          first=await measure({...context,config:startConfig,trial:{...trial,config:startConfig}});
          signal.throwIfAborted();
          ui.battle.reset(true,false);
        }
        onStep(test,'mäter');
        const result=await measure(context);
        const stats=experiment?.stats();
        if(initial){
          for(const k of ['mapContacts','lensContacts','sharedContacts','fallbackContacts'])stats[k]-=initial[k];
          stats.applied=stats.sharedContacts>0;
        }
        row={...result,stage:part,proof:evidence,experiment:stats,lensExperiment:lensExperiment?.stats(),
          ...(resolution?{first,functional}:{}),
          ...(test.study==='splitPlants'?{lensAdapter:views.camera?.adapterLabel,functional}:{}),
          sharedDevice:views.camera?.paired,sharedBudget:views.camera?.pairedSlots};
        errors=0;
      }catch(error){
        signal.throwIfAborted();
        // A missing second device or an unsupported texture size must not
        // silently turn into the reference. Keep other independent trials.
        row={...test,stage:part,error:String(error.message||error)};
        errors++;
      }
      onRow(row);
      if(row.error&&(!test.id||part==='I'||errors>=2))throw Error(row.error);
      if(part!=='I'||test.window===3)release();
    }
  }finally{release();}
}
