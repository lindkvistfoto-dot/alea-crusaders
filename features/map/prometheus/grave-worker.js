import {gravePacket} from './grave-model.js';
import {graveRig} from './grave-rig.js';

// Publish the full mesh and idle track together. Prepare the other clips
// used by gravePose while the board is already free to draw the actor.
self.onmessage=({data})=>{
  const packet=gravePacket(data);
  const rig=graveRig(packet.spec);
  const idle=rig.prepare(0);
  self.postMessage({...packet,id:0,track:idle},[idle.buffer,...Object.values(packet.geometry).map(a=>a.buffer)]);
  for(const id of [6,14,8,9,10,11,12,13,15]){
    const track=rig.prepare(id);
    self.postMessage({id,track,done:id===15},[track.buffer]);
  }
};
