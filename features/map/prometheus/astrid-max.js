import manifest from './astrid-max/manifest.json';
import {astridRig} from './pixi-motion.js';
import {maxExpression} from './max-expression.js';
import {maxHair} from './max-hair.js';
import {unpackMaxMotion} from './max-mesh.js';
import {stream,decoder,sequence,yieldToPage} from './max-stream.js';

// Vite already publishes the static features tree, including these
// content-addressed binaries. Only the explicit MAX mode imports this module.
export const maxAssets=manifest;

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
    actor=astridRig({motion,groups},profile,(frame,life,incoming)=>{
      source=frame;
      weights=maxExpression(frame,life,incoming);
      return weights;
    });
    await upload?.(actor.node);
    const hair=maxHair(actor.node,globalThis.matchMedia?.('(pointer: coarse)')?.matches===true,profile.overview133);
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
