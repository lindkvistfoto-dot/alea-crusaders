import {RenderPassBit} from '@pixi/3d';

// pixi-allies.js adds body/ to the 16 MAX material names and the 136
// coverts. The armed 42 rig contributes three independent spear/ meshes.
// Keep featherBody with the plumage, grip with the hand, and report any
// future surface separately rather than hiding it with a guessed group.
const parts={
  feathers:['feather','featherBody','featherNeck','featherThroat','featherCheek','featherCrest','featherCoverts'],
  body:['beak','eyes','eyelids','scales','grip'],
  clothes:['leather','clothTrim','cloth','clothWrap'],
  equipment:['brass']
};
const labels=new Map();
for(const [group,names] of Object.entries(parts))for(const name of names)labels.set('body/'+name,group);
for(const name of ['oak','iron','brass'])labels.set('spear/'+name,'equipment');

export const probes178=[
  {key:'feathers',title:'Evalin · fjäderdräkt'},
  {key:'body',title:'Evalin · näbb, ögon, fjäll och grepphand'},
  {key:'clothes',title:'Evalin · tyg och läder'},
  {key:'equipment',title:'Evalin · mässing och spjut'},
  {key:'shadowOnly',title:'Evalin · enbart skuggkastning'}
];

function counter(){
  return {frames:0,triangles:0,shadowTriangles:0,peakTriangles:0,peakShadow:0,current:0,shadow:0};
}
function finishFrame(c){
  if(c.current||c.shadow){
    c.frames++;
    c.triangles+=c.current;
    c.shadowTriangles+=c.shadow;
    c.peakTriangles=Math.max(c.peakTriangles,c.current);
    c.peakShadow=Math.max(c.peakShadow,c.shadow);
    c.current=c.shadow=0;
  }
}
function summary({current,shadow,...v}){return v;}
function distribution(values){
  if(!values.length)return null;
  const sorted=values.slice().sort((a,b)=>a-b),count=sorted.length;
  return {count,median:sorted[Math.ceil(count/2)-1],p95:sorted[Math.ceil(.95*count)-1],
    mean:sorted.reduce((a,b)=>a+b,0)/count};
}
// Bind asynchronous timestamps to this frame's run. A late warm-up
// receipt must never be attributed to a subsequent timed observation.
function capture(sample,{gpu,sun}){
  const read=sample.receiveGPU,light=sample.receiveShadowGPU;
  let received=false,shadow=false;
  if(read)sample.receiveGPU=ms=>{
    read(ms);
    if(!received&&ms>0&&Number.isFinite(ms)){gpu.push(ms);received=true;}
  };
  if(light)sample.receiveShadowGPU=(ms,layer)=>{
    light(ms,layer);
    if(!shadow&&layer===0&&ms>0&&Number.isFinite(ms)){sun.push(ms);shadow=true;}
  };
}

export function evalin178(key='control'){
  if(key!=='control'&&!probes178.some(p=>p.key===key))return;
  const hidden=[],casters=[];
  let closed=false,actors,total,groups,surfaces,samples;
  function afterRender(){
    for(const mesh of hidden)if(!mesh.destroyed)mesh.visible=true;
    for(const mesh of casters)if(!mesh.destroyed)mesh.castShadow=true;
    hidden.length=casters.length=0;
  }
  function reset(){
    afterRender();
    actors=new WeakMap();
    total={...counter(),missing:0,unsupported:0,affectedFrames:0,hiddenTriangles:0,
      omittedShadowTriangles:0,peakHidden:0,peakShadowRemoved:0};
    groups=Object.fromEntries([...Object.keys(parts),'unclassified'].map(k=>[k,counter()]));
    surfaces=new Map();
    samples={gpu:[],sun:[]};
  }
  reset();
  function inspectActor(actor,p){
    if(!closed&&p.id==='evalin'&&p.model==='evalin'&&!p.background)actors.set(p,actor);
  }
  function beforeRender(view,terrainGroup,ready,rect,sample={}){
    if(closed)return;
    afterRender();
    const p=ready.find(p=>p.id==='evalin'&&p.model==='evalin'&&!p.background&&p.shown!==false);
    if(!p)return;
    const actor=actors.get(p);
    actors.delete(p);
    if(!actor){total.missing++;return;}
    let removed=0,omitted=0;
    function visit(mesh){
      if(!mesh.visible)return;
      for(const child of mesh.children||[])visit(child);
      const g=mesh.geometry,mask=mesh.renderPassMask;
      if(!g||!mesh.material||!mask)return;
      const label=mesh.label||'(utan etikett)',group=labels.get(label)??'unclassified';
      const n=(g.indexCount||g.indices?.length)/3;
      if(!Number.isInteger(n)||n<=0){total.unsupported++;return;}
      const colour=!!(mask&RenderPassBit.MATERIAL_PASS_MASK),shadow=!!(mask&RenderPassBit.SHADOW);
      if(!surfaces.has(label))surfaces.set(label,{...counter(),label,group});
      for(const record of [total,groups[group],surfaces.get(label)]){
        if(colour)record.current+=n;
        if(shadow)record.shadow+=n;
      }
      if(group==='unclassified')return;
      if(key===group){
        if(mesh.children?.length){total.unsupported++;return;}
        hidden.push(mesh);
        mesh.visible=false;
        if(colour)removed+=n;
        if(shadow)omitted+=n;
      }else if(key==='shadowOnly'&&shadow){
        if(!mesh.castShadow){total.unsupported++;return;}
        casters.push(mesh);
        mesh.castShadow=false;
        omitted+=n;
      }
    }
    try{visit(actor.node);}catch(error){afterRender();throw error;}
    if(total.current)capture(sample,samples);
    finishFrame(total);
    for(const group of Object.values(groups))finishFrame(group);
    for(const surface of surfaces.values())finishFrame(surface);
    if(removed||omitted)total.affectedFrames++;
    total.hiddenTriangles+=removed;
    total.omittedShadowTriangles+=omitted;
    total.peakHidden=Math.max(total.peakHidden,removed);
    total.peakShadowRemoved=Math.max(total.peakShadowRemoved,omitted);
    if(sample.triangles!=null)sample.triangles-=removed;
  }
  function stats(){
    const reason=total.missing?'K2 saknar koppling till Evalin':
      total.unsupported?'Okänd ritgeometri hos Evalin':
      !total.frames?'Evalin saknas i närbild':
      key!=='control'&&!total.affectedFrames?'Ingen berörd geometri':
      groups.unclassified.frames?'Oklassificerade ytor hos Evalin':null;
    return {key,...summary(total),visibleFrames:total.frames,applied:!reason,reason,
      unclassified:groups.unclassified.peakTriangles,
      surfaces:Array.from(surfaces.values(),summary),
      groups:Object.fromEntries(Object.entries(groups).map(([k,v])=>[k,summary(v)])),
      gpu:distribution(samples.gpu),sun:distribution(samples.sun)};
  }
  return {inspectActor,beforeRender,afterRender,reset,stats,destroy(){afterRender();closed=true;}};
}
