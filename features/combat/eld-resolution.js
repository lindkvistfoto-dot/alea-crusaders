// Only the pixel density varies. Both the shader and the paths use the
// original map-space dimensions, even while the quality level changes.
export function fireBufferSize(w,h,level){
 const density=level===0?.5:level===1?.75:1;
 const ratio=density*Math.min(1,1824/Math.max(w,h),Math.sqrt(1500000/(w*h)));
 return {width:Math.ceil(w*ratio),height:Math.ceil(h*ratio)};
}
