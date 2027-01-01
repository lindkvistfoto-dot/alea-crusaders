import {ImageSource,Texture} from 'pixi.js';
import {Geometry3D,Material3D,Mesh3D} from '@pixi/3d';
import {fittings} from './room-mesh.js';
import {COIN_DIAMETER} from './coin.js';
import {stageTexture} from './texture-trace.js';
import {warmSource} from './pixi-timing.js';

// The CORE artwork is photographed at an angle. Sample only its upper
// ellipse, without the transparent margin or the baked vertical edge.
// Model that edge separately so it catches the light as the lens tilts.
function medallion(face){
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
  const material=new Material3D({baseColorTexture:face,roughness:.65,metallic:.24});
  node.addChild(new Mesh3D({geometry,material,castShadow:false,receiveShadow:true}));
  return node;
}

// A single decoded CORE artwork per renderer. The individual coins keep
// separate transforms and materials, including when some stamps disappear.
export function secondCoin(view){
  const nodes=[];
  let face,original;
  function destroy(){
    for(const node of nodes)node.destroy({children:true,geometry:true,material:true});
    nodes.length=0;
    face?.destroy(true);
    face=original=null;
  }
  function texture(image){
    // Pixi WebGPU replaces source.resource with a canvas during upload.
    // Keep the decoded input as the key across that internal conversion.
    if(!face||original!==image){
      destroy();
      const source=stageTexture(new ImageSource({resource:image,autoGenerateMipmaps:true}),'coin');
      source.mipmapFilter='linear';
      face=new Texture({source});
      original=image;
    }
    return face;
  }
  function trim(used){
    for(let i=used;i<nodes.length;i++)nodes[i].visible=false;
  }
  function update(rect,index=0){
    const coin=rect.coin;
    if(!coin)return trim(0);
    const art=texture(coin.image);
    let node=nodes[index];
    if(!node){
      node=nodes[index]=medallion(art);
      view.root.addChild(node);
    }
    const {pose}=coin;
    node.visible=!!pose&&pose.alpha>0;
    if(!node.visible)return;
    const {cx,cy,r,cam}=rect;
    node.position.set((coin.x-cx)/r,pose.height,(coin.y-cy)/r);
    // Board rotation is clockwise in screen coordinates, inverse of Pixi yaw.
    node.rotation.y=Math.atan2(cam.tx,cam.tz)-pose.angle;
  }
  return {update,texture,trim,destroy};
}

// Prime at most one copy while quiet. An impact always takes priority.
// If a live draw already populated this renderer's cache, don't report an
// idle-time cache hit as another texture start.
export function coinPrimer(coins,renderer,signal,preload){
  if(!coins||!renderer.gpu?.device||!renderer.texture?.initSource||
     globalThis.matchMedia?.('(pointer: coarse)')?.matches)return;
  let queued,prepared,ticket;
  function cancel(){
    if(ticket!=null)(globalThis.cancelIdleCallback??clearTimeout)(ticket);
    ticket=queued=undefined;
  }
  function run(deadline){
    const image=queued;
    ticket=queued=undefined;
    if(!image||signal.aborted||globalThis.document?.hidden||deadline&&deadline.timeRemaining()<3)return;
    prepared=image;
    try{
      const {source}=coins.texture(image);
      if(!source._gpuData?.[renderer.uid]?.gpuTexture)warmSource(renderer,source,preload);
    }catch{/* The authorised draw can still prepare the original artwork. */}
  }
  function plan(image,busy){
    if(queued&&(queued!==image||busy))cancel();
    if(busy||!image||image===queued||image===prepared||image.complete===false||signal.aborted)return;
    queued=image;
    ticket=globalThis.requestIdleCallback?requestIdleCallback(run):setTimeout(run,0);
  }
  return {plan,cancel};
}
