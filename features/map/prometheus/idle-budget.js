// Idle has a separate local budget. Do not feed the intentional idle gaps
// into the attack sampler. Downgrade quickly, recover with hysteresis.
export function idleBudget(){
  let level=1,hot=0,cool=0,count=0,pressure=0;
  return {
    get rate(){return [8,10,12][level];},
    get width(){return level===0?256:368;},
    get overloaded(){return pressure>=6;},
    get frames(){return count;},
    sample(render,elapsed){
      count++;
      pressure=level===0&&(render>55||elapsed>110)?pressure+1:0;
      if(render>50||elapsed>110){level=0;hot=cool=0;return;}
      hot=render>20||elapsed>44?hot+1:0;
      cool=render<10&&elapsed<18?cool+1:0;
      if(hot>=3){level=Math.max(0,level-1);hot=cool=0;}
      if(cool>=30){level=Math.min(2,level+1);hot=cool=0;}
    }
  };
}
