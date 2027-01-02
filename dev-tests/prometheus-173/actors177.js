import {astrid177} from './astrid177.js';

// Combatant IDs in bystrid-rotation/trial.js, not rig keys. The same guard
// geometry and even the same pooled rig can serve several different IDs.
const roster={lyra:'Lyra',astrid:'Astrid',evalin:'Evalin',fire:'Eldsalamandern',
  a:'Skelettvakt 1',b:'Skelettvakt 2',c:'Skelettvakt 3',d:'Skelettvakt 4'};
export const probes177=[
  ...Object.entries(roster).map(([key,title])=>({part:'A',key,title})),
  {part:'B',key:'lyraHair',title:'Lyra · hårstrån'},
  {part:'B',key:'lyraBody',title:'Lyra · kropp utan huvud'},
  {part:'B',key:'lyraClothes',title:'Lyra · kläder, bälte och stövlar'},
  {part:'C',key:'astridArmor',title:'Astrid · rustning i metall och läder'},
  {part:'C',key:'astridGear',title:'Astrid · svärd och sköld'},
  {part:'D',key:'background',title:'Alla bakgrundsfigurer'}
];

// Exact labels from lyra-139/actor.js and its two manifests. The hair cap,
// portrait, staff, spell geometry and lights are separate from these probes.
const clothes=new Set(['131/hood','131/sjal','131/cloak','131/skirt','131/sleeves',
  '131/belt','131/boots','131/lace']);
function lyraPart(label){
  if(label==='131/hair')return 'lyraHair';
  if(label==='131/body')return 'lyraBody';
  if(clothes.has(label))return 'lyraClothes';
}

function counter(){
  return {current:0,visibleFrames:0,triangles:0,peakTriangles:0,gpu:[],sun:[]};
}
function distribution(values){
  const count=values.length;
  if(!count)return null;
  const sorted=values.slice().sort((a,b)=>a-b);
  return {count,median:sorted[Math.ceil(count/2)-1],p95:sorted[Math.ceil(.95*count)-1],
    mean:values.reduce((sum,v)=>sum+v,0)/count};
}
function read({current,gpu,sun,...values}){
  return {...values,gpu:distribution(gpu),sun:distribution(sun)};
}

// WebGPU delivers timestamps asynchronously. Capture which targets were
// present on this submission. Each receives the whole K2 duration once,
// even if several guards, clothing batches or hair strips qualified.
function timings(sample,targets){
  const receive=sample.receiveGPU,shadow=sample.receiveShadowGPU;
  let measured=false,sun=false;
  if(receive)sample.receiveGPU=ms=>{
    receive(ms);
    if(measured||!Number.isFinite(ms)||ms<=0)return;
    measured=true;
    for(const group of targets)group.gpu.push(ms);
  };
  if(shadow)sample.receiveShadowGPU=(ms,layer)=>{
    shadow(ms,layer);
    if(layer!==0||sun||!Number.isFinite(ms)||ms<=0)return;
    sun=true;
    for(const group of targets)group.sun.push(ms);
  };
}

export function probe177(key){
  const control=key==='control';
  if(!control&&!probes177.some(t=>t.key===key))return;
  const actors=new WeakMap(),astrid=astrid177(key),hidden=[],swapped=[];
  let groups,counters,total,missing,unbound,closed=false;
  function reset(){
    afterRender();
    groups=Object.fromEntries(probes177.map(t=>[t.key,counter()]));
    counters=Object.values(groups);
    for(const id of Object.keys(roster))Object.assign(groups[id],{
      backgroundFrames:0,affectedFrames:0,hiddenTriangles:0,peakHidden:0});
    total={frames:0,affectedFrames:0,hiddenTriangles:0,peakHidden:0,gpu:[],sun:[]};
    missing=unbound=0;
  }
  reset();
  function inspectActor(actor,p){
    if(!closed)actors.set(p,actor);
  }
  function afterRender(){
    for(const mesh of hidden)if(!mesh.destroyed)mesh.visible=true;
    for(const [mesh,full] of swapped)if(!mesh.destroyed)mesh.geometry=full;
    hidden.length=swapped.length=0;
  }
  function beforeRender(view,terrainGroup,ready,rect,sample={}){
    if(closed)return;
    afterRender();
    for(const group of counters)group.current=0;
    let excluded=0;
    try{
      for(const p of ready){
        if(!Object.hasOwn(roster,p.id)||p.shown===false)continue;
        const actor=actors.get(p);
        actors.delete(p);
        if(!actor){missing++;continue;}
        const group=groups[p.id];
        const all=key===p.id||key==='background'&&p.background;
        let removed=0;
        function visit(mesh,shield=false){
          if(!mesh.visible)return;
          shield=shield||mesh===actor.shield;
          for(const child of mesh.children||[])visit(child,shield);
          const g=mesh.geometry;
          if(!g||!mesh.material||mesh.renderPassMask===0)return;
          // The shared hair index buffer can be much larger than this draw.
          const n=g.originalTriangles??(g.indexCount||g.indices.length)/3;
          const proxy=mesh===actor.shadowProxy;
          if(!proxy)group.current+=n;
          let skip=all?n:0,reduced;
          if(p.id==='lyra'){
            const part=lyraPart(mesh.label);
            if(part)groups[part].current+=n;
            if(key===part)skip=n;
          }else if(p.id==='astrid'){
            if(shield){
              groups.astridGear.current+=n;
              if(key==='astridGear')skip=n;
            }else{
              const split=astrid.classify(mesh);
              if(split===null)unbound++;
              if(split){
                groups.astridArmor.current+=split.armor;
                groups.astridGear.current+=split.weapon;
                if(key==='astridArmor')skip=split.armor;
                if(key==='astridGear')skip=split.weapon;
                reduced=split.reduced;
              }
            }
          }
          if(!skip)return;
          if(reduced){
            swapped.push([mesh,g]);
            mesh.geometry=reduced;
          }else{
            hidden.push(mesh);
            mesh.visible=false;
          }
          if(!proxy)removed+=skip;
        }
        visit(actor.node);
        if(!group.current)continue;
        if(p.background){
          group.backgroundFrames++;
          groups.background.current+=group.current;
        }
        if(!removed)continue;
        group.affectedFrames++;
        group.hiddenTriangles+=removed;
        group.peakHidden=Math.max(group.peakHidden,removed);
        excluded+=removed;
        if(sample.triangles!=null)sample.triangles-=removed;
        if(p.background&&sample.backgroundTriangles!=null)sample.backgroundTriangles-=removed;
        const models=sample.models?.[p.background?'background':'main'];
        if(models?.[p.model]!=null)models[p.model]-=removed;
        if(removed===group.current){
          if(sample.drawn>0)sample.drawn--;
          if(p.background&&sample.extras>0)sample.extras--;
        }
      }
      total.frames++;
      if(excluded){
        total.affectedFrames++;
        total.hiddenTriangles+=excluded;
        total.peakHidden=Math.max(total.peakHidden,excluded);
      }
      const targets=[];
      for(const group of counters)if(group.current){
        group.visibleFrames++;
        group.triangles+=group.current;
        group.peakTriangles=Math.max(group.peakTriangles,group.current);
        targets.push(group);
      }
      if(control||excluded)targets.push(total);
      timings(sample,targets);
    }catch(error){afterRender();throw error;}
  }
  function stats(){
    const byProbe=Object.fromEntries(probes177.map(t=>[t.key,read(groups[t.key])]));
    const byActor=Object.fromEntries(Object.keys(roster).map(id=>[id,byProbe[id]]));
    const unseen=Object.keys(roster).filter(id=>!byActor[id].visibleFrames);
    const reason=missing?'K2 saknar koppling till en figur':
      unbound&&['astridArmor','astridGear'].includes(key)?'Svärdets bindning kunde inte avgränsas':
      !total.frames?'Inga bildrutor i K2':
      !control&&!total.affectedFrames?'Ingen synlig geometri för provet i K2':null;
    return {key,...read(total),byActor,byProbe,unseen,missing,unbound,applied:!reason,reason};
  }
  function destroy(){
    afterRender();
    astrid.destroy();
    closed=true;
  }
  return {inspectActor,beforeRender,afterRender,reset,stats,destroy};
}
