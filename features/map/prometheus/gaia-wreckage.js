import {Container3D} from '@pixi/3d';
import {axis,part,tint,chamfer,nail,iron,oxide,rim,soot} from './gaia-joinery.js';
import {oldOak,oldIron} from './gaia-max-material.js';
import {finish} from './pixi-surfaces.js';
import {wagon} from './gaia-wagon.js';
import {stream} from './gaia-max-paving.js';

// Local x/z of each foot and head, then head height, section width and
// twist. These are scenic timbers anchored in particular collapsed bays.
// A spar can be taller than the heap underneath it, even in a low cell.
const frames=new Map([
  ['2,2',[
    [-.59,.23,-.27,-.28,1.66,.196,.34],
    [.49,-.41,-.49,-.004,1.04,.156,.14],
    [-.59,-.13,.37,.09,.28,.099,.63]
  ]],
  ['0,4',[[.58,.27,-.24,.014,1.32,.21,.084],[-.27,.53,.26,.29,.51,.145,.12]]],
  ['-1,5',[[.45,.31,.06,-.12,1.97,.18,.27]]],
  ['-3,7',[[-.52,.04,.45,.17,.48,.165,.43],[-.19,-.55,.14,.56,.27,.12,.34]]],
  ['1,1',[[.31,.53,-.42,.09,2.52,.21,.31]]],
  ['6,2',[[-.49,.21,.33,-.28,1.32,.218,.14],[.52,.17,-.41,.03,.35,.17,.25]]],
  ['5,5',[[-.59,-.18,.5,.21,.39,.189,.15]]],
  ['2,7',[[-.44,.55,.13,.23,1.58,.216,.12],[.36,.55,-.37,.43,.65,.14,.51]]],
  ['3,8',[[-.58,.24,.05,-.16,2.22,.21,.024],[.27,.51,-.47,.29,.47,.136,.4]]],
  ['-1,9',[[.49,.14,-.38,-.24,.44,.155,.39]]]
]);
const which=cell=>cell.q+','+cell.r;
export function sectionHeight(cell){
  let h=Math.max(cell.height,cell.kind==='rubble'?.52:.88);
  for(const spar of frames.get(which(cell))||[])h=Math.max(h,spar[4]+spar[5]);
  return h;
}

const coal=[0x29221e,0x44332a,0x39322f,0x282425,0x372b24,0x241e1b].map(tint);
const core=[0x6a4830,0x8a5a38,0x926443,0x513524].map(tint);
const pale=tint(0x95816b),black=tint(0x100f10);
const pick=(colours,rng)=>colours[Math.floor(rng()*colours.length)];

// Hand-hewn beams. Separate strips form deep char checks and splinter
// into the broken end. End grain is lighter where the heartwood survived.
function beam(wood,metal,floor,rand,spec,braced,tier){
  const [x,z,u,v,height,width,roll]=spec;
  const start=[x,floor(x,z)+width*.28,z];
  const {at,length}=axis(start,[u,height,v],roll);
  const a=width*.51,b=width*.43;
  const full=tier==='max',simple=tier==='base';
  const edge=[],tones=[],n=full?Math.ceil(length/.106):simple?2:Math.ceil(length/.28);
  const body=pick(coal,rand);
  for(let j=0;j<8;j++){
    const [x,y]=chamfer[j],[m,p]=chamfer[(j+1)%8];
    const groove=.27+rand()*.45;
    const steps=j%2||simple?[0]:full?[0,.13,groove-.031,groove,groove+.037,.89]:[0,groove-.041,groove,groove+.041];
    for(const f of steps){
      const crack=f===groove;
      const scale=crack?.83:1;
      edge.push([(x+(m-x)*f)*scale,(y+(p-y)*f)*scale,crack?.21:.7+rand()*.57,
        length-width*(.09+rand()*.85),(j+f)*width*.5]);
      tones.push(crack?black:rand()<.52?body:pick(coal,rand));
    }
  }
  wood.sweep(n,edge.length,(t,j,s)=>{
    const [cx,cy,gain,tip,w]=edge[j];
    const d=t*(t===1?tip:length-Math.min(.25*length,width)*.90);
    const erode=1-.18*t**7*rand()+.026*Math.cos(14*d+cx*cy);
    const q=d+.15*width*(.5-rand())*Math.sin(t*Math.PI);
    return [...at(q,cx*a*erode,cy*b*erode),gain*(.66+.6*rand())*Math.min(1,.38+t*4),
      q,j===0&&s===1?4*width:w];
  },(i,j)=>i===n&&rand()<.27?pick(core,rand):tones[j],true,(i,j)=>i===0?black:j%3===0?soot:pick(core,rand));
  const splinters=full?11:simple?2:5;
  for(let k=0;k<splinters;k++){
    const x=(rand()-.5)*a*1.28,y=(rand()-.5)*b*1.32;
    const w=width*(.022+rand()*.071),end=length-rand()*width*.65;
    const dx=(rand()-.5)*.043,dy=(rand()-.5)*.03;
    wood.sweep(1,4,(t,j,s)=>{
      const r=w*(1-.89*t),l=(1-t)*(length-width*1.17)+end*t;
      return [...at(l,x+dx*t+Math.cos(6.283*s)*r,y+dy*t+Math.sin(6.283*s)*r),
        .59+.58*t,l,s*w*4];
    },pick(k<6?core:coal,rand));
  }
  // Old iron bindings, rivets and a raised edge on the strap.
  if(braced){
    const d=length*(.45+.23*rand());
    metal.sweep(5,8,(t,j,s,k)=>{
      const [x,y]=chamfer[j],size=[.97,1.08,1.096,1.082,1.068,.94][k];
      const l=d+(t-.5)*width*.47;
      return [...at(l,a*x*size,b*y*size),.64+.47*rand(),l,s*width*4];
    },(i,j)=>i===2?rim:j%3===0?oxide:iron,false);
    if(!simple)for(let i=0;i<4;i++){
      const x=Math.cos(i*Math.PI/2)*a,y=Math.sin(i*Math.PI/2)*b;
      nail(metal,at(d,x*1.05,y*1.05),at(d,x*1.21,y*1.21),width*.08);
    }
  }
  // Localised cinders and torn strips of dry wood scattered at the foot.
  const cinders=full?28:simple?0:8;
  for(let k=0;k<cinders;k++){
    const x0=x+(rand()-.5)*.66,z0=z+(rand()-.5)*.66;
    if(Math.hypot(x0,z0)>.79)continue;
    const d=.02+.17*rand()**3,w=.004+rand()*.02,angle=rand()*6.283;
    const xx=x0+Math.cos(angle)*d,zz=z0+Math.sin(angle)*d;
    const shard=axis([x0,floor(x0,z0),z0],[xx,floor(xx,zz)+w*.38,zz],angle);
    wood.sweep(1,5,(t,j,s)=>{
      const r=w*(.21+rand()*.85);
      return [...shard.at(t*shard.length,Math.cos(s*6.283)*r,Math.sin(s*6.283)*r),.65+rand()*.46,t*d,w*s*6];
    },k%9===1?pale:pick(k%4?coal:core,rand));
  }
}

export function wreckage(cell,soilHeight,tier='max'){
  const key=which(cell),spars=frames.get(key);
  if(!spars||cell.kind==='open')return;
  const floor=(x,z)=>soilHeight(x+cell.x,z+cell.z);
  const root=new Container3D(),wood=part(),metal=part();
  const rand=stream(cell.seed^0xcb46452);
  const oakFinish=tier==='max'?oldOak:tier==='3d'?finish(null,{name:'oak'}):null;
  const ironFinish=tier==='max'?oldIron:tier==='3d'?finish(null,{name:'iron',metallic:.67}):null;
  spars.forEach((s,i)=>beam(wood,metal,floor,rand,s,!i,tier));
  wood.mount(root,'GAIA MAX · charred beams',oakFinish);
  if(key==='2,2'){
    const oak=part();
    wagon(oak,metal,floor,rand,tier);
    oak.mount(root,'GAIA MAX · broken wheel',oakFinish);
  }
  metal.mount(root,'GAIA MAX · wrought iron',ironFinish,.67);
  return root;
}
