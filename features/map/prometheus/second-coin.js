import {ImageSource,Texture} from 'pixi.js';
import {Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {fittings} from './room-mesh.js';
import {COIN_DIAMETER} from './coin.js';

// The CORE artwork is photographed at an angle. Sample only its upper
// ellipse, without the transparent margin or the baked vertical edge.
// Model that edge separately so it catches the light as the lens tilts.
function medallion(image){
  const radius=COIN_DIAMETER/2,height=.26,n=80;
  const {round,build}=fittings();
  round('iron',0x945128,0,height*.5,0,radius,height,n);
  round('iron',0xe8a453,0,height-.014,0,radius+.002,.028,n);
  round('iron',0xc48642,0,.026,0,radius,.022,n);
  const node=build();
  const positions=[0,height+.001,0],normals=[0,1,0],uvs=[.493,.414],indices=[];
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n,x=Math.cos(a),z=Math.sin(a);
    positions.push((radius-.009)*x,height+.001,(radius-.009)*z);
    normals.push(0,1,0);
    uvs.push(.493+.355*x,.414+.289*z);
    indices.push(0,1+(i+1)%n,1+i);
  }
  const geometry=new Geometry3D({positions:new Float32Array(positions),normals:new Float32Array(normals),
    uvs:new Float32Array(uvs),indices:new Uint16Array(indices)});
  const source=new ImageSource({resource:image,autoGenerateMipmaps:true});
  source.mipmapFilter='linear';
  const face=new Texture({source});
  const material=new Material3D({baseColorTexture:face,roughness:.65,metallic:.24});
  node.addChild(new Mesh3D({geometry,material,castShadow:false,receiveShadow:true}));
  return {node,destroy(){
    node.destroy({children:true,geometry:true,material:true});
    face.destroy(false);
    source.unload();
    source.resource=null;
  }};
}

// One mesh per secondary renderer. Never take a URL from a combat row or
// start a texture request on the impact frame.
export function secondCoin(view){
  let current,image;
  function update(rect){
    const coin=rect.coin;
    if(!coin){
      if(current)current.node.visible=false;
      return;
    }
    if(coin.image!==image){
      current?.destroy();
      current=medallion(coin.image);
      image=coin.image;
      view.root.addChild(current.node);
    }
    const {node}=current,{pose}=coin;
    node.visible=!!pose&&pose.alpha>0;
    if(!node.visible)return;
    const {cx,cy,r,cam}=rect;
    node.position.set((coin.x-cx)/r,pose.height,(coin.y-cy)/r);
    // Board rotation is clockwise in screen coordinates, inverse of Pixi yaw.
    node.rotation.y=Math.atan2(cam.tx,cam.tz)-pose.angle;
  }
  return {update,destroy(){current?.destroy();current=image=null;}};
}
