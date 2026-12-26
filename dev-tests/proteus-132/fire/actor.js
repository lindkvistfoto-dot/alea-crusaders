import {Container3D,Skeleton} from '@pixi/3d';
export function actorSkin(count){
  const node=new Container3D(),m=new Float32Array(count*16);
  const skeleton=new Skeleton({
    parent:new Int16Array(count).fill(-1),
    joints:Int16Array.from({length:count},(_,i)=>i),inverseBindMatrices:m
  });
  // Source rows are XYZ, Z up. The board owns yaw and position. Its local
  // axes are X east, Y up, Z forward. The elemental was authored facing +Y.
  function update(rows,mirror=false,forward=-1,originX=0){
    const side=mirror?-1:1;
    for(let i=0,j=0;i<rows.length;i+=12,j+=16){
      for(let k=0;k<4;k++){
        const col=j+4*k;
        m[col]=side*rows[i+k];
        m[col+1]=rows[i+k+8];
        m[col+2]=forward*rows[i+k+4];
      }
      m[j+12]-=side*originX;
      m[j+15]=1;
    }
    skeleton.dirty=true;
  }
  function destroy(){
    node.destroy({children:true,geometry:true,material:true});
    skeleton.destroy();
  }
  return {node,skeleton,update,destroy};
}
