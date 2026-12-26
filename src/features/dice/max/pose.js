import {Quaternion,Vector3} from '@pixi/3d';

const front=new Vector3(0,0,1);
export const restingAngle=29;
const rad=Math.PI/180;
const tableTilt=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),restingAngle*rad);
const vertical=new Vector3(0,1,0);
export const tableUp=vertical.clone().applyQuaternion(tableTilt);
// Keep the engraved result prominent with enough turn to read the cut.
const angles={
  3:[-.30,-.54,-.22],6:[-.48,.46,-.08],
  8:[-.27,.17,.17],10:[-.23,.045,-.125],12:[-.29,.16,-.18],
  20:[-.19,.06,-.12],100:[-.23,.04,-.1]
};
export function orientation(sides,face){
  if(sides===4){
    // This face rests on the table. The other three share the winning tip.
    const q=new Quaternion().setFromUnitVectors(new Vector3(...face.normal).normalize(),new Vector3(0,-1,0));
    const rear=new Vector3(...face.up).applyQuaternion(q);
    const yaw=Math.PI-Math.atan2(rear.x,rear.z)-50*rad;
    return q.premultiply(new Quaternion().setFromAxisAngle(vertical,yaw)).premultiply(tableTilt).normalize();
  }
  const q=new Quaternion().setFromUnitVectors(new Vector3(...face.normal).normalize(),front);
  const tilt=new Vector3(...face.up).applyQuaternion(q);
  const [x,y,z]=angles[sides];
  q.premultiply(new Quaternion().setFromAxisAngle(front,Math.atan2(tilt.x,tilt.y)+z));
  return q.premultiply(new Quaternion().setFromEuler({x,y,z:0})).normalize();
}

export function resultFromPose(sides,faces,q){
  let best=-Infinity,shown;
  for(const face of faces){
    const normal=new Vector3(...face.normal).applyQuaternion(q);
    const score=sides===4?-normal.dot(tableUp):normal.z;
    if(score>best){best=score;shown=face.value}
  }
  return shown;
}
