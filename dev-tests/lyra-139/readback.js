// Some software backends cannot draw a WebGPU canvas directly to 2D.
// Copy the submitted frame before presentation. Keep readback out of play.
export async function readback(canvas,backend){
  if(backend!=='WebGPU')return canvas;
  const context=canvas.getContext('webgpu');
  const config=context.getConfiguration?.();
  if(!config?.device||!(config.usage&GPUTextureUsage.COPY_SRC))return canvas;
  const {device,format}=config;
  if(!['rgba8unorm','bgra8unorm'].includes(format))return canvas;
  const {width,height}=canvas;
  const bytesPerRow=Math.ceil(width/64)*256;
  const buffer=device.createBuffer({size:bytesPerRow*height,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  try{
    const cmd=device.createCommandEncoder();
    cmd.copyTextureToBuffer({texture:context.getCurrentTexture()},{buffer,bytesPerRow},[width,height]);
    device.queue.submit([cmd.finish()]);
    await buffer.mapAsync(GPUMapMode.READ);
    const bytes=new Uint8Array(buffer.getMappedRange());
    const pixels=new ImageData(width,height),dst=pixels.data;
    let visible=0;
    const red=format==='bgra8unorm'?2:0;
    for(let y=0,d=0;y<height;y++){
      for(let x=0,i=y*bytesPerRow;x<width;x++,i+=4,d+=4){
        const alpha=bytes[i+3];
        if(!alpha)continue;
        if(alpha>200)visible++;
        const k=config.alphaMode==='premultiplied'?255/alpha:1;
        dst[d]=bytes[i+red]*k;
        dst[d+1]=bytes[i+1]*k;
        dst[d+2]=bytes[i+2-red]*k;
        dst[d+3]=alpha;
      }
    }
    if(!visible)throw Error('WebGPU lämnade en tom bild.');
    const result=document.createElement('canvas');
    result.width=width;result.height=height;
    result.getContext('2d').putImageData(pixels,0,0);
    return result;
  }finally{buffer.destroy();}
}
