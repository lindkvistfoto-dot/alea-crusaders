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
