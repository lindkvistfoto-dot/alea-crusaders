// GAIA 125A. World coordinates are measured in hex radii. Project each
// textured plane with the same lens as Pixi, including the homogeneous W.
// No map pixels, tokens, light sources or unexplored areas are sampled.
export function planeMatrix(cam,origin,right,down){
  const {cw,ch,tx,tz,c,s,F,D,mid,k,ortho}=cam;
  function column([x,h,z],d){
    const u=x*tz-z*tx,v=x*tx+z*tz;
    const w=ortho?d:d+((mid*d-h)*s-v*c)/D;
    const scale=ortho?k:F/D;
    return [cw*.5*w+scale*u,ch*.5*w+scale*(s*v+((ortho?0:mid*d)-h)*c),0,w];
  }
  return [...column(right,0),...column(down,0),0,0,1,0,...column(origin,1)];
}

function layer(doc,width,height){
  const node=doc.createElement('canvas');
  node.width=width;node.height=height;
  node.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;max-width:none';
  return node;
}

// A deterministic rock cut. Jagged bedding planes, split faces, fissures
// and lichen are painted once. The second course has its own depth.
function rock(doc,seed,ledge){
  const tile=layer(doc,1024,96),ctx=tile.getContext('2d');
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function polygon(points,color){
    ctx.fillStyle=color;
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  }
  if(!ledge){ctx.fillStyle='#211d1a';ctx.fillRect(0,0,1024,96)}
  const level=(x,i)=>[0,12,35,67,103][i]+(i?Math.sin(x*.025+i)*5+Math.sin(x*.1)*2:0);
  for(let i=3;i>=0;i--){
    if(ledge&&i===0)continue;
    for(let x=-30;x<1024;){
      const size=12+rand()*(26+i*13),y=level(x,i)-rand()*6;
      const base=level(x+size,i+1)+rand()*6;
      if(ledge&&rand()<.38){x+=size;continue}
      const h=base-y,shade=20+rand()*19-i*3+(ledge?4:0);
      const color=n=>'hsl('+(i===0?36:31)+' '+(i===0?24:9)+'% '+(shade*n)+'%)';
      const a=[x,y+3],b=[x+size*.7,y-1],c=[x+size,y+h*.23],d=[x+size*.84,base],
        e=[x+3,base-3],f=[x-3,y+h*.48],g=[x+size*(.15+.45*rand()),y+h*.31];
      polygon([a,b,c,d,e,f],color(.68));
      polygon([a,b,c,g,f],color(1.34));
      polygon([g,c,d,e],color(.85));
      polygon([g,c,d],color(.49));
      polygon([a,g,f],color(1.08));
      polygon([a,b,[b[0]-5,b[1]+1.5],f],color(1.56));
      if(rand()<.6){
        const m=x+rand()*size;
        polygon([[m,y],[m+4,y+h*.4],[m-3,base],[m+2,y+h*.4]],'#15110e99');
      }
      x+=size;
    }
  }
  const data=ctx.getImageData(0,0,1024,96);
  for(let y=0;y<96;y++)for(let x=0;x<1024;x++){
    const j=(y*1024+x)*4;
    const grain=(rand()-.5)*34+5*Math.sin(x*.14+y*.7);
    const moss=y<5+rand()*9+6*Math.sin(x*.046)&&rand()>.21;
    for(let c=0;c<3;c++){
      const v=data.data[j+c];
      data.data[j+c]=((moss?[78,81,48][c]:v)+grain)*(1-.69*(y/96)**1.6);
    }
    if(ledge&&y>89+6*Math.sin(x*.12)+rand()*4)data.data[j+3]=0;
  }
  ctx.putImageData(data,0,0);
  return tile;
}

const textures=new WeakMap();
function strata(doc){
  if(!textures.has(doc))textures.set(doc,[rock(doc,125,false),rock(doc,372,true)]);
  return textures.get(doc);
}

function floor(doc){
  const el=doc.createElement('div');
  el.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;width:2048px;height:2048px;'+
    'background:radial-gradient(circle at 1px 1px,#e6bf805c 1.6px,transparent 2.2px),'+
    'linear-gradient(90deg,#c59e643d 1.35px,transparent 1.7px),linear-gradient(#c59e643d 1.35px,transparent 1.7px);'+
    'opacity:.72;background-size:32px 32px;mask-image:radial-gradient(closest-side,black 42%,transparent)';
  return el;
}

// Keep the detached decorative surface across tactical SVG replacements.
// At most one spare per viewport, with no reference to the old scene.
const spare=new WeakMap();
export function foundation(parent,before,{width,height}){
  if(!(width>0&&height>0&&Number.isFinite(+width + +height)))return;
  const cached=spare.get(parent);
  if(cached&&cached.width===width&&cached.height===height){
    spare.delete(parent);
    parent.insertBefore(cached.root,before);
    return cached;
  }
  // A lost canvas must not disable the tactical camera or picking.
  try{return createSurface(parent,before,width,height)}
  catch(error){console.warn('GAIA · kunde inte rita fundamentet',error)}
}
function createSurface(parent,before,width,height){
  const doc=parent.ownerDocument;
  const root=doc.createElement('div');
  root.setAttribute('aria-hidden','true');
  root.setAttribute('data-room-overlay','gaia');
  root.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden;'+
    'background:radial-gradient(ellipse at 48% 54%,#292827,#141619 63%,#090a0d)';
  const grid=floor(doc),shadow=doc.createElement('div');
  shadow.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;width:512px;height:512px;'+
    'background:#080606;box-shadow:0 0 42px 12px #bc76322e,8px 14px 26px 8px #000d,0 0 10px 4px #000';
  root.append(grid,shadow);
  const walls=[];
  for(const [i,tile] of strata(doc).entries()){
    for(let side=0;side<4;side++){
      const panel=layer(doc,tile.width,tile.height),ctx=panel.getContext('2d');
      const phase=(side*263)%tile.width;
      ctx.drawImage(tile,phase,0);ctx.drawImage(tile,phase-tile.width,0);
      root.append(panel);
      walls.push({panel,side,ledge:i});
    }
  }
  const haze=doc.createElement('div');
  haze.style.cssText='position:absolute;inset:0;background:linear-gradient(#101217d6,transparent 30%),'+
    'radial-gradient(ellipse,transparent 51%,#06060980)';
  root.append(haze);
  parent.insertBefore(root,before);
  function place(cam){
    if(!cam||!cam.r||!cam.cw||!cam.ch){root.hidden=true;return}
    root.hidden=false;
    const w=width/cam.r,h=height/cam.r,x=-cam.cx/cam.r,z=-cam.cy/cam.r;
    const depth=Math.min(2.4,Math.min(w,h)*.093);
    function project(node,origin,a,b){
      node.style.transform='matrix3d('+planeMatrix(cam,origin,a,b).join(',')+')';
    }
    const step=Math.max(2,Math.max(w,h)/24)/32;
    project(grid,[x+w/2-1024*step,-depth,z+h/2-1024*step],[step,0,0],[0,0,step]);
    project(shadow,[x,-depth,z],[w/512,0,0],[0,0,h/512]);
    // Cull the back of the solid at the camera position, including pans
    // where the eye is inside its footprint. Avoid near-singular matrices.
    const corners=[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
    for(const {panel,side,ledge} of walls){
      const [a,b]=corners[side],[u,v]=corners[(side+1)%4];
      const nx=Math.sign(v-b),nz=Math.sign(a-u);
      const facing=cam.c*(nx*cam.tx+nz*cam.tz)-(cam.ortho?0:(a*nx+b*nz)/cam.D);
      panel.hidden=facing<.0001;
      if(panel.hidden)continue;
      const offset=ledge*depth*.054;
      panel.style.opacity=String(Math.min(1,facing*25));
      project(panel,[a+nx*offset,0,b+nz*offset],[(u-a)/1024,0,(v-b)/1024],[0,-depth/96,0]);
    }
  }
  const surface={width,height,root,place,remove(){
    root.remove();
    spare.set(parent,surface);
  }};
  return surface;
}
