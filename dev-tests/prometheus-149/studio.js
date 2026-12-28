import {swordTempo} from '../../features/map/prometheus/sword-tempo.js';

// Keep authored time in the rig and shared links, even when changing speed.
// One clock retimes the pair, camera, contact marker and scrubber together.
export const speeds=Object.freeze([.25,.5,1,1.25,1.5,1.75,2]);
const labels=['¼×','½×','1×','1,25×','1,5×','1,75×','2,0×'];
const rest=.36;
const combatClock=clip=>clip.tempo??swordTempo(clip);
const activeRate=state=>state.compare&&state.take==='a'?1:state.speed;

export function studioSettings(query,clip){
  const compare=query.get('compare')==='1';
  const raw=query.get('speed');
  const value=Number(raw?.replace(',','.'));
  const combat=clip&&combatClock(clip)&&(raw==null||raw==='combat');
  const speed=combat?'combat':speeds.includes(value)&&(!compare||value!==1)?value:compare?1.5:1;
  return {speed,compare,take:compare&&query.get('take')==='b'?'b':'a'};
}

export function timeline(clip,speed){
  if(speed==='combat'){
    const curve=combatClock(clip);
    if(curve)return curve;
    speed=1;
  }
  return {duration:clip.duration/speed,playTime:t=>t/speed,sourceTime:t=>t*speed};
}

// Don't commit a frame until the renderer has both models ready.
export function advance(clip,time,elapsed,repeat,state){
  const {compare,take,held=0}=state;
  if(!elapsed)return {time,take,held};
  const clock=timeline(clip,activeRate(state));
  const next=clock.playTime(time)+elapsed;
  if(next<clock.duration)return {time:clock.sourceTime(next),take,held:0};
  if(!repeat&&(!compare||take==='b'))return {time:clip.duration,take,held:0,stop:true};
  const extra=next-clock.duration;
  if(!compare){
    const start=clip.id==='guard'?clock.playTime(clip.peak):0;
    return {time:clock.sourceTime(start+extra),take,held:0};
  }
  const wait=held+extra;
  if(wait<rest)return {time:clip.duration,take,held:wait};
  return {time:0,take:take==='a'?'b':'a',held:0};
}

export function speedStudio(query,initial,onChange){
  const speed=document.getElementById('speed'),toggle=document.getElementById('compare');
  const takes=document.getElementById('takes'),b=document.getElementById('takeB');
  const state=studioSettings(query,initial);
  const combat=new Option('Strid','combat');
  combat.title='Ansats 1,4× · Acceleration 1,6× · Hugg 1,75× · Inbromsning 1,5× · Gard 1,35×';
  speed.add(combat);
  speeds.forEach((value,i)=>speed.add(new Option(labels[i],String(value))));
  let auto=state.speed==='combat'||(!query.has('speed')&&!state.compare);
  function display(){
    speed.value=String(state.speed);
    speed.title=state.speed==='combat'?combat.title:'Fast hastighet';
    toggle.setAttribute('aria-pressed',String(state.compare));
    takes.hidden=!state.compare;
    takes.dataset.active=state.take;
    const label=state.speed==='combat'?combat.text:labels[speeds.indexOf(state.speed)];
    b.textContent='B · '+label;
    takes.setAttribute('aria-label',state.take==='a'?'A i normal fart':'B i '+label);
  }
  function reset(){
    state.held=0;
    state.take='a';
    display();
  }
  speed.onchange=()=>{
    auto=speed.value==='combat';
    state.speed=auto?'combat':Number(speed.value);
    if(state.speed===1)state.compare=false;
    if(state.compare)display();
    else reset();
    onChange(false);
  };
  toggle.onclick=()=>{
    state.compare=!state.compare;
    if(state.compare&&state.speed===1){
      auto=!combat.disabled;
      state.speed=auto?'combat':1.5;
    }
    reset();
    onChange(state.compare);
  };
  return {
    select(clip){
      combat.hidden=combat.disabled=!combatClock(clip);
      if(auto){
        state.speed=combat.disabled?1:'combat';
        if(combat.disabled)state.compare=false;
      }
      display();
    },
    reset,
    get firstTake(){return state.compare&&state.take==='a';},
    clock:clip=>timeline(clip,activeRate(state)),
    duration:clip=>timeline(clip,auto?'combat':state.speed).duration,
    frame:(clip,time,elapsed,repeat)=>advance(clip,time,elapsed,repeat,state),
    commit(next){
      state.held=next.held;
      if(state.take!==next.take){state.take=next.take;display();return true;}
    },
    write(params,paused){
      if(state.speed!==1||!auto)params.set('speed',String(state.speed));
      if(state.compare)params.set('compare','1');
      if(paused&&state.take==='b')params.set('take','b');
    }
  };
}
