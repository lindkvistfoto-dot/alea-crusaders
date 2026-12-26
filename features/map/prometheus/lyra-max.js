import manifest from './lyra-max/manifest.json';
import {decoder,sequence} from './max-stream.js';

// Keep poses, skeletons and all GPU resources private to each camera.
// Only publish the immutable geometry after every group decoded successfully.
export async function lyraSurfaces(signal,sharedModel,read=fetch){
  signal.throwIfAborted();
  if(sharedModel?.lyra)return sharedModel.lyra;
  const {decode,stop}=decoder(signal,read,'lyra');
  const surfaces=[];
  try{
    await sequence(manifest.batches,signal,read,decode,false,part=>{
      for(const [name,data] of part)surfaces.push({name,data});
    },'lyra');
    signal.throwIfAborted();
    if(sharedModel)sharedModel.lyra=surfaces;
    return surfaces;
  }finally{stop();}
}
