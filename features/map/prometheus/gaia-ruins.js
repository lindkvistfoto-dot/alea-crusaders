import {Container3D,Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {finish} from './pixi-surfaces.js';
import {ruinStone} from './gaia-ruin-finish.js';

// One immutable local mesh per finish. A neighbour is a *visible* connected
// section supplied by the caller. Never inspect a board or collision map here.
const half=Math.sqrt(3)/2,turn=Math.PI/3;
const reach=(x,z)=>Math.max(Math.abs(x),Math.abs(x)*.5+Math.abs(z)*half);
const linear=rgb=>[16,8,0].map(shift=>((rgb>>shift&255)/255)**2.2);
const granite=[0x857965,0x6a6560,0x83786c,0x706456,0x645e52,0x92816d,0x68675f,0x7d725e,0x514b44].map(linear);
const soil=[0x4d4235,0x3f3930,0x554838,0x605141].map(linear);
const plants=[0x505432,0x758047,0x676633,0x7e7540,0x98945b,0x556338].map(linear);
const char=[0x291e1a,0x412c21,0x372a21,0x574032,0x261e1b].map(linear);
const ash=linear(0x191510),splinter=linear(0x8e613b),lime=linear(0x49453d);

export function ruinBatch(){
  const positions=[],indices=[],normals=[],colors=[];
  function face(points,tint,value=1){
    const [[x,y,z],[a,b,c],[d,e,f]]=points;
    const nx=(b-y)*(f-z)-(c-z)*(e-y),ny=(c-z)*(d-x)-(a-x)*(f-z),nz=(a-x)*(e-y)-(b-y)*(d-x);
    const length=Math.hypot(nx,ny,nz);
    if(!(length>1e-10))return;
    const start=positions.length/3;
    for(const [x,y,z,light=1] of points){
      const gain=value*light;
      positions.push(x,y,z);
      normals.push(nx/length,ny/length,nz/length);
      colors.push(tint[0]*gain,tint[1]*gain,tint[2]*gain,1);
    }
    for(let i=2;i<points.length;i++)indices.push(start,start+i-1,start+i);
  }
  function belt(low,high,tint,gain=1){
    for(let i=0;i<low.length;i++){
      const j=(i+1)%low.length;
      face([low[i],high[i],high[j],low[j]],tint,gain);
    }
  }
  function emit(root,seed,wood=false,finishOverride){
    if(!indices.length)return;
    const geometry=new Geometry3D({dynamic:true,positions:new Float32Array(positions),normals:new Float32Array(normals),
      colors:new Float32Array(colors),indices:positions.length/3>65535?new Uint32Array(indices):new Uint16Array(indices),
      interleave:false,quantizeNormals:false});
    const material=finishOverride?.material()??new Material3D({roughness:wood?.83:.89,metallic:0,vertexColors:true,
      extraBits:[wood?finish(null,{name:'oak'}):ruinStone]});
    if(!wood&&!finishOverride)material.data.ruinPhase=(seed>>>0)%997/997;
    const mesh=root.addChild(new Mesh3D({geometry,material,castShadow:true,receiveShadow:true}));
    mesh.label=finishOverride?.label??(wood?'gaia/charred-oak':'gaia/masonry');
  }
  return {face,belt,emit};
}

function randomStream(seed){
  let state=seed>>>0;
  return ()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  };
}

export function ruins(cell,decorate){
  const root=new Container3D(),stone=ruinBatch(),wood=ruinBatch();
  const difficult=cell.kind==='difficult',rubble=cell.kind==='rubble';
  const ceiling=difficult?.085:rubble?.415:3.5;
  const h=Number.isFinite(cell.height)?Math.min(cell.height,ceiling):Math.min(1.45,ceiling);
  if(h<=0)return root;
  const seed=(cell.seed|0)^Math.imul(cell.q,73856093)^Math.imul(cell.r,19349663);
  const rand=randomStream(seed),between=(a,b)=>a+(b-a)*rand();
  const pick=list=>list[Math.floor(rand()*list.length)];
  // A separate deterministic stream lets detailing change freely without
  // moving a joint, footing or wall between quality settings.
  const detail=typeof decorate==='function'?decorate({point,stone,h,rand:randomStream(seed^0xa91152)}):null;
  // The footprint is the intersection of six half-planes, not a circle.
  // Limit the tips of individual blades and timber splinters as well.
  function point(x,y,z,gain=1){
    const k=half/Math.max(half,reach(x,z));
    return [x*k,Math.min(h,Math.max(detail?-.095:0,y)),z*k,gain];
  }
  function frame(theta,x=0,z=0){
    const c=Math.cos(theta),s=Math.sin(theta);
    return (u,y,v,light)=>point(x+c*u-s*v,y,z+s*u+c*v,light);
  }

  // Flat or tumbled fieldstones. The facets rise out of a dark skirt. A
  // shared crown breaks up the radial outline without a high-poly sphere.
  function rock(x,y,z,w,d,t,colour,angle,light=1,n=6){
    const at=frame(angle,x,z),bottom=[],shoulder=[];
    for(let i=0;i<n;i++){
      const a=(i+rand()*.35)*2*Math.PI/n;
      const u=Math.cos(a)*w*between(.76,1),v=Math.sin(a)*d*between(.77,1);
      const lean=between(.52,.92);
      bottom.push(at(u,detail?y-.08:y,v,.51));
      shoulder.push(at(u*lean,y+t*between(.42,.93),v*lean,between(.78,1.08)));
    }
    stone.belt(bottom,shoulder,colour,light);
    const top=at(w*.09,y+t,-d*.06,1.08);
    for(let i=0;i<n;i++)stone.face([shoulder[(i+1)%n],shoulder[i],top],colour,light);
  }

  // Irregular chamfers and individually chipped corners in both courses.
  function block(at,left,right,y,dy,depth,v,cap,first,last){
    const w=right-left;
    const bevel=Math.min(w*.155,dy*.18,depth*.21)*between(.54,1);
    const cut=()=>between(.45,1.8)*bevel;
    const section=[[left+cut(),-depth],[right-cut(),-depth],[right,-depth+cut()],[right,depth-cut()],
      [right-cut(),depth],[left+cut(),depth],[left,depth-cut()],[left,-depth+cut()]];
    const bottom=[],foot=[],side=[],crown=[];
    const shade=Math.min(1,.57+y*1.6)*between(.83,1.08);
    const yTop=y+dy,colour=pick(granite);
    const notch=cap||rand()<.4?Math.floor(rand()*8):-1;
    const cant=between(-.026,.026),fall=cap?between(.13,.41):between(.015,.07);
    for(const [i,[u,z]] of section.entries()){
      const a=u<(left+right)*.5?1:-1,b=z<0?1:-1;
      const bite=bevel*(i===notch?2.45:between(.63,1.26));
      const lip=dy*(fall*(.9*Math.abs(u-left)/w+.1*rand())+(i===notch?.12:0));
      const drift=cant*(2*(u-left)/w-1);
      bottom.push(at(u+a*bevel*.53,y,v+z+drift+b*bevel*.53,.49));
      foot.push(at(u,y+bevel*.72,v+z+drift,.83));
      side.push(at(u,yTop-bite-lip,v+z+drift+rand()*.015,between(.85,1.08)));
      crown.push(at(u+a*bite*.56,yTop-lip,v+z+drift+b*bite*.71,between(.84,1.14)));
    }
    if(detail)return detail.block({bottom,foot,side,crown,colour,shade,cap,dy,w,first,last});
    stone.face(bottom,colour,.48*shade);
    stone.belt(bottom,foot,colour,shade*.75);
    stone.belt(foot,side,colour,shade);
    stone.belt(side,crown,colour,shade*1.07);
    stone.face(crown.reverse(),colour,shade);
  }

  // Ivy follows a broken course down the face and splits into two trails.
  // Build folded opaque leaflets so both the silhouette and its shadow turn.
  function ivy(at,u,y,v,length){
    const sign=Math.sign(v),twist=rand()*6.28;
    for(const fork of [-1,1]){
      const n=Math.max(5,Math.round(length*25*(fork===1?1:.64)));
      const path=(t,dx,dy,out,shade)=>at(
        u+fork*(.093*t+.031*Math.sin(t*5+twist))+dx,y-t*length+dy,
        v+sign*(.025+.021*Math.sin(t*8+twist)+out),shade);
      for(let i=0;i<n;i++){
        const a=i/n,b=(i+1)/n;
        const side=i%2?1:-1,w=between(.022,.048)*(1-.53*a),colour=pick(plants);
        if(detail)continue; // keep the same random stream for the next course
        stone.face([path(a,0,0,0,.7),path(b,0,0,0,.7),path(b,.008,0,0,.7)],plants[0]);
        const start=path(a,0,0,0,.45),tip=path(a,w*side,-w*1.53,w*1.33,1.1);
        const a1=path(a,-w*.46*side,-w*.78,w*.6,.8),a2=path(a,w*1.28*side,-w*.14,w*.49,.92);
        for(const leaf of [[start,a1,tip],[start,tip,a2]]){
          stone.face(leaf,colour);stone.face(leaf.reverse(),colour,.82);
        }
      }
    }
  }

  // At a connected edge the recessed footing always spans +/- 15 cm and
  // touches the exact apothem. A stepped, eroded skyline rises above it.
  function wall(at,start,end,height){
    const rows=Math.max(1,Math.round(height/between(.18,.25)));
    const full=end-start,peak=rand()<.5?between(.02,.31):between(.69,.98),shrink=between(.52,.86);
    const breakL=start===-half?between(.49,.82):between(.06,.32);
    const breakR=end===half?between(.49,.82):between(.06,.32);
    const trim=(t,delay)=>Math.max(0,(t-delay)/(1-delay))**.81*between(.73,1.1);
    const trails=[],courses=[];
    if(detail){
      const foundation=(y,g)=>[at(start,y,-.15,g),at(end,y,-.15,g),at(end,y,.15,g),at(start,y,.15,g)];
      stone.belt(foundation(-.095,.3),foundation(.01,.56),lime);
    }
    let y=0,left=start,right=end;
    for(let row=0;row<rows;row++){
      const cap=row===rows-1,dy=(height-y)/(rows-row)*(cap?1:between(.85,1.12));
      const erosion=shrink*full;
      left=Math.max(left,start+erosion*trim(row/rows,breakL)*peak);
      right=Math.min(right,end-erosion*trim(row/rows,breakR)*(1-peak));
      if(detail)courses.push({left,right,y,dy});
      // Recess mortar from broken ends so the chipped stone remains visible.
      const inset=detail?Math.min(.076,(right-left)*.21):0;
      const l=left+inset,r=right-inset,d=detail?.117:.15;
      const ring=(y,light)=>[at(l,y,-d,light),at(r,y,-d,light),at(r,y,d,light),at(l,y,d,light)];
      const fill=detail?(cap?.14:1.021):(cap?.32:1);
      const bed=ring(y,.61),mortar=ring(y+dy*fill,.85);
      stone.belt(bed,mortar,lime,detail?.49:.85);
      stone.face(mortar.reverse(),lime,.83);
      let cursor=left;
      while(cursor<right-.001){
        const width=cursor===left&&row%2?between(.18,.30):between(.30,.57);
        const stop=right-cursor-width<.18?right:cursor+width;
        const top=cap&&cursor!==left?dy*between(.47,1):dy;
        const joint=Math.min(.006,(stop-cursor)*.06);
        block(at,cursor+joint,stop-joint,y+dy*.018,top*.968,between(.178,.23),between(-.015,.015),cap,
          cursor===left,stop===right);
        cursor=stop;
      }
      y+=dy;
      if(row>=1&&y>.37&&full>1)trails.push([between(left+.04,right-.04),y-dy*.27]);
    }
    if(detail&&height>.21)detail.grow(at,courses);
    if(trails.length&&rand()<.89){
      const [x,t]=pick(trails),sign=rand()>.5?1:-1;
      ivy(at,x,t,.221*sign,Math.min(t*.82,between(.31,.77)));
      if(rand()<.74)ivy(at,x*.7,t,-.221*sign,Math.min(t*.9,between(.24,.56)));
    }
  }

  // Carbonised timbers have a fractured end, longitudinal fissures and a
  // thin exposed strip of heartwood rather than a clean rectangular end.
  function timber(at,u,v,length,width,rise){
    const side=width/2,start=[],end=[];
    const cut=[[-1,-.8],[-.7,-1],[.8,-1],[1,-.6],[1,.8],[.72,1],[-.83,1],[-1,.72]];
    const thickness=side/Math.hypot(length,rise);
    const pos=(k,y,z,gain)=>at(u+k*length-y*thickness*rise,(1+y)*thickness*length+k*rise,v+z*side,gain);
    for(const [y,z] of cut){
      start.push(pos(0,y,z,.54+.23*y));
      end.push(pos(between(.84,1),y,z,.89+.18*y));
    }
    // Rings are in the Y/Z plane, facing +X.
    wood.face([...start].reverse(),ash);
    wood.belt(end,start,pick(char));
    const centre=pos(.81,0,0);
    for(let i=0;i<8;i++)wood.face([end[i],end[(i+1)%8],centre],rand()<.4?splinter:pick(char));
    for(let i=0;i<6;i++){
      const z=between(-.55,.55),len=between(.26,.86);
      wood.face([pos(.035,1.01,z-.03),pos(.035,1.01,z+.05),pos(len,1.01,z)],i===0?splinter:ash);
    }
  }

  // Folded, double-sided blades. Dark roots sit in the scree, with only
  // the exposed tips catching full light. No alpha cards or billboard pass.
  function tuft(x,z,size){
    const tint=pick(plants);
    for(let i=0;i<9;i++){
      const blade=frame(rand()*2*Math.PI,x,z);
      const l=size*between(.55,1),tip=blade(l*.73,l*between(.49,1),0,1.45);
      const b=blade(0,0,0,.29),a=blade(l*.29,l*.47,-l*.072,.81),c=blade(l*.3,l*.41,l*.054,.75);
      stone.face([b,a,tip],tint);stone.face([tip,a,b],tint);
      stone.face([b,tip,c],tint);stone.face([c,tip,b],tint);
    }
  }

  const links=[];
  for(let i=0;i<6;i++)if(cell.neighbors&(1<<i))links.push(i);
  const through=links.filter(i=>i<3&&links.includes(i+3));
  const main=through.length?pick(through):links.length?pick(links):null;
  const angle=main===null?Math.PI*rand():main*turn,align=frame(angle);
  const flat=difficult||h<.13;
  if(!flat){
    const start=through.length?-half:-between(.45,.73),end=links.length?half:between(.5,.71);
    wall(align,start,end,h);
    // Keep dense clusters from turning into six identical radial towers.
    let branch=0;
    for(const side of links){
      if(side===main||side===main+3)continue;
      const top=h*(branch++===0?between(.48,.88):between(.14,.37));
      wall(frame(side*turn),.102,half,Math.max(Math.min(.13,h),top));
    }
    if(!links.length&&rand()<.64){
      const [x,,z]=align(start+.2,0,0);
      wall(frame(angle+(rand()<.5?1:-1)*Math.PI*.5,x,z),.07,.59,h*between(.3,.86));
    }
    if(rand()<.74){
      const sign=rand()<.5?-1:1;
      const [x,,z]=align(0,0,sign*.397);
      timber(frame(angle+between(-.43,.43),x,z),-.53,0,between(.67,1.18),between(.103,.166),Math.min(h*.4,between(.02,.25)));
      if(!rubble&&rand()<.51)timber(align,-.24,-sign*.25,between(.09,.36),.138,h*between(.38,.92));
    }
  }
  // Earth and debris trail off unevenly into the original raster. Avoid
  // tracing the hex perimeter, especially where an open lane runs alongside.
  for(let i=0;i<(difficult?2:6);i++){
    const [x,,z]=align(between(-.41,.4),0,between(-.27,.28));
    rock(x,0,z,between(.27,.44),between(.16,.36),Math.min(.036,h*.11)*between(.62,1),pick(soil),angle+rand(),.79,11);
  }
  const scatter=difficult?32:rubble?65:53;
  for(let i=0;i<scatter;i++){
    const theta=i*2.39996323+angle;
    const radius=between(.14,.81),x=radius*Math.cos(theta),z=radius*Math.sin(theta);
    const s=Math.min(half-reach(x,z)-.003,.026+(difficult?.14:.19)*rand()**2);
    if(s<.015)continue;
    rock(x,0,z,s,s*between(.47,.95),Math.min(h*.96,s*between(.59,1.24)),pick(granite),theta+rand()*2,.86);
  }
  for(let i=0;i<(difficult?4:8);i++){
    const theta=rand()*Math.PI*2,r=between(.32,.77);
    const x=r*Math.cos(theta),z=r*Math.sin(theta);
    tuft(x,z,Math.min(h*.89,between(.135,.283)));
    if(!difficult)rock(x,0,z,.113,.087,Math.min(.084,h*.4),pick(plants),theta,.68);
  }
  // Keep the timber draws in the shared random stream above to preserve
  // the scree. MAX supplies its own beams and needs no legacy oak mesh.
  if(detail)detail.emit(root);
  else{
    stone.emit(root,seed);
    wood.emit(root,seed,true);
  }
  return root;
}
