// Seconds, metres, radians. A track contains poses, never a gameplay position.
export const contact=.84, ground=1.60, drop=1.79, stamp=2.095;
export const lengthFor=k=>k==='down'?3.02:2.06;
export const sat=v=>Math.max(0,Math.min(1,v));
export const ease=v=>sat(v)**2*(3-2*sat(v));
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const f=(t,a,b)=>ease((t-a)/(b-a));
function keys(t,frames){
  for(let i=1;i<frames.length;i++){
    const [t0,p]=frames[i-1],[t1,q,mode]=frames[i];
    if(t<=t1){
      let u=sat((t-t0)/(t1-t0));
      if(mode==='drive')u=u*u;
      else if(mode==='brake')u=1-(1-u)*(1-u);
      else if(mode!=='linear')u=ease(u);
      return mix(p,q,u);
    }
  }
  return frames.at(-1)[1];
}
export function score(t,k,take='B'){
  const blocked=k==='block'||k==='bind', down=k==='down',miss=k==='miss',cut=take==='A';
  // A: almost straight to the boss. B: plant, rotate, hold, then rebound.
  const wind=f(t,.065,.51), stride=f(t,.33,.655), surge=f(t,.55,.845);
  const unwind=f(t,blocked?1.00:1.13,1.94), front=stride*(1-f(t,1.31,1.865));
  const ready=[.033,0,.919,-.12,.071,0,.14,.12,.02];
  const draw=[-.092,.016,.817,cut?.18:.61,.089,-.125,-.54,-.03,-.24];
  const lunge=[.203,.016,.75,-.421,.215,.076,.32,.16,.51];
  const a=keys(t,[[0,ready],[.52,draw],[.86,lunge],[.95,lunge],[1.24,blocked?
      [.107,.008,.804,.16,.196,-.05,-.28,-.04,-.43]:
      [.204,-.019,.741,-.607,.252,.12,.49,.21,.56]],[1.89,ready]]);
  const r=[.362,.433,1.113,.675,.207,.13];
  const cock=cut?[.22,.369,1.41,.03,.35,0]:[-.238,.637,1.536,1.345,.30,-.26];
  const line=[.422,.505,1.379,-.436,.003,.05];
  const pre=[[0,r],[.495,cock],[.612,cock],[.718,cut?[.538,.412,1.436,.10,.138,.08]:
    [.328,.692,1.56,.694,.17,-.135],'drive'],[.84,line,'linear']];
  const g=keys(t,blocked?[...pre,[.95,cut?[.725,.489,1.42,.016,.138,.12]:line],
     [1.124,[.236,.665,1.477,.398,.45,.231],'brake'],[1.36,[.255,.604,1.253,.657,.32,.216]],[1.883,r]]:
    [...pre,[.96,miss?[.769,.248,1.25,-.745,-.066,.022]:[.897,.311,1.307,-.407,.025,.02],'linear'],
     [1.161,[.784,-.156,1.077,-1.412,-.08,.106],'brake'],
     [1.341,[.684,-.17,1.014,-1.531,-.14,.21]],[1.953,r]]);
  const ag=[.358+.158*front-.18*surge*(1-unwind),-.464-.085*wind*(1-unwind),1.127-.148*front,
    .63+wind*.187,-.695,.5+.16*front,.1+.36*front];
  ag[3]=.63+(ag[3]-.63)*(1-unwind);
  const af=[[.24+.36*front,.189,.114+.155*Math.sin(Math.PI*front),.036,-.32*Math.sin(Math.PI*front)],
    [-.274,-.201,.113+.036*front,-.55,.125*front]];
  // Shared preparation. Only a locked outcome may pass contact.
  const raised=f(t,.39,.78),recover=f(t,1.19,1.907);
  const b0=[-.076,0,.886,.087,.071,-.026,-.074,-.263,0];
  const brace=[-.153,.071,.777,-.274,.042,.028,.314,-.287,0];
  const back=[-.25,.149,.721,.558,-.397,-.249,-.401,-.162,0];
  const swing=[ .197,-.477,1.096,-1.67,.19,-.21];
  const braced=[-.135,-.51,1.026,-1.89,.32,-.412];
  const shield0=[.259,.464,1.01,.724,.677,.543,-.423];
  const cover=[.482,-.018,1.255,.148,-.525,.82,.11];
  const early=mix(shield0,cover,raised);
  let b=mix(b0,brace,raised), bg=mix(swing,braced,raised), bs=early;
  let bf=[[.286,.169,.108,.174],[-.275,-.202,.108,-.516]];
  if(k==='bind'){
    bs=mix(shield0,[.155,.548,1.143,.444,.826,.44,-.16],raised);
    bg=mix(swing,[.393,-.443,1.365,1.082,.04,.21],raised);
  }
  if(miss){
    const duck=f(t,.635,.955)*(1-f(t,1.095,1.71));
    b=mix(b,[-.449,-.265,.528,.173,-.281,.228,-.119,.165,0],duck);
    bs=mix(bs,[-.514,.19,.59,.56,.643,.38,-.14],duck);
    bg=mix(bg,[-.656,-.719,.594,-1.694,.014,0],duck);
    bf[0][0]-=.347*duck;bf[0][1]+=.088*duck;bf[0][2]+=.137*Math.sin(duck*Math.PI);bf[1][0]-=.186*duck;bf[1][1]-=.13*duck;
  }else if(blocked){
    const j=f(t,.841,.982)*(1-f(t,1.015,1.355));
    b=mix(b,[-.221,.103,.75,-.078,-.059,-.091,.166,-.25,0],j);
    bs=mix(bs,[.293,.083,1.221,.34,-.444,.867,.256],j*(k==='block'?1:0));
    if(k==='bind')bg=mix(bg,[.302,-.336,1.25,1.405,.14,.13],j);
    bf[1][0]-=.119*j;
  }else{
    // The guard beats too late. Its rim clears the line before the follow-through.
    const late=f(t,.69,.914);
    bs=mix(bs,[-.011,.604,.905,.714,.501,.452,-.462],late);
    if(t>=.958){
      const dt=t-.958;
      const buckle=f(dt,.001,.207);
      b=mix(brace,back,buckle);bg=mix(braced,[-.187,-.548,1.076,-1.986,.394,.033],buckle);
      bs=mix(bs,[-.265,.618,.937,.397,.865,.364,-.91],buckle);
      if(down){
        // A heel skids out first, then the pelvis drops and the spine pitches back.
        const slide=f(dt,.081,.423), fall=f(dt,.168,.635);
        const bounce=Math.max(0,Math.sin((dt-.642)*30))*Math.exp(-13*Math.max(0,dt-.642))*(dt>.642?.104:0);
        b=keys(dt,[[0,brace],[.183,back],[.36,[-.264,.038,.51,.29,-.61,-.186,-.38,-.394,0]],
          [.554,[-.349,-.067,.181,.193,-1.119,-.107,-.186,-.229,0],'drive'],
          [.642,[-.367,-.056,.144,.186,-1.572,-.117,.244,-.073,0],'linear']]);
        b[2]+=bounce;b[4]+=bounce*2;
        bg=mix(bg,[-.552,-.783,.109,-1.755,-.005,.047],fall);
        bs=mix(bs,[-.698,.685,.084,-.1,-.033,1,-1.502],f(dt,.177,.584));
        bs[2]+=bounce*.67;
        bf[0]=mix(bf[0],[.471,.299,.172,.469,-1.1],slide);
        bf[1]=mix(bf[1],[.262,-.59,.152,-.74,-1.14],f(dt,.082,.532));
        bf[0][2]+=.16*Math.sin(slide*Math.PI);
      }else{
        bf[1][0]-=.182*buckle*(1-recover);
        bf[1][2]+=.10*Math.sin(buckle*Math.PI);
      }
    }
  }
  if(!down){b=mix(b,b0,recover);bs=mix(bs,shield0,recover);bg=mix(bg,swing,recover)}
  return {a,g,ag,af,b,bg,bs,bf};
}
