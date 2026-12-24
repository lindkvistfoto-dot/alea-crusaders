// The pinned DiceBox draws to a transparent on-screen canvas, but its result
// API doesn't expose mesh positions. Sample the settled image once (no loop),
// ignoring the dark/translucent shadow. No coordinate is part of the roll.
export function paintedDiceBounds(data,width,height){
 let left=width,top=height,right=-1,bottom=-1,count=0;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4;
  if(data[i+3]<170||Math.max(data[i],data[i+1],data[i+2])<45)continue;
  count++;left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
 }
 if(count<4||count>width*height*.8)return null;
 return {left:left/width,top:top/height,right:(right+1)/width,bottom:(bottom+1)/height}
}

export function readPaintedDice(canvas){
 if(!canvas?.width||!canvas.height)return null;
 const scratch=canvas.ownerDocument.createElement('canvas');
 const scale=128/Math.max(canvas.width,canvas.height);
 scratch.width=Math.max(1,Math.round(canvas.width*scale));
 scratch.height=Math.max(1,Math.round(canvas.height*scale));
 try{
  const c=scratch.getContext('2d',{willReadFrequently:true});
  if(!c)return null;
  c.drawImage(canvas,0,0,scratch.width,scratch.height);
  return paintedDiceBounds(c.getImageData(0,0,scratch.width,scratch.height).data,scratch.width,scratch.height)
 }catch{return null}
}

export function placeLandingLabel(dice,view,size,avoid=null,below=false){
 const padding=8,gap=below?5:9,{width,height}=size;
 const bounds={left:view.left+padding,top:view.top+padding,right:view.right-padding,bottom:view.bottom-padding};
 if(width>bounds.right-bounds.left||height>bounds.bottom-bounds.top||
   dice.right<=bounds.left||dice.left>=bounds.right||dice.bottom<=bounds.top||dice.top>=bounds.bottom)return null;
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi));
 const centerX=clamp((dice.left+dice.right-width)/2,bounds.left,bounds.right-width);
 const centerY=clamp((dice.top+dice.bottom-height)/2,bounds.top,bounds.bottom-height);
 const vertical=[[centerX,dice.top-height-gap],[centerX,dice.bottom+gap]];
 if(below)vertical.reverse();
 for(const [left,top] of [...vertical,
   [dice.right+gap,centerY],[dice.left-width-gap,centerY]]){
  if(left<bounds.left||top<bounds.top||left+width>bounds.right||top+height>bounds.bottom)continue;
  if(avoid&&left<avoid.right+4&&left+width>avoid.left-4&&top<avoid.bottom+4&&top+height>avoid.top-4)continue;
  return {left,top}
 }
 return null
}
