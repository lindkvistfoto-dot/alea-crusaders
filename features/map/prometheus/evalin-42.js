import {binary,unpack} from './magic-data.js';
import {skinRenderer} from './skin-renderer.js';
import {evalinRig} from './evalin-rig.js';
import {evalinSpan} from './evalin-events.js';

export function evalinModel(bytes){
  const {info,take}=binary(bytes,0x34324556);
  const {count,num,bones,body}=info;
  const attributes=[take(Int16Array,count*3),take(Int8Array,count*3),
    take(Uint8Array,count*3),take(Uint8Array,count*4),take(Uint8Array,count*4)];
  const faces=take(Uint16Array,num),rig=evalinRig(bones);
  function indexCount({clip,u,armed}){
    // After release show another spear only if the ordinary loadout still allows it.
    if(clip===42&&u<.91)return u<.22?num:body;
    return armed?num:body;
  }
  return {info,attributes,faces,indexCount,sample:rig.sample,get trace(){return rig.trace;}};
}
export async function loadEvalin(){
  const rig=evalinModel(await unpack(new URL('./evalin-42.bin',import.meta.url)));
  return skinRenderer(rig,evalinSpan);
}
