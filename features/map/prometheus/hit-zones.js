import {flameAnchor,flameZone} from './fire-impact.js';
// Display only. The confirmed action supplies the anatomical side. Each
// anchor is [joint,x,y,z] on the actual mesh in that joint's bind space.
// Never use projected weapon position or the camera to resolve a hit.
const astrid={
  head:[67,0,1.612,.182],chest:[71,.004,1.265,.159],abdomen:[71,.003,1.033,.130],
  left_arm:[8,.262,1.238,.023],right_arm:[28,-.255,1.247,.014],
  left_leg:[47,.153,.646,.115],right_leg:[51,-.134,.644,.116]
};
const guard={
  head:[6,.001,1.716,.137],chest:[4,-.008,1.364,.143],abdomen:[0,0,1.022,.166],
  left_arm:[13,.214,1.248,.031],right_arm:[22,-.214,1.249,.031],
  left_leg:[8,.109,.577,.045],right_leg:[17,-.110,.578,.045]
};
// Gravgast 39's source is Z-up. The palette already contains that basis
// change and the creature's scale. No legs on this rig.
const grave={
  head:[4,0,.603,2.029],chest:[2,-.035,.172,1.562],abdomen:[1,.015,.061,1.109],
  left_arm:[6,-.579,.212,1.629],right_arm:[49,.579,.212,1.628]
};
// The companion rigs use metres and Z-up before their palette conversion.
const lyra={head:[8,0,0,1.56],chest:[30,0,-.1,1.29],abdomen:[28,0,-.1,1],
  left_arm:[52,.19,0,1.22],right_arm:[32,-.22,0,1.23],left_leg:[5,.1,0,.32],right_leg:[2,-.11,0,.32]};
const evalin={head:[5,0,0,1.05],chest:[2,0,0,.83],abdomen:[0,0,0,.59],
  left_arm:[9,.15,0,.87],right_arm:[26,-.15,0,.87],left_leg:[13,.1,0,.33],right_leg:[30,-.1,0,.33]};
const rigs=new Map([['lyra',lyra],['evalin',evalin],['astrid',astrid],['guard',guard],['grave',grave]]);
const opposite={left_arm:'right_arm',right_arm:'left_arm',left_leg:'right_leg',right_leg:'left_leg'};

export function bindZone(model,kit='right-dual',key){
  const rig=rigs.get(model);
  if(!rig||typeof key!=='string'||!Object.hasOwn(rig,key))return null;
  // The Y/Z swap in pixi-grave reverses handedness. Its authored .R arm
  // now occupies +X, the character's anatomical left when facing +Z.
  if(model==='lyra'||model==='evalin')return kit==='mirror'?opposite[key]||key:key;
  if(model==='grave')return opposite[key]||key;
  // Astrid mirrors her node, the guard mirrors the joint matrices. The
  // first hand in the kit belongs to Astrid even for an incoming attack.
  const left=kit.startsWith('left-');
  const mirrored=model==='astrid'?left:left===kit.includes('-same-');
  return mirrored?(opposite[key]||key):key;
}

function parryAnchor(model,kit,item){
  if(model==='astrid'){
    if(item==='shield')return [72,.445,.981,.115];
    if(item==='weapon')return [70,-.396,1.782,.367];
  }
  if(model==='guard'){
    if(item==='shield')return [14,.323,.948,.042];
    // The guard's sword meets the cut farther up the blade on a same-hand duel.
    if(item==='weapon')return [25,-.213,.777,.687*(kit.includes('-same-')?.45:.25)];
  }
}

export function skinned(m,[joint,x,y,z]){
  const i=16*joint;
  return {
    x:m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12],
    y:m[i+1]*x+m[i+5]*y+m[i+9]*z+m[i+13],
    z:m[i+2]*x+m[i+6]*y+m[i+10]*z+m[i+14]
  };
}

// Read the palette after reaction, recoil or falling, before the next
// render. This samples one joint only, without touching shared geometry.
export function hitContact(p,actor){
  const dt=p.t-p.beat;
  const fire=p.model==='fire'&&p.impact&&!p.wound&&p.kind==='hit';
  if(!p.shown||!p.wound&&(!p.target||!(dt>=0&&dt<(fire?.87:.41))))return null;
  const parry=!p.wound&&p.kind==='parry';
  if(!p.wound&&!parry&&p.kind!=='hit'&&p.kind!=='down')return null;
  const kit=p.kit||'right-dual';
  const zone=p.wound?p.cameraZone:p.hitZone;
  const key=fire?flameZone(zone):parry?null:bindZone(p.model,p.data?.mirror?'mirror':kit,zone);
  const anchor=fire?flameAnchor(key):parry?parryAnchor(p.model,kit,p.defense):key&&rigs.get(p.model)[key];
  const m=actor.palette??actor.skeleton?.inverseBindMatrices??
    actor.node.children[0]?.skeleton?.inverseBindMatrices;
  const bound=anchor&&m&&m.length>=16*(anchor[0]+1);
  // Unknown profiles get the generic impact only. The node carries both
  // elevation and elemental scale, so neither should be applied twice.
  const scale=p.model==='grave'?1.65:p.model==='evalin'?.68:1;
  const local=bound?skinned(m,anchor):{x:0,y:1.25*scale,z:.42*scale};
  const {x,y,z}=actor.node.toGlobal(local);
  return {x,y,z,zone:bound&&key?(fire?key:zone):null,item:bound&&parry?p.defense:null};
}
