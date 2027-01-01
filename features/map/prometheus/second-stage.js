import {Container,ImageSource,Mesh,MeshGeometry,Sprite,Texture} from 'pixi.js';
import {environment} from './pixi-environment.js';
import {tileSource} from './tile-source.js';
import {stageTexture} from './texture-trace.js';
import {underpaint} from './second-landscape.js';

const cols=24,rows=30;
function floorMesh(){
  const positions=new Float32Array((cols+1)*(rows+1)*2);
  const indices=new Uint32Array(cols*rows*6);
  for(let i=0,y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const a=y*(cols+1)+x,b=a+cols+1;
    indices.set([a,a+1,b,b,a+1,b+1],i);i+=6;
  }
  return new MeshGeometry({positions,indices});
}

// Inverse camera rays at y=0, in map units. Densify rows at the horizon,
// where the floor is foreshortened. The far edge hides under the skyline.
export function floorRays(geometry,cam){
  const {s,c,cw,ch,D,F,tx,tz,mid,cx,cy,r}=cam;
  const {positions,uvs}=geometry;
  // The lens can look straight down onto the seal. Starting the grid
  // near a distant off-screen horizon would waste most perspective rows.
  const start=Math.max(0,.5-s/c*F/ch+.1);
  for(let j=0,i=0;j<=rows;j++){
    const t=j/rows,y=start+(1-start)*t*(.33+.67*t);
    const h=(y-.5)*ch/F;
    const v=(h*(D+mid*s)-mid*c)/(s+h*c);
    const length=cw*(D+mid*s-v*c)/F;
    for(let k=0;k<=cols;k++){
      const x=k/cols,u=(x-.5)*length;
      positions[i]=x;positions[i+1]=y;
      uvs[i]=(cx/r+v*tx+u*tz)/4;
      uvs[i+1]=(cy/r+v*tz-u*tx)/4;
      i+=2;
    }
  }
  geometry.getBuffer('aPosition').update();
  geometry.getBuffer('aUV').update();
}

function material(mesh,resource,tile,getMark){
  if(mesh.texture===Texture.WHITE){
    const source=new ImageSource({resource,autoGenerateMipmaps:tile});
    source.style.addressModeU='repeat';
    if(tile){source.style.addressModeV='repeat';source.mipmapFilter='linear';}
    mesh.texture=new Texture({source:stageTexture(source,tile?'floor':'sky')});
    return;
  }
  // Pixi caches a bind group by texture UID. Replace the resource without
  // allocating a new bind group or destroying one still in use.
  const {source}=mesh.texture;
  const prior=source.resource;
  source.resource=resource;
  // A worker response runs outside render(). A resize can synchronously
  // recreate the GPU source and its mipmaps using the old Pixi binding.
  const mark=getMark?.(),start=mark?.();
  try{source.update();}
  finally{
    prior.close?.();
    if(mark?.texture)mark.texture(source,start,mark(),true,false,false,true);
  }
}
function release(tex){
  if(tex===Texture.WHITE)return;
  // The mesh pipeline can keep a shared binding until its own teardown.
  // Free the device allocation and bitmap while leaving that binding's
  // sampler alive for Pixi to retire with the renderer.
  const {source}=tex;
  tex.destroy(false);
  source.unload();
  source.resource.close?.();
  source.resource=null;
}

function veil(invert){
  const tile=document.createElement('canvas');
  tile.width=tile.height=128;
  const g=tile.getContext('2d',{willReadFrequently:true}),v=g.createRadialGradient(64,64,0,64,64,64);
  v.addColorStop(0,invert?'#100c1900':'#fff');
  v.addColorStop(.59,invert?'#100c1910':'#ffffff41');
  v.addColorStop(1,invert?'#09070dcc':'#ffffff00');
  g.fillStyle=v;g.fillRect(0,0,128,128);
  // Never send a live HTML canvas through copyExternalImageToTexture
  // for these immutable 128px gradients. Preserve premultiplied alpha.
  const source=tileSource(tile,'PROMETHEUS · air');
  return new Texture({source:stageTexture(source,invert?'vignette':'mist')});
}
const shared={};
function atmosphere(layer){
  shared.soft??=veil(false);shared.edge??=veil(true);
  const mist=Array.from({length:8},()=>layer.addChild(new Sprite(shared.soft)));
  const dust=Array.from({length:32},()=>layer.addChild(new Sprite(shared.soft)));
  const edge=layer.addChild(new Sprite(shared.edge));
  for(const p of [...mist,...dust]){
    p.anchor.set(.5);p.blendMode='add';
  }
  edge.anchor.set(.5);
  return ({w,h,backdrop},offset,horizon)=>{
    const {now,theme,inspect,constrained,reduced}=backdrop;
    const warm=theme==='village'||theme==='catacomb';
    const t=now*.001;
    for(let i=0;i<mist.length;i++){
      const p=mist[i],phase=t*.17+i*17;
      p.position.set(w*(i/6-.1+Math.sin(phase)*.12),h*(horizon+.18+.13*Math.cos(phase*.47)));
      p.tint=warm?0xffb372:0xafc2c9;
      p.alpha=inspect?.023:.072;
      p.width=w*.88;p.height=h*(.12+i%4*.06);
    }
    for(let i=0;i<dust.length;i++){
      const p=dust[i];
      p.visible=!reduced&&!inspect&&(!constrained||i<10);
      if(!p.visible)continue;
      const life=(i*.309+t*(.07+i%5*.014))%1;
      const u=i*.618+Math.sin(i+t*.48)*.06+offset;
      p.position.set(w*(u-Math.floor(u)),h*(horizon+.39-.64*life+.08*Math.sin(i)));
      p.width=h*(.009+.004*(i%4));p.height=p.width*(warm?1.32:1);
      p.tint=warm?0xffaf42:0xffe6a9;
      p.alpha=(warm?.86:.43)*Math.sin(life*Math.PI);
    }
    edge.position.set(w*.5,h*.45);
    edge.width=w*1.35;edge.height=h*1.42;edge.alpha=inspect?.92:.66;
  };
}

// A single, separate layer below Pixi's shadow catcher. It shares the
// existing renderer, frame clock and GPU queue. No timer or second readback.
export function secondStage(stage,getMark){
  const layer=stage.addChildAt(new Container(),0);
  const grid=floorMesh(),strip=new MeshGeometry();
  strip.batchMode='no-batch';
  const floor=layer.addChild(new Mesh({geometry:grid,texture:Texture.WHITE}));
  const sky=layer.addChild(new Mesh({geometry:strip,texture:Texture.WHITE}));
  const paintAir=atmosphere(layer);
  let worker,theme,last,closed=false,travel=0,state='empty';
  layer.visible=false;
  function setImages(top,bottom){
    material(sky,top,false,getMark);material(floor,bottom,true,getMark);
  }
  function change(next){
    theme=next;state='fallback';
    const paint=underpaint(theme);
    setImages(paint.sky,paint.floor);
    worker?.terminate();worker=null;
    if(!globalThis.Worker||!globalThis.OffscreenCanvas)return;
    try{
      const task=worker=new Worker(new URL('./second-landscape-worker.js',import.meta.url),{type:'module',name:'PROMETHEUS • miljö'});
      const done=()=>{task.terminate();if(worker===task)worker=null;};
      state='pending';
      task.onerror=()=>{if(task===worker)state='fallback';done();};
      task.onmessage=({data})=>{
        if(!closed&&task===worker){setImages(...data);state='ready';}
        else data.forEach(i=>i.close());
        done();
      };
      task.postMessage(theme);
    }catch{state='fallback';worker?.terminate();worker=null;}
  }
  layer.on('destroyed',()=>{
    closed=true;worker?.terminate();
    // Let the renderer release its shader bindings before the textures.
    const top=sky.texture,bottom=floor.texture;
    queueMicrotask(()=>{release(top);release(bottom);});
    grid.destroy();strip.destroy();
  });
  function draw(rect){
    const {w,h,cam,backdrop}=rect;
    layer.visible=!!(backdrop&&cam?.near);
    if(!layer.visible)return;
    draw.prepare(rect);
    const horizon=.5-cam.s/cam.c*cam.F/cam.ch;
    const yaw=Math.atan2(cam.tx,cam.tz);
    // Integrate only the sideways displacement since the last frame. Using
    // absolute map coordinates makes a turn spin faster far from the origin.
    if(!last||last.focus!==cam.focus||last.target!==cam.target||cam.r!==last.r)travel=0;
    else travel+=((cam.cx-last.cx)*cam.tz-(cam.cy-last.cy)*cam.tx)/cam.r*.004;
    const offset=-yaw/(Math.PI*2)+travel;
    if(!last||last.cx!==cam.cx||last.cy!==cam.cy||last.r!==cam.r||last.tx!==cam.tx||
       last.tz!==cam.tz||last.s!==cam.s||last.mid!==cam.mid||last.F!==cam.F||
       last.cw!==cam.cw||last.ch!==cam.ch||last.D!==cam.D||last.w!==w||last.h!==h||
       last.focus!==cam.focus||last.target!==cam.target){
      last={...cam,w,h};
      floorRays(grid,cam);
      floor.scale.set(w,h);
      // A low-angle shot can put the horizon below the centre line.
      // Keep the skyline at the floor seam while covering the top edge.
      const zoom=Math.max((horizon+.01)/.44,Math.min(1.82,1.05+cam.F/cam.ch*.105));
      const half=w/(h*zoom*12);
      const left=.5+offset-half,right=.5+offset+half;
      strip.uvs.set([left,0,right,0,right,1,left,1]);
      strip.getBuffer('aUV').update();
      sky.scale.set(w,h*zoom);
      sky.y=h*(horizon-zoom*.44);
    }
    const [red,green,blue]=environment(rect.timeOfDay).rgb;
    const light=backdrop.inspect?.56:1;
    const tint=k=>Math.min(255,Math.round(k*235*light));
    sky.tint=floor.tint=tint(red)*65536+tint(green)*256+tint(blue);
    paintAir(rect,offset*6,horizon);
  }
  // Build art while the principal rigs load. Only the small public theme
  // token is sent to the worker, never map coordinates or a signed URL.
  draw.status=()=>state;
  draw.prepare=rect=>{
    if(!closed&&rect.backdrop&&theme!==rect.backdrop.theme)change(rect.backdrop.theme);
    return !worker;
  };
  return draw;
}
