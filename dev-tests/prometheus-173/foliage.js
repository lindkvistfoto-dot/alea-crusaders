import {landscape174} from './landscape174.js';

// Match the 174 C omission in each independent scene. This covers the
// separate grass, undergrowth and ivy meshes, including the lens's far
// variants. Moss and small tufts built into masonry, contact shading
// baked into the ground and the painted skyline stay in both controls.
export function foliage(){
  const layer=landscape174('plantsOff');
  let frames=0,appliedFrames=0,measuredFrames=0,measuredAppliedFrames=0;
  function beforeRender(view,group,ready,rect,sample){
    // Both LOD and culling can re-enable passes between camera cuts.
    layer.beforeRender(view,group,ready,rect);
    const applied=layer.stats().applied;
    frames++;
    if(applied)appliedFrames++;
    if(sample?.onComplete){
      measuredFrames++;
      if(applied)measuredAppliedFrames++;
    }
  }
  function stats(){
    return {hidden:0,...layer.stats(),frames,appliedFrames,measuredFrames,measuredAppliedFrames};
  }
  return {beforeRender,stats,destroy:layer.destroy};
}
