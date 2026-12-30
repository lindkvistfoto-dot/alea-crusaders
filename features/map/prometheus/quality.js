// Device-local limits. A preset caps work, it never forces a slow device
// to draw faster. Rendering times are independent of network/game timing.
export const widths=[256,368,560];
// A density is pixels per map radius, not per actor. Bound both dimensions
// even when the party splits across the entire map.
const scene=(label,fps,density,limit,shadows,options)=>({
  label:'3D · '+label,max:density<96?1:2,fps:30,idle:true,pixi:{fps,density,limit,shadows,...options}
});
export const presets=Object.freeze({
  base3d:scene('Bas',30,64,1280,false),
  high3d:scene('Hög',60,96,1920,false),
  real3d:scene('Realism',60,144,2560,'high',{battleLyraMax:true}),
  film3d:scene('Film',60,192,3840,'ultra',{battleLyraMax:true}),
  // Ultra renders on every animation frame. 60 is the meter's reference.
  max3d:scene('Astrid MAX',60,192,Infinity,'ultra',{astridMax:true,lyraMax:true,evalinMax:true,guardMax:true,elementMax:true,fireMax:true,terrainMax:true}),
  auto:{label:'Auto',max:2,fps:30,idle:true},
  medium:{label:'Mellan',max:1,fps:30,idle:true},
  low:{label:'Sparläge',max:0,fps:20,idle:false},
  flat:{label:'2D',max:-1,fps:0,idle:false}
});
export const validMode=value=>Object.hasOwn(presets,value)?value:'auto';

// Keep the full reference preset intact for portraits, the lab and camera 2.
// The same board key lets exploration and combat hand off a warm renderer.
const optimizedMax=Object.freeze({...presets.max3d.pixi,board151:true,evalinBoard:'max'});
const optimizedReal=Object.freeze({...presets.real3d.pixi,evalinBoard:'real'});
export function boardProfile(mode){
  return mode==='max3d'?optimizedMax:mode==='real3d'?optimizedReal:presets[validMode(mode)].pixi;
}

// The isolated camera trial can run either mobile path on the same device.
// In play, keep the full desktop, Film and second camera policies.
export function mobileBoard(profile){
  if(profile.camera2||!(profile.board151||profile.evalinBoard))return false;
  return profile.mobileBoard155??(globalThis.matchMedia?.('(pointer: coarse)')?.matches===true);
}

export function adaptiveQuality(preference){
  const mode=validMode(preference),{max,fps,idle}=presets[mode];
  let level=Math.min(max,1),hot=0,cool=0,steps=0,measured=0,total=0;
  let fast=0,misses=0,boost=false;
  let calibrated=false,hold=0,pressure=0,reason=null;
  function set(next){
    if(next!==level){
      level=next;
      steps++;
      hold=10;
    }
    hot=cool=pressure=fast=misses=0;
    boost=false;
  }
  return {
    get hexLevel(){return calibrated||steps?level:max;},
    get ceiling(){return widths[max]??0;},
    get width(){return widths[level]??0;},
    get flat(){return level<0;},
    get idle(){return idle&&level>=0;},
    get fps(){return level<0?0:boost?60:fps;},
    // Median cost of warm poses at the middle resolution. Exclude cold JIT.
    warm(samples){
      if(calibrated||max<1||samples.length<3||!samples.every(x=>Number.isFinite(x)&&x>=0))return;
      const middle=[...samples].sort((a,b)=>a-b)[samples.length>>1];
      level=Math.min(max,middle<12?2:middle<=29?1:0);
      calibrated=true;
    },
    begin(){
      // Upgrade only at a cut. A short good burst should not cause oscillation.
      if(level>=0&&level<max&&cool>=14)set(level+1);
      // Require actual painted frames and a sufficiently fast refresh. A
      // fast warm-up on its own says nothing about display or copy costs.
      if(fast>=20)boost=true;
      fast=misses=hot=0;
    },
    sample(render,elapsed,gap,interval=0){
      if(level<0||![render,elapsed,gap].every(x=>Number.isFinite(x)&&x>=0))return;
      measured++;total+=render;
      fast=level===2&&gap>0&&gap<18.5&&interval>0&&interval<40&&render<10&&elapsed<12?fast+1:0;
      if(boost){
        misses=gap>21||elapsed>15||interval>24?misses+1:0;
        if(misses>=3){
          // Give up the extra frames before reducing the model detail.
          boost=false;fast=hot=misses=0;
        }
      }
      const severe=render>72||elapsed>100||gap>95;
      const late=render>25||elapsed>31||gap>44;
      const headroom=render<(level===0?13:12)&&elapsed<25&&gap<37;
      hot=late?hot+1:0;
      cool=headroom&&!hold?cool+1:0;
      if(hold)hold--;
      if(level>0&&(severe||hot>=3))set(level-1);
      else if(level===0){
        // A single stutter or a normal 20 fps frame must never force 2D.
        pressure=render>48||elapsed>64||gap>80?pressure+1:0;
        if(pressure>=6)this.fallback('slow');
      }
    },
    fallback(why){
      if(level<0)return;
      reason=why;
      set(-1);
    },
    snapshot(){
      return {mode,reason,width:this.width,fps:this.fps,changes:steps,frames:measured,meanRenderMs:measured?total/measured:0};
    }
  };
}
