// A deterministic stream of local events. Deliver by replay time so a
// missed tick does not turn a delayed roll into a second random outcome.
const rolls=[6,17,4,8,2,14,9,3];
export function snapshot(t){
  const turn=Math.floor(t/2500),waiting=t%2500<160;
  const delivered=turn-Number(waiting);
  return {turn,waiting,roll:delivered<0?null:rolls[delivered%rolls.length]};
}

export function createPanel(ui,actors,select){
  const buttons=new Map();
  let focus,previous=-1;
  for(const a of actors){
    const button=document.createElement('button');
    button.textContent=a.name_snapshot;
    button.addEventListener('click',()=>select(a.id));
    buttons.set(a.id,button);
    ui.actors.append(button);
  }
  function showRoll(value){
    ui.dice.textContent=value??'T20';
    if(value)ui.dice.classList.add('roll');
  }
  ui.dice.addEventListener('animationend',()=>ui.dice.classList.remove('roll'));
  ui.dice.addEventListener('click',()=>showRoll(1+Math.floor(Math.random()*20)));
  return {
    reset(enabled,manual){
      ui.panel.hidden=!enabled;
      ui.guide.hidden=enabled;
      ui.dice.disabled=!manual;
      previous=-1;focus=null;
      ui.action.textContent=ui.sync.textContent='';
      showRoll();
      for(const b of buttons.values()){
        b.disabled=!manual;
        b.setAttribute('aria-pressed','false');
      }
    },
    show(frame,t){
      if(focus!==frame.focus){
        buttons.get(focus)?.setAttribute('aria-pressed','false');
        focus=frame.focus;
        buttons.get(focus)?.setAttribute('aria-pressed','true');
      }
      if(ui.action.textContent!==frame.event)ui.action.textContent=frame.event;
      const {turn,waiting,roll}=snapshot(t);
      const key=2*turn+Number(!waiting);
      if(key===previous)return;
      previous=key;
      ui.sync.textContent='Simulerad synk · '+(waiting?'väntar på slag':'slag '+(turn+1)+' · T20');
      if(!waiting)showRoll(roll);
    }
  };
}
