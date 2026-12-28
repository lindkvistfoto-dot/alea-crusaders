import manifest from './astrid-max/manifest.json';
import {astridRig} from './pixi-motion.js';
import {ritualExpression} from './astrid-ritual.js';
import {maxExpression} from './max-expression.js';
import {maxHair} from './max-hair.js';
import {unpackMaxMotion} from './max-mesh.js';
import {stream,decoder,sequence,yieldToPage} from './max-stream.js';

// Vite already publishes the static features tree, including these
// content-addressed binaries. Only the explicit MAX mode imports this module.
export const maxAssets=manifest;

// Only the portrait and wind tracks follow the new moves. The rig drives
// the gaze and armour itself. Keep eyelids on the actor's idle clock.
const expressionKeys=['focus','eyes','lips','breath','recovery'];
const ease=t=>t*t*(3-2*t);
function guardExpression(w,level=1,breath=0){
  w.focus=.36*level;
  w.eyes=.16*level;
  w.lips=.22*level;
  w.breath=(.12+.08*breath)*level;
}
function portrait(clip,t,w){
  if(clip.id==='guard'){
    const level=ease(Math.min(1,t/clip.peak));
    const breath=Math.sin(Math.max(0,t-clip.peak)*Math.PI/1.8);
    guardExpression(w,level,breath);
    return 1;
  }
  if(!clip.impact)return ritualExpression(clip.id,t,w);
  // Align frame 103 of the MAX performance with each contact. Approach
  // and recover from the same guard, including the first/last hair pose.
  const {impact,duration}=clip;
  const phase=Math.min(1,(t-impact)/(t<impact?impact:duration-impact));
  const frame=103+26*phase;
  const attack=maxExpression(frame);
  const guard=ease(Math.max(0,(Math.abs(phase)-.65)/.35));
  guardExpression(w);
  for(const key of expressionKeys)w[key]+=(attack[key]-w[key])*(1-guard);
  return frame+((phase<0?1:193)-frame)*guard;
}

// A MAX board hands its completed immutable model data to its own second
// camera. Never share a skeleton, shader state, Pixi buffer or GPU device.
export async function createMax(profile,signal,read=fetch,upload,sharedModel){
  const warm=sharedModel?.data;
  const motion=warm?.motion??unpackMaxMotion(await stream(manifest.motion,signal,read));
  signal.throwIfAborted();
  const {decode,stop}=decoder(signal,read);
  let actor;
  try{
    const groups=warm?.groups??[],strips=warm?.strips??[];
    if(!warm)await sequence(manifest.batches,signal,read,decode,false,part=>groups.push(...part));
    signal.throwIfAborted();
    let weights,source;
    actor=astridRig({motion,groups},profile,(frame,life,incoming,clip,time)=>{
      weights=maxExpression(frame,life,incoming);
      source=clip?portrait(clip,time,weights):frame;
      return weights;
    });
    await upload?.(actor.node);
    const hair=maxHair(actor.node,globalThis.matchMedia?.('(pointer: coarse)')?.matches===true,
      profile.board151&&!profile.camera2);
    async function append(part){
      signal.throwIfAborted();
      const mesh=hair.append(part);
      if(mesh)await upload?.(mesh);
    }
    if(warm){
      for(const part of strips){
        await append(part);
        await yieldToPage();
      }
    }else{
      await sequence(manifest.hair.map(name=>[name]),signal,read,decode,true,part=>{
        if(sharedModel)strips.push(part);
        return append(part);
      });
    }
    signal.throwIfAborted();
    const sync=()=>hair.pose(actor.palette,weights,source);
    sync();
    if(sharedModel&&!warm)sharedModel.data={motion,groups,strips};
    return {...actor,detail:hair.detail,pose(frame){actor.pose(frame);sync();},react(p){actor.react(p);sync();}};
  }catch(error){
    actor?.destroy();
    throw error;
  }finally{stop();}
}
