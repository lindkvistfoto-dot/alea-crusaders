// Device-local limits. A preset caps work, it never forces a slow device
// to draw faster. Rendering times are independent of network/game timing.
export const widths=[256,368,560];
export const presets=Object.freeze({
  auto:{label:'Auto',max:2,fps:30,idle:true},
  medium:{label:'Mellan',max:1,fps:30,idle:true},
  low:{label:'Sparläge',max:0,fps:20,idle:false},
  flat:{label:'2D',max:-1,fps:0,idle:false}
});
export const validMode=value=>Object.hasOwn(presets,value)?value:'auto';

export function adaptiveQuality(preference){
  const mode=validMode(preference),{max,fps,idle}=presets[mode];
  let level=Math.min(max,1),hot=0,cool=0,steps=0,measured=0,total=0;
  let calibrated=false,hold=0,pressure=0,reason=null;
  function set(next){
    if(next!==level){
      level=next;
      steps++;
      hold=10;
    }
    hot=cool=pressure=0;
  }
  return {
    get hexLevel(){return calibrated||steps?level:max;},
    get ceiling(){return widths[max]??0;},
    get width(){return widths[level]??0;},
    get flat(){return level<0;},
    get idle(){return idle&&level>=0;},
    get fps(){return level<0?0:fps;},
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
      hot=0;
    },
    sample(render,elapsed,gap){
      if(level<0||![render,elapsed,gap].every(x=>Number.isFinite(x)&&x>=0))return;
      measured++;total+=render;
      const severe=render>72||elapsed>100||gap>95;
      const late=render>25||elapsed>31||gap>44;
      const headroom=render<(level===0?13:12)&&elapsed<25&&gap<29;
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
