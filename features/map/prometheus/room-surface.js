import {groundMatrix,screenPoint} from './pixi-camera.js';
import {sharedGround} from './shared-ground.js';
import {applyMask} from './scene-mask.js';
import {explorationArt} from './room-actors.js';
import {areaPoints,validPolygon} from '../polygon-edit-geometry.js';

// Keep the original SVG layer in the same transformed plane as the raster.
// Clip the sibling GPU canvas using only the player's discovered polygons.
export function roomSurface(v,viewport){
  const ground=sharedGround(viewport,true,v.gaia),art=explorationArt();
  const doc=viewport.ownerDocument;
  const holder=doc.createElement('div');
  holder.setAttribute('aria-hidden','true');holder.setAttribute('data-room-overlay','');
  holder.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:4';
  let last,previous,known=[],mask;
  function clear(){
    art.clear();holder.remove();ground(null);
    delete v.layer.prometheusProjection;
    last=previous=mask=null;known=[];
  }
  function show(canvas,ready,cam,areas){
    if(canvas.parentElement!==holder)holder.append(canvas);
    if(holder.parentNode!==viewport)viewport.append(holder);
    const changed=!last||['cw','ch','cx','cy','tx','tz','k','mid','D','s','F','ortho','r'].some(k=>last[k]!==cam[k]);
    if(changed){
      const values=groundMatrix(cam),matrix='matrix3d('+values.join(',')+')';
      if(previous!==matrix||v.gaia)ground(matrix,values,cam);
      previous=matrix;
    }
    const records=v.gm?[]:areas.filter(a=>a.status==='explored'&&a.player_visible!==false&&
      a.visible_to_players!==false&&(!a.map_id||a.map_id===v.map.id));
    const refresh=!last||records.length!==known.length||records.some((a,i)=>a.shape_data!==known[i]);
    if(!v.gm&&refresh){
      known=records.map(a=>a.shape_data);
      mask={children:records.map(areaPoints).filter(points=>validPolygon(points)).map(points=>({
        points:points.map(([x,y])=>({x,y}))
      }))};
    }
    if(changed||refresh)applyMask(holder,mask,cam);
    last=cam;
    v.layer.prometheusProjection={mode:cam.near?(cam.face?'portrait':'duel'):'fight',camera:cam.mode,
      point(x,y){
        const box=v.layer.viewBox.baseVal;
        const lens=cam.near?cam:{...cam,cx:box.x+box.width/2,cy:box.y+box.height/2};
        return screenPoint(lens,holder.getBoundingClientRect(),x,y,cam.viewWidth/box.width);
      }};
    art.show(ready,cam);
  }
  return {show,clear};
}
