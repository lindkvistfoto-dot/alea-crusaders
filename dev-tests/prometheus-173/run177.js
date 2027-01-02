import {openViews} from './views.js';
import {warm,measure} from './runner.js';
import {proof174} from './proof174.js';
import {probe177} from './actors177.js';
import {cull177} from './cull177.js';
import {reuse177} from './reuse177.js';
import {final177,options177,imageCheck177} from './analysis177.js';

const noop=()=>{};
function focused(world,focus){
  if(!focus)return world;
  return {frame(t,stage){
    const shot=world.frame(t,stage,{focus});
    return {...shot,opponent:undefined};
  }};
}

// One stable callback object per device. All changes to the scene and
// compiler are scoped to a single draw. No diagnostics survive A–D.
function experiments(){
  let current={};
  function clear(){
    const retired=current;
    current={};
    try{retired.actors?.destroy();}finally{
      try{retired.terrain?.destroy();}finally{retired.reuse?.destroy();}
    }
  }
  function select(test,enabled){
    clear();
    if(test.diagnosis)current.actors=probe177(test.key);
    else{
      const shadow=enabled.includes('shadow'),frustum=enabled.includes('frustum');
      if(shadow||frustum)current.terrain=cull177({shadow,frustum});
      if(enabled.includes('reuse'))current.reuse=reuse177();
    }
  }
  return {select,clear,
    reset(){for(const exp of Object.values(current))exp.reset();},
    stats(){return Object.fromEntries(Object.entries(current).map(([k,v])=>[k,v.stats()]));},
    inspectActor(...args){
      current.actors?.inspectActor(...args);
      current.reuse?.inspectActor(...args);
    },
    beforeRender(...args){
      current.actors?.beforeRender(...args);
      current.terrain?.beforeRender(...args);
      current.reuse?.beforeRender(...args);
    },
    afterRender(){
      try{current.reuse?.afterRender();}finally{
        try{current.terrain?.afterRender();}finally{current.actors?.afterRender();}
      }
    }};
}

export async function run177({plan,signal,world,ui,onStep,onRow,onLost},suite){
  let batch,views,owner,selected;
  const rows=[],reference={},lensExperiment=suite?suite.experiments():experiments(),short=plan[0]?.batch==='smoke';
  function check(){
    signal.throwIfAborted();
    if(globalThis.document?.hidden)throw new DOMException('Avbrutet när fliken doldes','AbortError');
  }
  function abort(){owner?.abort();}
  function release(){
    signal.removeEventListener('abort',abort);
    abort();
    try{lensExperiment.clear();}finally{views?.close();}
    owner=views=batch=undefined;
  }
  try{
    for(const test of plan){
      check();
      const {config,part}=test,trial={...test,stage:'I',classic:false};
      const final=(suite?.final??final177)(test);
      if(final)selected??=(suite?.select??options177)(rows,short).enabled;
      const enabled=final?selected:suite?suite.keys(test):['shadow','reuse','frustum'].includes(test.key)?[test.key]:[];
      const failures=[];
      let phase,row,first,proof,warmTurn;
      async function once(){
        phase='open';
        onStep(test,'värmer upp');
        ui.battle.reset(true,false);
        check();
        if(batch!==test.batch){
          release();
          const local=owner=new AbortController();
          signal.addEventListener('abort',abort,{once:true});
          const lost=()=>{if(!local.signal.aborted&&!signal.aborted)onLost();};
          views=await openViews(config,trial,world,ui,local.signal,{lost,onSelect:noop,onPlan:noop,lensExperiment});
          check();
          batch=test.batch;
          ui.hardware.textContent=views.hardware?'WebGPU · '+(views.board.adapterLabel||'hårdvara'):
            'Mjukvarurendering · endast funktionstest';
          if(!views.hardware&&!short)throw Error('Hela serien kräver hårdvaruaccelererad WebGPU.');
          if(views.camera.paired!==true||views.camera.pairedSlots!==false)
            throw Error('Separata kögränser kunde inte verifieras.');
        }
        phase='warm';
        const context={signal,trial,world:focused(world,test.focus),views,ui,config};
        lensExperiment.select(test,enabled);
        const capture=test.pixels177&&views.hardware?proof174(test,reference):null;
        // Repeat the normal pose sweep for both G controls. In particular
        // do not incidentally rehearse the added cuts in the old control.
        warmTurn=await warm({...context,proof:capture?.proof??((suite?part==='I':part==='G')?noop:undefined)},!views.hardware);
        check();
        phase='proof';
        proof=capture?.finish();
        const startup=suite?lensExperiment.stats():undefined;
        if((final||suite?.strict(test))&&views.hardware){
          const error=imageCheck177(proof,test,rows.find(r=>r.key==='reference'));
          if(error)throw Error(error+' · prov stoppat före tidtagning.');
        }
        if(test.firstSeconds){
          phase='first';
          onStep(test,'första varvet');
          check();
          const start={...config,seconds:test.firstSeconds};
          first=await measure({...context,config:start,trial:{...trial,config:start}});
          check();
          ui.battle.reset(true,false);
        }
        phase='measure';
        lensExperiment.reset();
        onStep(test,'mäter');
        check();
        const result=await measure(context);
        check();
        const {actors,...stats}=lensExperiment.stats();
        return {...result,stage:part,first,proof,warmTurn,enabled,...(startup?{startup}:{}),experiments:stats,diagnostic:actors,
          functional:short,sharedDevice:views.camera.paired,sharedBudget:views.camera.pairedSlots};
      }
      while(!row){
        try{row=await once();}
        catch(e){
          const error=String(e?.message||e);
          failures.push({phase,error});
          release();
          const stop=signal.aborted||e?.name==='AbortError'||globalThis.document?.hidden;
          const network=e?.name==='NetworkError'||/^(failed to fetch|fetch failed|load failed|networkerror when attempting to fetch resource)\.?$/i.test(error);
          if(!stop&&network&&failures.length===1&&['open','warm'].includes(phase))continue;
          row={...test,error,errorPhase:phase,first,proof,warmTurn,failures,enabled};
          if(stop||phase==='open'&&!network){onRow(row);throw e;}
        }finally{lensExperiment.clear();}
      }
      row.failures=failures;
      rows.push(row);
      onRow(row);
    }
  }finally{release();}
}
