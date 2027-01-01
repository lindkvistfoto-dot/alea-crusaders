import {tileSource} from './tile-source.js';
import {Texture} from 'pixi.js';
import {FlatMaterial,Geometry3D,Mesh3D} from '@pixi/3d';
import {sigilCanvas,sigilImage,sigilFrame} from '../casting-sigil.js';
import {coinPose,END} from './coin.js';
import {secondCoin} from './second-coin.js';
import {terrainInlay} from './terrain-inlay.js';
import {figureToken} from './figure-picking.js';

const palette={
  emerald:['#035641','#25eb9a','#caffdf'],
  ruby:['#761626','#ff4659','#ffd0a8'],
  sapphire:['#163d86','#39baff','#d9faff'],
  turn:['#86471c','#ffbe38','#fff4bd']
};
const point=(i,r=1)=>[Math.sin(i*Math.PI/3)*r,-Math.cos(i*Math.PI/3)*r];
export function glint(t){
  const u=(t%7800)*6/7800,i=Math.floor(u),a=point(i),b=point(i+1);
  return a.map((v,j)=>v+(b[j]-v)*(u-i));
}
function stamp(name,focused){
  if(name==='wheel'||name==='web')return sigilCanvas(name);
  const c=document.createElement('canvas');
  c.width=c.height=384;
  const g=c.getContext('2d',{willReadFrequently:true});
  g.translate(192,192);
  if(name==='spark'||name==='shadow'){
    const glow=g.createRadialGradient(0,0,0,0,0,192);
    glow.addColorStop(0,name==='spark'?'#ffffff':'#130a05cc');
    glow.addColorStop(.55,name==='spark'?'#ffbf2945':'#130a0590');
    glow.addColorStop(1,name==='spark'?'#ffbf2900':'#130a0500');
    g.fillStyle=glow;g.fillRect(-192,-192,384,384);return c;
  }
  const [ink,gem,edge]=palette[name];
  g.lineJoin=g.lineCap='round';
  function stroke(points,color,width,fill){
    g.beginPath();
    for(const [x,y] of points)g.lineTo(x,y);
    if(fill){g.fillStyle=fill;g.fill();}
    g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  const hex=r=>Array.from({length:7},(_,i)=>point(i,r));
  g.shadowColor=gem;g.shadowBlur=name==='turn'?13:7;
  stroke(hex(165),ink,8);
  stroke(hex(165),gem,4);
  g.shadowBlur=0;
  stroke(hex(165),edge,1.35);
  // Keep the team colour on the outer edge. Bake selection into the same
  // terrain ribbon so a sword or a boot can occlude it like the turn ring.
  stroke(hex(156),focused?'#ffd477':gem,focused?5:name==='turn'?2:1.2);
  for(let i=0;i<6;i++){
    const d=name==='turn'?14:9;
    stroke([[-23,-151],[0,-164],[23,-151]],edge,2);
    stroke([[0,-165-d],[d*.64,-165],[0,-165+d],[-d*.64,-165],[0,-165-d]],edge,1.7,ink);
    stroke([[0,-169],[0,-161]],gem,3);
    if(name==='ruby')stroke([[-6,-149],[0,-141],[6,-149]],gem,2.7);
    if(name==='sapphire')stroke([[-6,-148],[0,-143],[6,-148],[0,-138]],edge,1.7);
    if(name==='turn')for(const s of [-1,1])stroke([[s*27,-149],[s*44,-139]],edge,3);
    g.rotate(Math.PI/3);
  }
  return c;
}
// Cache the occupied-cell offsets on the SVG marker, never on a combatant.
// A new SVG (or direct turn marker) gets a fresh footprint.
const offsets=new WeakMap();
// Focus polygons are created with the token and replaced with its SVG.
const focusCells=new WeakMap();
function focusPolygons(token){
  if(!focusCells.has(token))focusCells.set(token,token.querySelectorAll(':scope > [data-figure-hex]'));
  return focusCells.get(token);
}
export function footprint(marker,x,y,polygons){
  if(offsets.has(marker))return offsets.get(marker);
  const points=[];
  for(const polygon of polygons??marker.querySelectorAll('polygon')){
    const list=polygon.points;
    if(list?.numberOfItems!==6)continue;
    let a=0,b=0;
    for(let i=0;i<6;i++){const p=list.getItem(i);a+=p.x/6;b+=p.y/6;}
    if(!points.some(([u,v])=>Math.hypot(u+x-a,v+y-b)<.01))points.push([a-x,b-y]);
  }
  offsets.set(marker,points);
  return points;
}
export function boardInlays(view){
  const skins=new Map(),coins=[];
  let map,fallen=[],geometry;
  function materialFor(name,focused=false){
    const key=focused?name+'-focus':name;
    let skin=skins.get(key);
    if(!skin){
      const source=tileSource(stamp(name,focused),'Inlay '+key,true);
      const texture=new Texture({source});
      const material=new FlatMaterial({baseColorTexture:texture,alphaMode:'blend',doubleSided:true});
      skin={texture,material,nodes:[],ribbons:[],count:0};skins.set(key,skin);
    }
    return skin;
  }
  const pending=['wheel','web','sapphire','shadow'];
  const svg=['wheel','web','center','light','crown','sparks'];
  function warm(renderer){
    if(!pending.length){
      if(!svg.length)return false;
      sigilImage(svg.shift());
      return true;
    }
    const name=pending.shift();
    const skin=materialFor(name);
    if(renderer?.gpu?.device)renderer.texture.initSource(skin.texture.source);
    return true;
  }
  function place(name,x,y,z,r,angle=0,focused=false){
    const skin=materialFor(name,focused);
    geometry??=new Geometry3D({positions:new Float32Array([-1,0,-1,1,0,-1,1,0,1,-1,0,1]),
      uvs:new Float32Array([0,0,1,0,1,1,0,1]),indices:new Uint16Array([0,2,1,0,3,2])});
    const i=skin.count++;
    let node=skin.nodes[i];
    if(!node){
      if(Object.hasOwn(palette,name))skin.ribbons[i]=terrainInlay();
      node=new Mesh3D({geometry:skin.ribbons[i]?.geometry??geometry,material:skin.material,castShadow:false,receiveShadow:false});
      view.root.addChild(node);skin.nodes.push(node);
    }
    node.visible=true;node.position.set(x,y,z);node.scale.set(r,1,r);node.rotation.y=angle;
    return skin.ribbons[i];
  }
  function update(rect,ready,surface){
    for(const skin of skins.values())skin.count=0;
    let used=0;
    const {board,cam,r,cx,cy}=rect;
    if(board&&cam){
      const {svg,now,image,visible}=board;
      const height=(x,z)=>surface?.(x/r,z/r)??0;
      if(map!==svg){
        map=svg;
        fallen=Array.from(svg.querySelectorAll?.('.combat-token-group.defeated[data-token-id] [data-icarus]')||[]);
      }
      for(const p of ready){
        const visual=p.visual,token=visual?.closest?.('.combat-token-group');
        if(!token||!p.shown||!visible(p)||p.kind==='down'&&p.target)continue;
        const marker=token.querySelector('[data-living-marker="turn"]')||token.querySelector('[data-living-marker]');
        // The SVG focus polygon is a fallback, not a second highlight on
        // top of the model. It also supplies the footprint with teams off.
        const focus=board.focus&&board.focus===p.id&&figureToken(p,svg)===token?focusPolygons(token):null;
        const tone=marker?.dataset.livingMarker??(focus?.length?'turn':null);
        if(Object.hasOwn(palette,tone)){
          const cells=footprint(marker??token,+visual.dataset.x,+visual.dataset.y,marker?null:focus);
          for(const [dx,dy] of cells){
            const x=(p.x+dx-cx)/r,z=(p.y+dy-cy)/r;
            const ribbon=place(tone,x,0,z,1.1,0,tone!=='turn'&&!!focus?.length);
            ribbon.fit(surface,(p.x+dx)/r,(p.y+dy)/r);
            if(marker&&tone==='turn'&&!marker.hasAttribute('data-still')&&!marker.hasAttribute('data-no-glow')){
              const [u,v]=glint(now);place('spark',x+.945*u,ribbon.sparkle(now)+.005,z+.945*v,.135);
            }
          }
          if(cells.length){
            if(marker)board.markers.add(marker);
            if(focus)for(const polygon of focus)board.markers.add(polygon);
          }
        }
        const rune=visual.dataset.preparing==='1'&&visual.querySelector('[data-casting-rune]');
        if(rune){
          const f=sigilFrame((now-Number(visual.dataset.sigilStart??now-1000))/1000,null,false);
          const x=(p.x-cx)/r,z=(p.y-cy)/r,y=height(p.x,p.y)+.055;
          place('wheel',x,y,z,1.42*f.size,-f.rotation*Math.PI/180);
          place('web',x,y+.004,z,1.42*f.size,f.rotation*.82*Math.PI/180);
          board.markers.add(rune);
        }
      }
      if(image)for(const visual of fallen){
        const id=visual.parentNode?.dataset?.tokenId;
        if(!id||!visual.isConnected||!visual.querySelector('image[data-arcane-coin]')||!visible({id,visual,x:+visual.dataset.x,y:+visual.dataset.y}))continue;
        const x=+visual.dataset.x,y=+visual.dataset.y;
        if(!Number.isFinite(x+y))continue;
        const victim=ready.find(p=>p.id===id&&(p.fallingCompanion||p.kind==='down'&&p.target));
        if(victim?.fallingCompanion)continue;
        const pose=coinPose(victim?victim.t:END);
        board.markers.add(visual);
        if(!pose)continue;
        const ground=height(x,y);
        place('shadow',(x-cx)/r,ground+.026,(y-cy)/r,1.04*pose.spread);
        const coin=coins[used]??=secondCoin(view);
        used++;
        coin.update({cam,cx,cy,r,coin:{image,x,y,pose:{...pose,height:pose.height+ground+.028}}});
      }
    }
    for(let i=used;i<coins.length;i++)coins[i].update({});
    for(const skin of skins.values())for(let i=skin.count;i<skin.nodes.length;i++)skin.nodes[i].visible=false;
  }
  function destroy(){
    for(const coin of coins)coin.destroy();
    for(const {nodes,ribbons,material,texture} of skins.values()){
      for(const node of nodes)node.destroy({geometry:false,material:false});
      for(const ribbon of ribbons)ribbon.geometry.destroy(true);
      material.destroy();texture.destroy(true);
    }
    geometry?.destroy();skins.clear();coins.length=0;map=null;fallen=[];
  }
  return {update,destroy,warm};
}
