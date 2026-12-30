// The unmirrored reverse has a blank enamel cartouche and two raised stars.
// Only the insert is rasterized. No edits to the shared GLB or the grants.
export function recipient(picker) {
  return picker?.value ? (picker.selectedOptions?.[0]?.textContent || '').trim().normalize('NFC') : '';
}
export function isChapelMedal(name) {
  return /^skelettbyns hemlighet$/iu.test((name || '').normalize('NFC').trim().replace(/\s+/gu, ' '));
}

export function fitName(ctx, text, width, height) {
  const box=ctx.measureText(text);
  const ascent=box.actualBoundingBoxAscent||86, descent=box.actualBoundingBoxDescent||28;
  const span=Math.max(box.width,(box.actualBoundingBoxLeft||0)+(box.actualBoundingBoxRight||0),1);
  const scale=Math.min(1,(width-16)/span,(height-16)/(ascent+descent));
  return {scale, baseline:height/2+(ascent-descent)*scale/2};
}

export function engrave(canvas, name) {
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const w=canvas.width,h=canvas.height;
  ctx.clearRect(0,0,w,h);
  if (!name) return;
  ctx.save();
  ctx.font='700 124px "Trophy Cormorant", Georgia, serif';
  ctx.textAlign='center';
  ctx.textBaseline='alphabetic';
  const {scale,baseline}=fitName(ctx,name,w,h);
  ctx.translate(w/2,baseline);
  ctx.scale(scale,scale);
  ctx.fillStyle='#fff';
  ctx.fillText(name,0,0);
  ctx.restore();
  // RG store the local bevel, blue the metal coverage, alpha stays opaque to avoid premultiplication.
  const mask=ctx.getImageData(0,0,w,h).data;
  const ink=ctx.createImageData(w,h);
  for(let y=2;y<h-2;y++) for(let x=2;x<w-2;x++){
    const i=4*(y*w+x);
    ink.data[i]=128+(mask[i-1]-mask[i+7])*.44;
    ink.data[i+1]=128+(mask[i+3-w*4]-mask[i+3+w*4])*.44;
    ink.data[i+2]=mask[i+3];
    ink.data[i+3]=255;
  }
  ctx.putImageData(ink,0,0);
}
