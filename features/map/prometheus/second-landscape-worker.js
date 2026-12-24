import {landscape} from './second-landscape.js';

// No animation loop here. Two transferables for each change of scenery.
self.onmessage=({data:theme})=>{
  const {sky,floor}=landscape(theme);
  const images=[sky.transferToImageBitmap(),floor.transferToImageBitmap()];
  self.postMessage(images,images);
};
