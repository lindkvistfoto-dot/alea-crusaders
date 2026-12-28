// Only the rehearsal clock changes speed. Both fighters, the camera and
// the scrubber keep using the same position in the original clip.
export const speeds=Object.freeze([.25,.5,1,1.25,1.5,1.75,2]);
const labels=['¼×','½×','1×','1,25×','1,5×','1,75×','2,0×'];
const rest=.36;

export function studioSettings(query){
  const compare=query.get('compare')==='1';
  const value=Number(query.get('speed')?.replace(',','.'));
  const speed=speeds.includes(value)&&(!compare||value!==1)?value:compare?1.5:1;
  return {speed,compare,take:compare&&query.get('take')==='b'?'b':'a'};
}

// Propose a frame without advancing state while the renderer loads a model.
// The pause between takes lasts the same wall time at every playback rate.
export function advance(clip,time,elapsed,repeat,{speed,compare,take,held=0}){
  const rate=compare&&take==='a'?1:speed;
  const next=time+elapsed*rate;
  if(!elapsed||next<clip.duration)return {time:next,take,held:elapsed?0:held};
  if(!repeat&&(!compare||take==='b'))return {time:clip.duration,take,held:0,stop:true};
  if(!compare){
    const start=clip.id==='guard'?clip.peak:0;
    return {time:start+next-clip.duration,take,held:0};
  }
  const wait=held+(next-clip.duration)/rate;
  if(wait<rest)return {time:clip.duration,take,held:wait};
  return {time:0,take:take==='a'?'b':'a',held:0};
}

export function speedStudio(query,onChange){
  const speed=document.getElementById('speed'),toggle=document.getElementById('compare');
  const takes=document.getElementById('takes'),b=document.getElementById('takeB');
  const state=studioSettings(query);
  speeds.forEach((value,i)=>speed.add(new Option(labels[i],String(value))));
  function display(){
    speed.value=String(state.speed);
    toggle.setAttribute('aria-pressed',String(state.compare));
    takes.hidden=!state.compare;
    takes.dataset.active=state.take;
    const label=labels[speeds.indexOf(state.speed)];
    b.textContent='B · '+label;
    takes.setAttribute('aria-label',state.take==='a'?'A i normal fart':'B i '+label);
  }
  function reset(){
    state.held=0;
    state.take='a';
    display();
  }
  speed.onchange=()=>{
    state.speed=Number(speed.value);
    if(state.speed===1)state.compare=false;
    if(state.compare)display();
    else reset();
    onChange(false);
  };
  toggle.onclick=()=>{
    state.compare=!state.compare;
    if(state.compare&&state.speed===1)state.speed=1.5;
    reset();
    onChange(state.compare);
  };
  display();
  return {
    reset,
    get firstTake(){return state.compare&&state.take==='a';},
    frame:(clip,time,elapsed,repeat)=>advance(clip,time,elapsed,repeat,state),
    commit(next){
      state.held=next.held;
      if(state.take!==next.take){state.take=next.take;display();}
    },
    write(params,paused){
      if(state.speed!==1)params.set('speed',String(state.speed));
      if(state.compare)params.set('compare','1');
      if(paused&&state.take==='b')params.set('take','b');
    }
  };
}
