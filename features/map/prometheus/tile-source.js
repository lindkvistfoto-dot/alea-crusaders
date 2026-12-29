import {BufferImageSource,CanvasSource} from 'pixi.js';

// Static, locally painted artwork only. Avoid copying a live HTML canvas
// into the queue on the first frame of a spell or a newly revealed hex.
export function tileSource(tile,label,mips=false){
  const {width,height}=tile;
  const g=tile.getContext('2d',{willReadFrequently:true});
  if(!g?.getImageData)return new CanvasSource({resource:tile,autoGenerateMipmaps:mips});
  const data=g.getImageData(0,0,width,height).data;
  const bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  for(let i=0;i<bytes.length;i+=4){
    const a=bytes[i+3];
    for(let k=i;k<i+3;k++)bytes[k]=Math.round(bytes[k]*a/255);
  }
  return new BufferImageSource({resource:bytes,width,height,format:'rgba8unorm',
    alphaMode:'premultiplied-alpha',autoGenerateMipmaps:mips,label});
}
