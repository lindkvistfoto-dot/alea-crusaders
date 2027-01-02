import {afterEach,expect,it,vi} from 'vitest';
import {plan176,stepName,expectedSun} from '../dev-tests/prometheus-173/plan176.js';
import {analyze176} from '../dev-tests/prometheus-173/analysis176.js';
import {report176} from '../dev-tests/prometheus-173/ui176.js';
import {run174} from '../dev-tests/prometheus-173/run174.js';
import {openViews} from '../dev-tests/prometheus-173/views.js';
vi.mock('../dev-tests/prometheus-173/views.js',()=>({openViews:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();vi.resetAllMocks();});

it('brackets each change and tests every profile pair at fixed dimensions on a single device',()=>{
  const plan=plan176();
  expect(plan.map(stepName)).toEqual('A B C D E F G1 G2 G3 G4 H I J'.split(' '));
  expect(plan.filter(t=>t.queue!=='independent').map(stepName)).toEqual(['B']);
  expect(plan.every(t=>t.firstSeconds===20&&t.config.seconds===60&&t.dual)).toBe(true);
  for(const t of plan.filter(t=>'ACDFHJ'.includes(t.part))){
    expect(t).toMatchObject({queue:'independent',config:{profile:'real3d',lens:'max3d'},
      rasters:{map:[1014,1014],lens:[883,660]},prewarm:'DFHJ'.includes(t.part)});
    expect(expectedSun(t)).toBe(4096);
    expect(t.variant).toBeUndefined();
  }
  const matrix=plan.filter(t=>t.part==='G');
  expect(new Set(matrix.map(t=>t.config.profile+t.config.lens)).size).toBe(4);
  expect(matrix.every(t=>t.rasters.lens.join()==='706,528'&&t.prewarm)).toBe(true);
  expect(plan.filter(t=>t.lensShadow).map(stepName)).toEqual(['I']);
  expect(plan.filter(t=>t.variant).map(stepName)).toEqual(['E']);
  expect(plan176({short:true}).every(t=>!t.firstSeconds&&t.config.seconds===2)).toBe(true);
});

// Drive both windows and all 13 independent scenes with a synthetic
// display clock. Neither this test nor the UI's short run scores a GPU.
function host(){
  return {children:[],append(el){this.children.push(el);},replaceChildren(){this.children=[];},
    getContext(){return {drawImage(){},getImageData(){return {data:new Uint8Array(8).fill(255,4)};}};}};
}
async function simulate(options){
  let tick=0,now=0;
  vi.spyOn(performance,'now').mockImplementation(()=>now);
  vi.stubGlobal('requestAnimationFrame',fn=>{
    const i=tick++;
    queueMicrotask(()=>{now=i*1000/60;fn(now);});
    return i;
  });
  vi.stubGlobal('cancelAnimationFrame',()=>{});
  vi.stubGlobal('document',{createElement:host});
  openViews.mockImplementation(async(config,t,world,ui,signal,{experiment})=>{
    const scenes=['map','lens'].map(k=>{
      const [width,height]=t.rasters[k];
      return {canvas:{width,height}};
    });
    const surface=()=>0,actor={id:'lyra',model:'lyra',x:0,y:0,shown:true,background:true};
    return {scenes,hardware:true,board:{adapterLabel:'test'},camera:{paired:true,pairedSlots:t.queue==='overlap'},
      reset(){},close(){},prepared:()=>true,available:()=>true,settled:()=>true,
      draw(frame,time,pulse){
        if(pulse){
          const pair=experiment?.beginPair();
          pair?.map(surface,actor,1);pair?.lens(surface,actor,1);
          for(const lens of [false,true]){
            const s=pulse.sample(lens);
            pulse.accepted(lens);
            s.receiveGPU(lens?4:6);s.onComplete(now+8);
          }
        }
        return {complete:true,sun:2048,lensSun:expectedSun(t),triangles:120,lensTriangles:80,
          lensCast:time%20000>=8400&&time%20000<=9000?[actor]:[]};
      }};
  });
  const rows=[];
  await run174({plan:plan176(options),signal:new AbortController().signal,onStep(){},onLost(){},
    world:{frame:()=>({event:'Gång'})},ui:{battle:{show(){},reset(){}},hardware:{},lensBox:{},progress(){}},
    onRow:r=>rows.push(r)});
  return JSON.parse(JSON.stringify(rows));
}

it('validates the full window, image guard and queue evidence even after export and restore',async()=>{
  const rows=await simulate({});
  const result=analyze176(rows);
  expect(result).toMatchObject({complete:true,verified:true,version:176,study:'hybrid176'});
  expect(result.turn.prepared).toHaveLength(4);
  expect(result.results[11].withinTarget).toBeNull();
  expect(result.changes.map(c=>c.fps)).toEqual([0,0,0]);
  const view=host();
  report176(view,result);
  expect(view.children[0].textContent).toContain('60/60 verifierat');
  for(const change of [
    r=>r.config.lens='real3d',r=>r.dimensions[1]='706 × 528',r=>r.sharedBudget=true,
    r=>r.sharedDevice=false,r=>r.adapter='other',r=>r.hardware=false,r=>r.limited=true,
    r=>r.warmTurn.lyraReady=false,r=>r.proof.samples[1].sun=2048,r=>r.proof.samples[1].triangles--,
    r=>r.proof.samples[2].delta.changed++,r=>r.proof.baseId=9,r=>r.proof.valid=false,
    r=>r.incomplete++,r=>r.blocked++,r=>r.pairs.p99=27,r=>r.lens.response.p95=11.2,
    r=>r.pairs.answers--,r=>r.map.latency.p95=22,r=>r.elapsed=59999,r=>r.pairs=null
  ]){
    const copy=structuredClone(rows);
    change(copy.at(-1));
    expect(analyze176(copy).verified,String(change)).toBe(false);
  }
  const control=structuredClone(rows);
  control[11].proof.samples[1].delta.changed=123;
  expect(analyze176(control).verified).toBe(true);
  control[11].proof.samples[0].delta.changed=1;
  expect(analyze176(control).verified).toBe(false);
  rows[3].first.incomplete=10;
  expect(analyze176(rows).results[3]).toMatchObject({withinTarget:true,firstComplete:false});
  rows.at(-1).pairs.gpu.median=13;
  expect(analyze176(rows)).toMatchObject({verified:false,drift:{stable:false}});
},20000);

it('shows missing results, partial runs, fetch errors and short runs without certification',async()=>{
  const opts={short:true},rows=await simulate(opts);
  expect(analyze176(rows,opts)).toMatchObject({verified:false,complete:true});
  rows[1]={...plan176(opts)[1],error:'Failed to fetch'};
  for(const sample of [rows,rows.slice(0,4),[]]){
    const partial=analyze176(sample,opts);
    expect(partial).toMatchObject({verified:false,complete:false});
    expect(()=>report176(host(),partial)).not.toThrow();
  }
});
