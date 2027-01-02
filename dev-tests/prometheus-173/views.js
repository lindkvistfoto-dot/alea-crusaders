import {RenderPassBit} from '@pixi/3d';
import {pairBudget} from '../../features/map/prometheus/pixi-timing.js';
import {boardProfile,presets} from '../../features/map/prometheus/quality.js';
import {framing} from '../../features/map/prometheus/pixi-camera.js';
import {secondLens} from '../../features/map/prometheus/second-lens.js';
import {secondCast} from '../../features/map/prometheus/second-cast.js';
import {secondPlace} from '../../features/map/prometheus/second-place.js';
import {createSelection} from './selection.js';
import {preset} from './plan.js';

const scenery={terrain:'3d',objects:'3d'};
const place={cameraTheme:'village',cameraVisible:()=>true,visibleFire:()=>true};
function port(w,h,x,y,span){
  return {clientWidth:w,clientHeight:h,viewBox:{baseVal:{width:span,height:span,x:x-span/2,y:y-span/2}}};
}
const lensPort=port(353,264,0,0,3);
const idleSample=()=>({probe:'off'});
function checkRaster(size,limit,aspect,name){
  if(!Array.isArray(size)||size.length!==2||!size.every(n=>Number.isSafeInteger(n)&&n>0&&n<=limit)||
     Math.abs(size[0]-aspect*size[1])>.5)throw Error(name+' · ogiltig eller för stor rityta.');
}
function checkCanvas({width,height},[w,h],name){
  if(width!==w||height!==h)throw Error(name+' · fick '+width+' × '+height+' i stället för '+w+' × '+h+'.');
}

// K2 uses point lights for spill and a single sun shadow. Set only its
// depth atlas after normal lens setup, leaving the MAX profile, filter,
// effects, cast and colour raster intact. Pixi reads this at beginFrame.
function lensShadowProbe(edge){
  let view;
  return {
    beforeRender(scene){
      view=scene;
      scene.shadowQuality=edge===4096?'ultra':'high';
    },
    verify(sample){
      const depth=view?.passByBit?.[RenderPassBit.SHADOW]?.renderTarget?.depthStencilTexture;
      view=undefined;
      if(!sample.sunSize||depth?.pixelWidth!==edge||depth.pixelHeight!==edge)
        throw Error('K2 · solskuggan kunde inte verifieras som '+edge+' × '+edge+'.');
      sample.sunSize=depth.pixelWidth;
    }
  };
}
// Model decoding is shared by the map and its close-up. The two view
// matrices and render targets persist through turns, UI changes and cuts.
export async function openViews(config,trial,world,ui,signal,callbacks){
  const {createScene}=await import('../../features/map/prometheus/pixi-scene.js');
  signal.throwIfAborted();
  const {stage,dual,diagnostic,rasters}=trial;
  const {experiment}=callbacks;
  const lab177=trial.study==='lens177'||trial.study==='hero178';
  const hybrid=trial.study==='hybrid176'||lab177;
  if(lab177&&(config.profile!=='real3d'||config.lens!=='max3d'||trial.lensShadow!=null||
    trial.queue!=='independent'||experiment))throw Error('Provet kräver Realism och MAX med separata kögränser.');
  const lensSun=trial.lensShadow??(config.lens==='max3d'?4096:2048);
  const shadowProbe=hybrid&&config.lens==='max3d'?lensShadowProbe(lensSun):null;
  if(hybrid&&(!dual||(!lab177&&callbacks.lensExperiment)||trial.lensShadow!=null&&(!shadowProbe||trial.lensShadow!==2048)))
    throw Error('Solskuggeprovet kräver en separat MAX-närbild utan andra ingrepp.');
  const extra=callbacks.lensExperiment;
  const lensExperiment=lab177&&extra?{
    inspectActor:extra.inspectActor,
    beforeRender(...args){shadowProbe.beforeRender(args[0]);extra.beforeRender?.(...args);},
    afterRender(){extra.afterRender?.();}
  }:shadowProbe??extra;
  const split=trial.queue==='split';
  const budget=split||trial.queue==='independent'?undefined:dual?pairBudget(trial.queue!=='serial'):undefined;
  const {edge,css,center,span}=preset(config.size);
  const mapSun=edge===1014?2048:4096;
  const primary=boardProfile(config.profile);
  const secondary={...presets[config.lens].pixi,camera2:true,limit:config.lens==='max3d'?Infinity:768};
  const sceneProfile=stage<'F'?{...primary,shadows:false}:primary;
  const common={backend:'webgpu',signal,waitForAll:true,lost:callbacks.lost};
  const room=stage==='A'?undefined:world.room;
  const lens=secondLens(),levels=new Map();
  const pick=stage>='G'?createSelection(callbacks):null;
  let board,camera,closed=false;
  function close(){
    if(closed)return;
    closed=true;pick?.destroy();
    camera?.destroy();board?.destroy();
    ui.board.replaceChildren();ui.lens.replaceChildren();
  }
  try{
    board=await createScene({...common,profile:sceneProfile,diagnostic,
      ...stage==='A'?{trial:{beforeRender(){},skipGuard:true}}:{},
      ...dual?{pairGPU:'lab-shared',sharedBudget:budget,queueMode:split?'split':undefined}:{}});
    signal.throwIfAborted();
    if(dual){
      camera=await board.openCamera({...common,profile:secondary});
      signal.throwIfAborted();
      if(split?camera.paired:!camera.paired)throw Error('Kamerorna fick inte de begärda WebGPU-köerna.');
      camera.warmBackdrop?.('village');
    }
    if(rasters){
      if(!dual||trial.rasterEdge)throw Error('Upplösningsprovet kräver två kameror.');
      checkRaster(rasters.map,board.limit,1,'K1');
      checkRaster(rasters.lens,camera.limit,lensPort.clientWidth/lensPort.clientHeight,'K2');
    }
    const scenes=camera?[board,camera]:[board];
    for(const [i,s] of scenes.entries()){
      s.canvas.setAttribute('aria-label',i?'Kamera 2 · närbild':'Kamera 1 · karta');
      s.canvas.className='render';
      (i?ui.lens:ui.board).replaceChildren(s.canvas);
    }
    ui.lensBox.hidden=!dual;
    const hardware=scenes.every(s=>s.name==='WebGPU'&&!s.software);
    function prepared(){
      // Start both loads on the first pulse, even when the map is cold.
      const ok=scenes.map(s=>!room||s.villageReady(room,scenery));
      return ok.every(Boolean);
    }
    function available(){return scenes.every(s=>s.canDraw());}
    function draw(frame,t,pulse,controls={}){
      const {items,focus,opponent}=frame;
      const sample=pulse?.sample()??idleSample();
      const shared=experiment?.beginPair?.();
      if(shared)sample.groundPose=shared.map;
      if(experiment?.beforeRender){
        sample.experiment=experiment;
        if(experiment.inspectActor)sample.inspectActor=experiment.inspectActor;
      }
      if(trial.rasterEdge)sample.rasterEdge=trial.rasterEdge;
      if(rasters)sample.raster=rasters.map;
      const anchors=items.length?items:[{id:'floor',x:center[0],y:center[1],r:1}];
      const viewport=port(css,css,...center,span/(controls.zoom||1));
      const rect=framing(viewport,anchors,primary,'map',focus,null,frame.yaw+(controls.bearing||0),
        {pitch:80,dpr:edge/css,scale:1,limit:board.limit});
      // Fix the actual output, including Realism's normally automatic
      // scaling, to make resolution a controlled variable across profiles.
      if(board.limit<Math.max(edge,trial.rasterEdge||0))throw Error('Vald storlek stöds inte på den här enheten.');
      const time={trialTime:t,gaiaTime:t/1000,timeOfDay:'morning',scenery,actionMotion:stage>='E'};
      Object.assign(rect,time,{room,w:edge,h:edge,film:primary.shadows==='ultra'});
      pick?.prepare(rect,items,focus,controls.plan);
      if(rect.board)rect.board.now=t;
      const ready=board.draw(items,rect,sample);
      if(!ready||ready.length!==items.length)return {complete:false};
      if(rasters)checkCanvas(board.canvas,rasters.map,'K1');
      // The timed meter remembers even one reduced shadow map between
      // the fixed proof samples. Keep collecting timings for diagnosis.
      if(hybrid&&sample.sunSize!==mapSun)sample.constrained=true;
      pulse?.accepted();
      pick?.bind(board.canvas,board,rect,ready);
      const data={ready,rect,complete:true,triangles:sample.triangles,sun:sample.sunSize};
      if(!camera)return data;
      // Use this very submission's ordered, already posed actors. The
      // second pass may annotate copies, never the map's strike or gait.
      const subjects=[focus,opponent].filter(Boolean).map(id=>ready.find(p=>p.id===id));
      if(!subjects[0]||subjects.some(p=>!p))return {...data,complete:false};
      const close=subjects.map(p=>({...p}));
      const pic=framing(lensPort,close,secondary,opponent?'duel':'portrait',focus,opponent,0,{dpr:1,limit:camera.limit});
      // Keep the duel on one side of the line through both blows. The
      // opposite angle puts the salamander directly behind the blades.
      if(focus==='astrid'&&opponent==='d'){pic.cam.tx*=-1;pic.cam.tz*=-1;}
      lens.frame(pic,close,null,t,false,false);
      // A low lens can sit behind a ruin. Trim only the foreground in
      // front of both subjects' reach, including carried spears and FX.
      const cam=pic.cam;
      const front=Math.max(0,...close.map(p=>((p.x-cam.cx)*cam.tx+(p.y-cam.cy)*cam.tz)/cam.r));
      cam.clipNear=Math.max(.12,cam.D-front-2.65);
      const location=secondPlace(place,pic,world.room,t);
      Object.assign(pic,time,{room:location.room,backdrop:{theme:'village',now:t,waitForSky:true}});
      secondCast(pic,ready,place,close,{theme:'village',lights:location.lights,levels});
      const detail=pulse?.sample(true)??idleSample();
      if(rasters)detail.raster=rasters.lens;
      if(lensExperiment)detail.experiment=lensExperiment;
      if(lab177&&lensExperiment?.inspectActor)detail.inspectActor=lensExperiment.inspectActor;
      if(shared)detail.groundPose=shared.lens;
      detail.constrained=pic.constrained;
      const selected=camera.draw(close,pic,detail);
      if(!selected||selected.length!==close.length)return {...data,complete:false};
      if(rasters)checkCanvas(camera.canvas,rasters.lens,'K2');
      shadowProbe?.verify(detail);
      if(hybrid&&detail.sunSize!==lensSun)detail.constrained=true;
      pulse?.accepted(true);
      pick?.bind(camera.canvas,camera,pic,selected,true);
      if(hybrid)data.lensCast=selected;
      return {...data,lensTriangles:detail.triangles,lensSun:detail.sunSize};
    }
    return {board,camera,scenes,hardware,close,prepared,available,draw,
      reset(){levels.clear();lens.reset();},
      settled:()=>scenes.every(s=>s.canDraw(null,1)&&!s.pending158())};
  }catch(error){close();throw error;}
}
