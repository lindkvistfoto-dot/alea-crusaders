import manifest from './lyra-max/manifest.json';
import {allySurfaces} from './max-stream.js';

export function lyraSurfaces(signal,sharedModel,read){
  return allySurfaces('lyra',manifest,signal,sharedModel,read);
}
