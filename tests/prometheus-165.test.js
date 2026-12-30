import {figurePicking} from '../features/map/prometheus/figure-picking.js';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterEach,expect,it,vi} from 'vitest';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {createAlly} from '../features/map/prometheus/pixi-allies.js';
import {createGrave} from '../features/map/prometheus/pixi-grave.js';
import {hitContact} from '../features/map/prometheus/hit-zones.js';
import {bodyDistance,projectBody,volumes} from '../features/map/prometheus/figure-volumes.js';
import {framing,project} from '../features/map/prometheus/pixi-camera.js';
import {idle} from '../dev-tests/bystrid-rotation/solo.js';

const viewport={clientWidth:820,clientHeight:600,viewBox:{baseVal:{x:-2,y:-2,width:4,height:4}}};
const profile={shadows:'ultra',fps:60};
const signal=new AbortController().signal;
afterEach(()=>vi.unstubAllGlobals());

it.each(['astrid','guard','grave','lyra','evalin','fire'])('projects %s from the actual palette in both lenses',async model=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  let factory,actor;
  if(model==='astrid'){
    const raw=gunzipSync(readFileSync('features/map/prometheus/astrid-86-film.bin'));
    actor=createAstrid86(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),profile);
  }else if(model==='guard'){
    factory=await guardFactory(signal,profile);
    actor=factory.create();
  }else if(model==='grave')actor=await createGrave(signal);
  else actor=await createAlly(model,signal);
  try{
    const p={...idle(model,800),shown:true,kind:'hit',target:true,t:1.3,beat:1.3};
    actor.node.rotation.y=.73;
    actor.node.position.set(.13,.21,-.09);
    if(model==='astrid'){
      actor.node.scale.x=-1;actor.shield.visible=true;actor.react(p);
    }else actor.pose(p.data||p,{});
    const out=volumes();
    for(const mode of ['map','low','duel','portrait']){
      const {cam}=framing(viewport,[p],profile,mode,model,null,-.31);
      projectBody(out,cam,p,actor);
      expect(out.count).toBeGreaterThan(48);
      expect(out.every(Number.isFinite)).toBe(true);
      for(const hitZone of ['head','chest','abdomen','left_arm','right_arm','left_leg','right_leg']){
        const q=hitContact({...p,hitZone},actor);
        if(!q.zone)continue;
        const [x,y]=project(cam,q.x,q.y,q.z);
        expect(bodyDistance(out,x,y,2),mode+' '+hitZone).toBeLessThan(Infinity);
      }
      if(model==='guard'||model==='astrid'){
        for(const defense of ['weapon','shield']){
          const q=hitContact({...p,kind:'parry',defense},actor);
          const [x,y]=project(cam,q.x,q.y,q.z);
          expect(bodyDistance(out,x,y,2),mode+' '+defense).toBeLessThan(Infinity);
        }
      }
      expect(bodyDistance(out,-10000,-10000,10)).toBe(Infinity);
    }
    const {cam}=framing(viewport,[p],profile,'low',model);
    const count=out.count;
    if(model==='guard'){
      p.kit='right-weapon';actor.pose(p);
      expect(projectBody(out,cam,p,actor).count).toBe(count-8);
    }
    if(model==='evalin'){
      actor.pose({...p.data,clip:42,u:.5},{});
      expect(projectBody(out,cam,p,actor).count).toBe(count-8);
    }
    actor.node.visible=false;
    expect(projectBody(out,cam,p,actor).count).toBe(0);
  }finally{if(factory)factory.destroy();else actor.destroy();}
});

it('prioritises direct contact over touch padding and resolves overlapping limbs by depth',()=>{
  const shape=volumes();shape.count=8;
  shape.set([0,0,3,6,100,0,5,6]);
  expect(bodyDistance(shape,50,12,2)).toBe(Infinity);
  const padded=bodyDistance(shape,50,12,10);
  expect(padded).toBeLessThan(Infinity);
  expect(bodyDistance(shape,50,4,0)).toBeLessThan(padded);
  expect(bodyDistance(shape,10,0,0)).toBeLessThan(bodyDistance(shape,90,0,0));
});


it.each(['map','feed'])('resolves %s gestures only against the live authorised token',lens=>{
  const picker=figurePicking(),owner=new EventTarget();
  const surface=Object.assign(lens==='feed'?owner:{parentElement:owner},{
    contains:()=>true,removeAttribute:vi.fn(),closest:()=>null
  });
  const host=Object.assign(lens==='feed'?surface:{},{
    style:{},isConnected:true,getBoundingClientRect:()=>({left:35,top:50,width:410,height:300})
  });
  const token={matches:()=>false,closest:()=>null,dataset:{tokenId:'guard'},onclick:vi.fn()};
  const visual={isConnected:true,getAttribute:()=>null,closest:()=>token};
  const item={...idle('guard',0),shown:true,visual};
  const state={figureInput:()=>true,root:{contains:()=>true},cameraVisible:()=>true};
  const {cam}=framing(viewport,[item],profile,'low',item.id);
  const palette=new Float32Array(40*16);
  for(let i=0;i<palette.length;i+=16)palette[i]=palette[i+5]=palette[i+10]=palette[i+15]=1;
  const node={visible:true,rotation:{y:0},position:{x:0,y:0,z:0},scale:{x:1,y:1,z:1}};
  const renderer={figureActor:()=>({palette,node})};
  const show=()=>picker.show(host,surface,renderer,cam,[item],state);
  const [x,y]=project(cam,0,1.72,.02);
  const send=(type,options={})=>owner.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),{
    button:0,detail:1,isPrimary:true,pointerType:'touch',pointerId:6,
    clientX:35+x/2,clientY:50+y/2,...options
  }));
  owner.closest=()=>null;
  show();
  send('pointerdown');send('click');
  expect(token.onclick).toHaveBeenCalledTimes(1);
  send('pointerdown');send('pointercancel');send('click');
  send('pointerdown');send('click',{altKey:true});
  send('pointerdown');send('click',{pointerId:7});
  send('pointerdown');visual.isConnected=false;send('click');visual.isConnected=true;
  send('pointerdown');state.cameraVisible=()=>false;send('click');
  state.cameraVisible=()=>true;
  send('pointerdown');state.figureInput=()=>false;send('click');
  state.figureInput=()=>true;
  send('pointerdown');picker.clear();send('click');
  expect(surface.figureAt).toBeUndefined();
  expect(token.onclick).toHaveBeenCalledTimes(1);
});
