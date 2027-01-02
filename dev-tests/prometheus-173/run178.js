import {run177} from './run177.js';
import {reuse177} from './reuse177.js';
import {evalin178} from './evalin178.js';
import {lyra178} from './lyra178.js';
import {armor178} from './armor178.js';
import {shadow178} from './shadow178.js';
import {options178,keys178} from './analysis178.js';
import {final178,variants178} from './plan178.js';

// A slow hero contributes fewer submissions to a whole-battle median.
// Also collect K2 timings for each fixed shot, including its backdrop,
// without attributing a timestamp to a different asynchronous frame.
function shots(){
  const data={evalin:[],astrid:[],lyra:[],fire:[]};
  function track(ready,sample){
    const receive=sample.receiveGPU;
    const id=ready[0]?.id,values=data[id==='d'?'astrid':id];
    if(!receive||!values)return;
    let seen=false;
    sample.receiveGPU=ms=>{
      receive(ms);
      if(!seen&&Number.isFinite(ms)&&ms>0){values.push(ms);seen=true;}
    };
  }
  function stats(){
    return Object.fromEntries(Object.entries(data).map(([k,values])=>{
      const sorted=values.slice().sort((x,y)=>x-y),n=values.length;
      return [k,{count:n,median:sorted[Math.ceil(.5*n)-1]??null,p95:sorted[Math.ceil(.95*n)-1]??null}];
    }));
  }
  return {track,stats};
}

function experiments(){
  let list=[],measurements;
  function clear(){
    const retired=list;
    list=[];measurements=null;
    let failure;
    for(const [,exp] of retired.reverse())try{exp.destroy();}catch(e){failure??=e;}
    if(failure)throw failure;
  }
  function select(test,enabled){
    clear();
    measurements=shots();
    const has=key=>enabled.includes(key);
    if(test.diagnosis){
      if(enabled.length)throw Error('Diagnostik får inte kombineras med optimeringar.');
      list.push(['actors',test.part==='G'?armor178(test.key):evalin178(test.key)]);
      return;
    }
    if(has('legacy')){
      if(test.part!=='I'||enabled.length!==1)throw Error('177 F är endast ett kontrollprov.');
      list.push(['legacy',reuse177()]);
      return;
    }
    if(has('shadow')&&has('shared'))throw Error('Endast en skuggmetod åt gången.');
    if(has('hair')||has('fabric'))list.push(['lyra',lyra178({hair:has('hair'),clothes:has('fabric')})]);
    if(has('armor'))list.push(['armor',armor178('armor')]);
    if(has('shadow')||has('shared'))list.push(['evalin',shadow178({shadow:has('shadow'),shared:has('shared')})]);
  }
  return {clear,select,
    inspectActor(actor,p,rect){for(const [,exp] of list)exp.inspectActor?.(actor,p,rect);},
    beforeRender(view,terrain,ready,rect,sample){
      measurements.track(ready,sample);
      for(const [,exp] of list)exp.beforeRender(view,terrain,ready,rect,sample);
    },
    afterRender(){
      let failure;
      for(let i=list.length-1;i>=0;i--)try{list[i][1].afterRender?.();}catch(e){failure??=e;}
      if(failure)throw failure;
    },
    reset(){
      measurements=shots();
      for(const [,exp] of list)exp.reset();
    },
    stats:()=>({shots:measurements.stats(),...Object.fromEntries(list.map(([key,exp])=>[key,exp.stats()]))})
  };
}
export function run178(context){
  return run177(context,{experiments,final:final178,select:options178,keys:keys178,
    strict:test=>Object.hasOwn(variants178,test.key)});
}
