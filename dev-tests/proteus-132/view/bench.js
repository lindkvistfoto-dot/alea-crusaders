const round=value=>Number.isFinite(value)?Number(value.toFixed(5)):null
function stats(values){
  const v=values.filter(Number.isFinite).sort((a,b)=>a-b),n=v.length
  if(!n)return null
  return {n,min:round(v[0]),median:round((v[(n-1)>>1]+v[n>>1])*.5),p95:round(v[Math.ceil(.95*n)-1]),
    max:round(v[n-1]),mean:round(v.reduce((a,b)=>a+b,0)/n)}
}
// Only Pixi's live, renderer-managed resources. Buffer capacities come from
// GPUBuffer.size or WebGL allocations. Texture footprints are nominal payload
// estimates including mips and samples; the driver can pad or alias storage.
function memory(renderer){
  const buffers=Object.values(renderer.buffer?._managedBuffers?.items??{})
  const textures=Object.values(renderer.texture?._managedTextures?.items??{})
  let bufferBytes=0,bufferCount=0,cpuBackingBytes=0,textureBytes=0,textureCount=0
  const seen=new Set(),formats={},unaccounted=[]
  for(const src of buffers){
    const handle=src?._gpuData?.[renderer.uid]
    if(!handle)continue
    const n=handle.gpuBuffer?.size??handle.byteLength
    if(!Number.isFinite(n)||n<0)continue
    bufferCount++;bufferBytes+=n
    const backing=src.data?.buffer
    if(backing&&!seen.has(backing)){cpuBackingBytes+=backing.byteLength;seen.add(backing)}
  }
  function add(w,h,depth,samples,mips,format,dim){
    const bpp=bytesPerPixel(format)
    if(!bpp||!(w>0&&h>0)){unaccounted.push(format??'?');return}
    let bytes=0
    for(let i=0;i<mips;i++){
      bytes+=w*h*depth*samples*bpp
      w=Math.max(w>>1,1);h=Math.max(h>>1,1)
      if(dim==='3d')depth=Math.max(depth>>1,1)
    }
    textureBytes+=bytes;textureCount++
    formats[format]=(formats[format]??0)+bytes
  }
  for(const src of textures){
    const h=src?._gpuData?.[renderer.uid]
    const backing=src?.resource?.buffer
    if(h&&backing&&!seen.has(backing)){cpuBackingBytes+=backing.byteLength;seen.add(backing)}
    if(!h)continue
    if(h.gpuTexture){
      for(const t of [h.gpuTexture,h.msaa?.texture]){
        if(t)add(t.width,t.height,t.depthOrArrayLayers,t.sampleCount,t.mipLevelCount,t.format,t.dimension)
      }
    }else if(h.texture){
      // Pixi's empty-target and array uploaders allocate via the source
      // pixel dimensions without updating GlTexture.width and .height.
      const w=h.width>0?h.width:src.pixelWidth
      const height=h.height>0?h.height:src.pixelHeight
      add(w,height,src.depthOrArrayLayers||1,1,src.mipLevelCount||1,src.format,src.dimension)
      if(h.msaaRenderBuffer)add(h.msaaWidth,h.msaaHeight,1,4,1,src.format,'2d')
    }
  }
  return {bufferCount,bufferBytes,textureCount,textureBytes,formats,unaccounted,
    managedBytes:bufferBytes+textureBytes,cpuBackingBytes,jsHeapBytes:performance.memory?.usedJSHeapSize??null}
}
export function downloadBench(report,name='Lyra_Material_MAX.json'){
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  const a=document.createElement('a')
  a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
export {stats,memory}
function bytesPerPixel(format=''){
  if(/^(depth24plus|depth32float|rgb10a2|rg11b10|rgb9e5)/.test(format))return format==='depth32float-stencil8'?8:4
  if(format==='depth16unorm')return 2
  if(format==='stencil8')return 1
  const m=format.match(/^(rgba|bgra|rg|r)(8|16|32)/)
  return m?m[1].length*Number(m[2])/8:null
}
