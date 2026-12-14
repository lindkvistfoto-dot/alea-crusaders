// The hinge is always local -width/2. Reversing the endpoints changes the hinge,
// independently of which side of the wall the door swings towards.
export const bearing=angle=>((angle%360)+360)%360;
export function fitDoor(a,b,definition,ppm){
  const length=Number(definition?.width_m)*Number(ppm);
  if(!a||!b||!Number.isFinite(length)||length<=0)return null;
  const dx=b[0]-a[0],dy=b[1]-a[1],width=Math.hypot(dx,dy);
  if(!Number.isFinite(width)||width<1)return null;
  return {x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,
    rotation:bearing(Math.atan2(dy,dx)*180/Math.PI),scale_factor:width/length};
}
export function doorEnds(row,width){
  const a=Number(row.rotation)*Math.PI/180;
  const x=Number(row.x),y=Number(row.y),dx=width*Math.cos(a)/2,dy=width*Math.sin(a)/2;
  return [[x-dx,y-dy],[x+dx,y+dy]];
}
export function doorAngle(row){
  return row.opened||row.opening?.grade===-1?Number(row.door_swing??90):0;
}
export function doorLeaf(row){
  const swing=doorAngle(row);
  if(!swing)return row;
  const [hinge]=doorEnds(row,row.width);
  const rotation=bearing(Number(row.rotation)+swing);
  const [,center]=doorEnds({x:hinge[0],y:hinge[1],rotation},row.width);
  return {...row,x:center[0],y:center[1],rotation};
}

// Style is stored on the template, never inferred from a translated campaign name.
// The two older CORE oak templates predate this attribute.
export function doorStyle(d){
  const style=d?.door_style??d?.footprint?.door_style;
  if(/^(?:(?:wood|stone|iron)(?:-double)?|wicket|hatch)$/.test(style))return style;
  if(/^enkel trädörr$/i.test(d?.name))return 'wood';
  if(/^förstärkt trädörr$/i.test(d?.name))return 'reinforced';
  return null;
}
export const concealedTemplate=d=>['wicket','hatch'].includes(doorStyle(d));
export const doubleDoor=d=>doorStyle(d)?.endsWith('-double')===true;

// Local pivots are in frame coordinates, including when the frame is rotated.
export function doorPanels(width,double){
  const w=double?width/2:width;
  return (double?[1,-1]:[1]).map(sign=>({
    sign,width:w,hinge:-sign*width/2,center:sign*(w-width)/2
  }));
}
export function doorLeaves(row){
  if(!doubleDoor(row))return [doorLeaf(row)];
  return doorEnds(row,row.width).map(([x,y],i)=>{
    const rotation=bearing(Number(row.rotation)+(i?180:0)+(i?-1:1)*doorAngle(row));
    const width=row.width/2;
    const [,center]=doorEnds({x,y,rotation},width);
    return {...row,x:center[0],y:center[1],width,rotation};
  });
}
