import {villagePlanes,villageMeshes,villageVisibility} from './gaia-frustum.js';
import {sectionHeight,wreckage} from './gaia-wreckage.js';
import {soilHeight} from './gaia-max-ground.js';
import {Container3D} from '@pixi/3d';
import {maxSurface,maxSection,sharedTerrain} from './gaia-max.js';
import {walkingSurface} from './gaia-max-contact.js';
import {ground} from './gaia-ground.js';
import {bedrock} from './gaia-bedrock.js';
import {ruins} from './gaia-ruins.js';
import {masonry,doorway,leaf,furnishing} from './room-mesh.js';
import {sceneryProfile} from './scenery-quality.js';

const defaults={
  table:[1.55,.86,.75],chair:[.5,.51,.98],chest:[.85,.56,.67],crate:[.64,.64,.72],
  barrel:[.61,.61,.8],column:[.71,.71,2.34],bed:[.96,1.88,.86]
};
const dimension=(value,r,fallback)=>value>0&&Number.isFinite(value/r)?value/r:fallback;
const valid=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);
const dispose=node=>node.destroy({children:true,geometry:true,material:true});

// Only the secondary lens chooses an object detail tier by actor distance.
// Full-height architecture and the board's culling never depend on a pose.
function principals({r,coin},items){
  const actors=[];
  for(const p of items){
    if(p.shown===false&&!(coin&&p.target&&p.kind==='down'))continue;
    actors.push({x:(p.x+(p.dx||0))/r,z:(p.y+(p.dy||0))/r});
  }
  return actors;
}

function span(edge,r){
  if(!valid(edge?.a)||!valid(edge.b))return;
  const [x,z]=edge.a,dx=edge.b[0]-x,dz=edge.b[1]-z;
  const w=Math.hypot(dx,dz)/r;
  if(w>.04&&w<1e4)return {x:x/r,z:z/r,w,angle:Math.atan2(dz,dx)};
}

// The source already removed secret, unexplored and hidden features and cut
// wall segments at authorised door openings. Never consult the campaign here.
function assemble(room,r,add,terrain,objects,model,reference158){
  let surface;
  if(room.village){
    const {cells,floor}=room.village;
    const sections=[];
    // Both tiers affect the baked ground occlusion. The old flat variant
    // is reserved for the GAIA 140 reference in the comparison page.
    const prefix=terrain?'village-'+(floor?terrain:'painted')+'-'+objects+'-':'village-';
    for(const cell of cells){
      if(cell.kind==='open')continue;
      const section=add(prefix+cell.kind+'-'+cell.seed+'-'+cell.neighbors,cell.x,cell.z,0,
        Math.sqrt(3),terrain&&floor?sectionHeight(cell):cell.height,2,tier=>{
          if(!terrain)return ruins(cell);
          if(tier!==objects){
            // The same terrain growth stays on the bay at both levels.
            // Build only the low-detail architecture, outside the board cache.
            const wall=maxSection(cell,false,terrain,tier);
            const timber=floor&&wreckage(cell,soilHeight,tier);
            if(timber)wall.addChild(timber);
            return wall;
          }
          const build=()=>maxSection(cell,floor,terrain,objects);
          return floor?sharedTerrain(model,cell,build,prefix):build();
        });
      if(terrain&&section)sections.push({cell,node:section.contact??section.node});
    }
    // Exploration retains the painted map. In combat, the controls and
    // movement indicators stay on the original interactive SVG above it.
    if(floor){
      const base=add(prefix+'ground',7.5,7.5,0,15,.03,15,()=>{
        const center=new Container3D();
        const build=()=>maxSurface(cells,sections,terrain,reference158);
        const mesh=terrain?sharedTerrain(model,cells,build,reference158?prefix+'reference':prefix):ground(cells);
        mesh.addChild(bedrock(cells));
        mesh.position.set(-7.5,0,-7.5);
        center.addChild(mesh);
        return center;
      },true);
      if(terrain)surface=walkingSurface(base.node.children[0].children[0]);
    }
  }
  // Keep the frame and both rotating leaves on one sill regardless of swing.
  const level=(x,z)=>surface?.(x,z)??0;
  for(const wall of room.walls||[]){
    const data=span(wall,r);
    if(!data)continue;
    const {x,z,w,angle}=data,wood=wall.material==='wood';
    const d=dimension(wall.thickness,r,wood?.18:.34);
    const h=dimension(wall.height,r,wood?2.08:2.33);
    // Use short bays so off-screen masonry can still be culled.
    const n=Math.ceil(w/2.95),length=w/n;
    for(let i=0;i<n;i++){
      const centre=(i+.5)*length;
      const px=x+Math.cos(angle)*centre,pz=z+Math.sin(angle)*centre;
      const seed=Math.abs(Math.floor(px*19+pz*57))%7;
      add(wood?'plank':'stone',px,pz,angle,length,h,d,tier=>masonry(length,h,d,wood,seed,tier),false,level(px,pz));
    }
  }
  for(const door of room.doors||[]){
    const data=span(door,r);
    if(!data||data.w<.15)continue;
    const {x,z,w,angle}=data,h=dimension(door.height,r,1.99);
    const material=door.material==='iron'||door.material==='stone'?door.material:'oak';
    const dx=Math.cos(angle),dz=Math.sin(angle),post=Math.min(.135,w*.085);
    const swing=door.open?(Number.isFinite(door.swing)?door.swing:Math.PI/2):0;
    const width=(w-2*post)/(door.double?2:1);
    const mx=x+dx*w/2,mz=z+dz*w/2,sill=level(mx,mz);
    // Keep the frame's hysteresis when opening replaces the rotating panels.
    const jamb=add('jamb',mx,mz,angle,w,h,.235,tier=>doorway(w,h,.235,tier),false,sill);
    for(const side of door.double?[1,-1]:[1]){
      const heading=angle+(side<0?Math.PI:0)+side*swing;
      const along=side<0?w-post:post;
      const px=x+dx*along+Math.cos(heading)*width/2;
      const pz=z+dz*along+Math.sin(heading)*width/2;
      add('leaf-'+material,px,pz,heading,width,h,.15,tier=>{
        const pivot=new Container3D(),panel=leaf(width,h-.08,material,tier);
        panel.position.set(-width*.5,.035,0);
        pivot.addChild(panel);
        return pivot;
      },false,sill,jamb?.lod?.focus);
    }
  }
  for(const prop of room.props||[]){
    if(!prop||!Object.hasOwn(defaults,prop.kind)||!Number.isFinite(prop.x+prop.y))continue;
    const [width,depth,h]=defaults[prop.kind],kind=prop.kind;
    const w=dimension(prop.width,r,width),d=dimension(prop.depth,r,depth);
    const high=kind==='barrel'?Math.min(w,d)*1.25+.04:kind==='chest'?Math.min(.82,d*.82)+.21:h;
    const angle=Number.isFinite(prop.angle)?prop.angle:0;
    add(kind,prop.x/r,prop.y/r,angle,w,high,d,tier=>furnishing(kind,w,d,tier),false,level(prop.x/r,prop.y/r));
  }
  return surface;
}

// Include shadow casters just outside the image. Compare in homogeneous
// coordinates so a wall crossing the portrait horizon is not discarded.
function inView(part,cam,x,z,radius){
  if(!(cam.cw>0&&cam.ch>0&&Number.isFinite(cam.mid)))return true;
  const u=x*cam.tz-z*cam.tx,v=x*cam.tx+z*cam.tz,mid=cam.mid-part.node.position.y-part.height*.5;
  const d=cam.ortho?1:cam.D+mid*cam.s-v*cam.c;
  const unit=cam.ortho?cam.k:cam.F;
  const radius3=Math.hypot(radius,part.height*.5)+2.5;
  if(!cam.ortho&&d+radius3<0)return false;
  const maxDepth=cam.ortho?1:d+radius3;
  return Math.abs(u)<=cam.cw*.5*maxDepth/unit+radius3&&
    Math.abs(v*cam.s+mid*cam.c)<=cam.ch*.5*maxDepth/unit+radius3;
}

// One hex centre to the next is sqrt(3) radii. Follow the closest principal,
// never a background extra or camera yaw. A half-hex dead band prevents a
// leaning actor from repeatedly toggling the architecture at the boundary.
function objectDetail({focus,far,near},actors,cx,cz){
  const {x,z}=focus;
  let distance=Infinity;
  for(const a of actors)distance=Math.min(distance,(x-a.x)**2+(z-a.z)**2);
  if(!actors.length)distance=(x-cx)**2+(z-cz)**2;
  const threshold=focus.distant===undefined?3:focus.distant?2.75:3.25;
  const distant=distance>3*threshold*threshold;
  focus.distant=distant;
  if(distant===far.visible)return;
  for(const child of near)child.visible=!distant;
  far.visible=distant;
}

export function villageTiers(profile,scenery){
  const resolved=typeof profile==='object'?sceneryProfile(profile,scenery):null;
  const tier=resolved?.objectTier??'max';
  const objects=profile?.camera2&&!scenery?.objects&&tier==='max'?'3d':tier;
  return {objects,terrain:resolved?.terrainTier};
}

// Same construction order and lighting as the synchronous path. The detached
// far variant must never enter the contact bake for its high-detail sibling.
export function buildVillage(village,terrain,objects,withFar){
  const parts=new Map();
  assemble({village},1,(kind,x,z,angle,w,h,d,build,base)=>{
    const node=build(objects);
    const far=withFar&&!base&&objects!=='base'?build('base'):undefined;
    const part={node,far};
    parts.set([kind,x,z].join('/'),part);
    return part;
  },terrain,objects);
  return parts;
}

export function roomGeometry(view,profile=false,model,batch){
  let group,room,radius,surface,closed=false,terrainChoice,objectChoice;
  let previous;
  let pieces=new Map();
  const blades=[],reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  function rebuild(next,r,scenery){
    previous=undefined;
    // Restore castShadow before contactShade samples any retained walls.
    for(const part of pieces.values())if(part.chunks)villageVisibility(part.chunks);
    const {objects,terrain:selected}=villageTiers(profile,scenery);
    const terrain=next?.village?.max===false?null:selected??((next?.village?.max??profile)?'max':null);
    const keep=new Map();
    function add(kind,x,z,angle,w,h,d,build,base=false,y=0,focus){
      const key=[objects,kind,x,z,angle,w,h,d].join('/');
      if(keep.has(key))return keep.get(key);
      let part=pieces.get(key);
      if(!part){
        const prepared=kind.startsWith('village-')&&batch?.take([kind,x,z].join('/'));
        const node=prepared?.node??build(objects);
        node.position.set(x,y,z);
        // Positive map angles turn clockwise in X/Z, the inverse of Pixi yaw.
        node.rotation.y=-angle;
        group??=view.root.addChild(new Container3D());
        if(base)group.addChildAt(node,0);else group.addChild(node);
        part={node,x,z,ruin:!base&&kind.startsWith('village-'),
          height:h,reach:Math.hypot(w/2,d/2)+.08};
        if(profile?.camera2&&objects!=='base'&&!base&&(!part.ruin||terrain)){
          // Both variants inherit the same origin, swing, scale, culling and
          // lifetime. Bake the floor against the original section exactly once.
          const children=node.children.slice();
          const near=children.filter(child=>child.label!=='GAIA MAX · undergrowth');
          const far=node.addChild(prepared?.far??build('base'));
          far.visible=false;
          part.lod={near,far,focus:focus??{x,z}};
          if(part.ruin)part.contact={children};
        }
        if(terrain&&(part.ruin||base))part.chunks=villageMeshes(node,base,profile);
      }
      part.node.position.y=y;
      keep.set(key,part);
      return part;
    }
    surface=next?assemble(next,r,add,terrain,objects,model,profile?.reference158):undefined;
    for(const [key,part] of pieces)if(!keep.has(key))dispose(part.node);
    pieces=keep;room=next;radius=r;
    blades.length=0;
    if(surface&&terrain!=='base'){
      const collect=node=>{
        if(node.label==='GAIA MAX · undergrowth')blades.push(node.material);
        else if(!node.geometry)for(const child of node.children)collect(child);
      };
      for(const {node} of pieces.values())collect(node);
    }
    if(!pieces.size&&group){dispose(group);group=null;}
  }
  // Build once before posing even on the first frame. Visibility still
  // depends on the actors which actually finished loading for this draw.
  function prepare({r,cam,room:source,disableFooting,scenery}){
    if(closed)return;
    const next=cam&&Number.isFinite(r)&&r>0?source:null;
    if(next?.village&&batch?.pendingTier)scenery=batch.pendingTier;
    if(next!==room||radius!==r||scenery?.terrain!==terrainChoice||scenery?.objects!==objectChoice){
      rebuild(next,r,scenery);
      terrainChoice=scenery?.terrain;objectChoice=scenery?.objects;
    }
    if(!disableFooting)return surface;
  }
  function update(rect,items=[]){
    if(closed)return;
    rect.roomBounds=undefined;
    rect.gaiaShadowTime=undefined;
    const {r,cx,cy,cam}=rect;
    prepare(rect);
    if(!group)return;
    // Record the clock actually sent to the shadow casters. A village
    // without animated blades or with reduced motion can be truly static.
    rect.gaiaShadowTime=blades.length?(rect.gaiaTime??(reduced?.matches?0:performance.now()*.001)):0;
    for(const m of blades)m.data.gaiaSeconds=rect.gaiaShadowTime;
    const lens=[cx,cy,cam.cw,cam.ch,cam.ortho,cam.tx,cam.tz,cam.c,cam.s,cam.D,cam.mid,cam.k,cam.F,cam.fov,
      rect.w,rect.h,rect.width,rect.height,rect.timeOfDay,!!rect.principals];
    const actors=profile?.camera2?principals(rect,items):null;
    if(previous&&lens.every((v,i)=>previous.lens[i]===v)&&
       (!actors||actors.length===previous.actors.length&&actors.every(({x,z},i)=>
         x===previous.actors[i].x&&z===previous.actors[i].z))){
      rect.roomBounds=previous.bounds;
      return;
    }
    const planes=room.village&&villagePlanes(rect,profile);
    group.position.set(-cx/r,0,-cy/r);
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity,high=0;
    for(const part of pieces.values()){
      const {x,z,node,reach}=part;
      node.visible=inView(part,cam,x-cx/r,z-cy/r,reach);
      if(!node.visible)continue;
      if(part.lod)objectDetail(part.lod,actors,cx/r,cy/r);
      if(part.chunks)villageVisibility(part.chunks,planes,(part.ruin?x:0)-cx/r,(part.ruin?z:0)-cy/r,1);
      left=Math.min(left,x-reach);top=Math.min(top,z-reach);
      right=Math.max(right,x+reach);bottom=Math.max(bottom,z+reach);
      high=Math.max(high,node.position.y+part.height);
    }
    if(high)rect.roomBounds={left,top,right,bottom,high};
    previous={lens,actors,bounds:rect.roomBounds};
  }
  function destroy(){
    if(closed)return;
    closed=true;
    if(group)dispose(group);
    pieces.clear();blades.length=0;group=room=previous=surface=null;
  }
  return {prepare,update,destroy,get terrainGroup(){return group;}};
}
