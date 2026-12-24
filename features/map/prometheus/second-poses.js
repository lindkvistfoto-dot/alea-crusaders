// Camera 2 only. Each choice sets a destination, never a queue of clips.
// The first two columns are fractions of the backswing and defensive guard.
const beats={
  select:[.63,0,580],
  target:[.71,.23,420],
  attack:[.83,.42,460],
  parry:[.86,.82,360],
  defence:[.89,.96,280],
  damage:[.98,.62,340]
};
const relax=[0,0,360];
const ease=t=>t<=0?0:t>=1?1:t*t*(3-2*t);

export function secondPoses(){
  let source,target,beat,since,fromDraw,fromBrace,draw,brace;
  function reset(){
    source=target=beat=undefined;
    draw=brace=0;
  }
  reset();
  function frame([a,b],phase,now,disabled){
    if(disabled||!a||a.moving||b?.moving||
       (a.model!=='astrid'&&a.model!=='guard')||
       (b&&b.model!==(a.model==='astrid'?'guard':'astrid')))return reset();
    if(a.id!==source||now<since)reset();
    const t=a.t||0;
    if(t>0){
      // Merge into the authored strike before contact. The slope stays
      // positive even from full extension. No alteration to t, hit or FX.
      if(!b?.target||target!=null&&b.id!==target||t>=1.17)return reset();
      if(brace&&t<.42)b.brace=brace*(1-ease(t/.42));
    }else{
      const next=beats[phase]||relax;
      if(next===relax&&!draw&&!brace)return reset();
      if(next!==beat||target!==b?.id){
        fromDraw=draw;
        fromBrace=target===b?.id?brace:0;
        source=a.id;target=b?.id;since=now;beat=next;
      }
      const dt=now-since;
      const blend=ease(dt/beat[2]);
      // Loosen the stance if a decision lasts several seconds. The
      // attacker and defender settle at different rates, without looping
      // a swing, a parry or any other unconfirmed result.
      const hold=ease((dt-1800)/3400);
      const ready=beat[0]*(1-.035*Math.sin(dt*.0021)**2-hold*(.06+.04*Math.sin(dt*.0027)));
      const guard=beat[1]*(1-.055*Math.sin(dt*.0016)**2-hold*(.11+.09*Math.sin(dt*.0023+.5)));
      draw=fromDraw+(ready-fromDraw)*blend;
      brace=b?fromBrace+(guard-fromBrace)*blend:0;
      if(brace)b.brace=brace;
    }
    if(draw){
      // Astrid 86 reaches the top at frame 91. Guard 04 takes a steeper
      // overhead path. Neither enters the forward cut while waiting.
      const lead=a.model==='astrid'?draw*(1.46-.58*draw):draw*.83;
      a.windup=t+lead*(1-t/1.17)**1.25;
    }
  }
  return {frame,reset};
}
