// Local budgets in milliseconds. Use only frames produced by this tab.
// A slow network, dice roll or remote player cannot lower local fidelity.
export const widths=[256,368,560];

export function adaptiveQuality(){
  let level=1,hot=0,cool=0,steps=0,measured=0,total=0;
  let calibrated=false,hold=0;

  function set(next){
    if(next!==level){
      level=next;
      steps++;
      hold=10;
    }
    hot=cool=0;
  }
  return {
    get width(){return widths[level];},
    // Median cost of warm poses at the middle resolution. Exclude cold JIT.
    warm(samples){
      if(calibrated||samples.length<3||!samples.every(x=>Number.isFinite(x)&&x>=0))return;
      const middle=[...samples].sort((a,b)=>a-b)[samples.length>>1];
      level=middle<12?2:middle<=29?1:0;
      calibrated=true;
    },
    begin(){
      // Upgrade only at a cut. A short good burst should not cause oscillation.
      if(level<2&&cool>=14)set(level+1);
      hot=0;
    },
    sample(render,elapsed,gap){
      if(![render,elapsed,gap].every(x=>Number.isFinite(x)&&x>=0))return;
      measured++;total+=render;
      const severe=render>72||elapsed>100||gap>95;
      // Leave time in the 33 ms action budget for transfer and compositing.
      const late=render>25||elapsed>31||gap>44;
      const headroom=render<(level===0?13:12)&&elapsed<25&&gap<29;
      hot=late?hot+1:0;
      cool=headroom&&!hold?cool+1:0;
      if(hold)hold--;
      if(level>0&&(severe||hot>=3))set(level-1);
    },
    snapshot(){
      return {width:widths[level],changes:steps,frames:measured,meanRenderMs:measured?total/measured:0};
    }
  };
}
