import {cameras} from '../prometheus/pixi-camera.js';

const slots=[1,2,3,4];
const validId=id=>typeof id==='string'&&id.trim().length>0;
const finite=Number.isFinite;

// Adventure and a shared fight use the same centre-relative transform.
// A separate scene uses absolute SVG coordinates and its own zoom limits.
function transform(view,separate){
  if(!view||!finite(view.x)||!finite(view.y))return;
  const {x,y,scale,zoom}=view;
  if(separate){
    if(x>=0&&y>=0&&finite(zoom)&&zoom>=1&&zoom<=8)return {x,y,zoom};
  }else if(finite(scale)&&scale>0&&finite(x/scale)&&finite(y/scale)){
    return {x,y,scale,fitted:false};
  }
}

function lens({camera,yaw,pitch}){
  if(typeof camera!=='string'||!Object.hasOwn(cameras,camera)||!finite(yaw)||yaw<0||yaw>2*Math.PI)return;
  if(pitch!=null&&(!finite(pitch)||pitch<20||pitch>90))return;
  return {camera,yaw,pitch:pitch??undefined};
}

// One key per slot, so a save cannot clobber changes to a different
// view in another tab. Only the current GM's browser keeps these values.
export function createCameraSlots({scope,menu,read,apply,storage}){
  function key(s,slot){
    if(!s||![s.user,s.campaign,s.map].every(validId)||!slots.includes(slot))return;
    return 'alea.dev.olympus.camera.v1.'+JSON.stringify([s.user,s.campaign,s.map,!!s.separate,slot]);
  }
  function load(s,slot){
    const id=key(s,slot);
    if(!id)return;
    try{
      const value=JSON.parse((storage??window.localStorage).getItem(id));
      if(!value||!validId(value.name)||value.name.length>40)return;
      const view=transform(value.view,s.separate),angle=lens(value);
      if(view&&angle)return {name:value.name,view,angle};
    }catch{}
  }
  return {
    list(){
      const s=scope();
      return slots.map(slot=>load(s,slot)?.name??null);
    },
    save(slot,label){
      const s=scope(),id=key(s,slot);
      if(!id)return false;
      const view=transform(read(),s.separate),angle=lens(menu??{camera:'map',yaw:0});
      if(!view||!angle)return false;
      const name=label?.trim().slice(0,40)||load(s,slot)?.name||'Vy '+slot;
      try{
        (storage??window.localStorage).setItem(id,JSON.stringify({name,view,...angle}));
        return true;
      }catch{return false;}
    },
    restore(slot){
      const saved=load(scope(),slot);
      if(!saved||apply(saved.view)===false)return false;
      menu?.restoreCamera(saved.angle);
      return true;
    },
    remove(slot){
      const id=key(scope(),slot);
      if(!id)return false;
      try{
        (storage??window.localStorage).removeItem(id);
        return true;
      }catch{return false;}
    }
  };
}

// Instantiate in the encounter frame. The classic script owns these
// bindings and clamps the restored viewBox to the current scene geometry.
export function separateCamera(){
  const ready=()=>!combatMovementDrag&&!combatMapPointers.size&&
    document.querySelector('#combatPage .combat-map-svg')&&combatMapViewGeometry();
  return {
    read(){return ready()?{...combatMapView}:null;},
    apply(view){
      const geometry=ready(),next=transform(view,true);
      if(!geometry||!next)return false;
      combatMapEnsureView(geometry);
      combatMapPreset=null;
      combatMapView=next;
      combatMapApplyView();
      return true;
    }
  };
}
