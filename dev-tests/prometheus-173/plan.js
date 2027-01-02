export const stages={
  A:'Tom rityta', B:'GAIA 144', C:'Tre hjältar', D:'Åtta figurer', E:'Rörelse och strid',
  F:'Ljus och skuggor', G:'Hex och vägval', H:'Kamera 2', I:'Stridspanel', J:'Bystrid mot REBIRTH'
};
export const labels={
  empty:'Tom scen',floor:'GAIA 144',heroes:'Tre hjältar',cast:'Hela styrkan',action:'Animationer',
  light:'Fullt ljus',noShadows:'Utan skuggor',noEffects:'Utan eftereffekter',
  pick:'Markeringar',lens:'Båda kamerorna',panel:'Panel och synk',
  classic:'Bystrid',rebirth:'REBIRTH',control:'Bystrid · kontroll'
};
// F alternates a single diagnostic with the untouched Film look. A–E
// isolate content. G–J never inherit a diagnostic from an earlier pass.
export function plan(stage,dual=true){
  if(!Object.hasOwn(stages,stage))throw Error('Okänt prov');
  const simple=['empty','floor','heroes','cast','action','light','pick','lens','panel'];
  const keys=stage==='J'?['classic','rebirth','control']:
    stage==='F'?['light','noShadows','light','noEffects','light']:[simple[stage.charCodeAt(0)-65]];
  return keys.map(key=>({stage,key,classic:key==='classic'||key==='control',
    dual:stage==='H'||stage>='I'&&dual,diagnostic:key.startsWith('no')?key:undefined}));
}
export const period=1000/60;
export function cadence(){
  let epoch,index=-1;
  return now=>{
    epoch??=now;
    // Do not catch up by replaying missed frames or count excess callbacks
    // on a 90/120 Hz panel as missed submissions.
    const slot=Math.floor((now-epoch+1)/period);
    if(slot<=index)return 0;
    const steps=slot-index;index=slot;
    return steps;
  };
}
export function compare(rows){
  if(rows.length!==3||rows.map(r=>r.key).join('/')!=='classic/rebirth/control')return;
  const [a,b,c]=rows;
  const primary=r=>r.pairs??r.map;
  const [x,y,z]=rows.map(primary);
  const drift=x.fps?Math.abs(z.fps/x.fps-1):Infinity;
  const same=rows.every(r=>r.settings===a.settings&&!!r.pairs===!!a.pairs&&r.hardware&&!r.invalid&&r.elapsed>=60000&&
    !r.limited&&!r.incomplete&&r.verdict!=='pending'&&(!r.pairs||r.verdict!=='insufficient')&&
    primary(r).answers===primary(r).frames&&primary(r).frames>0);
  const images=[b,c].every(r=>r.pixels?.length===(r.pairs?2:1)&&
    r.pixels.every(p=>p.total>0&&p.changed===0));
  return {drift,images:!!images,comparable:!!images&&same&&drift<=.1,
    delta:y.fps-(x.fps+z.fps)/2,slow:y.over50-(x.over50+z.over50)/2};
}
export function preset(size){
  const edge=Number(size);
  if(![1014,1888].includes(edge))throw Error('Ogiltig kartstorlek');
  return {edge,css:edge===1014?390:755,span:10.55,center:[8.2,6.6]};
}

// Compare each omission with its two adjacent references. Keep missing
// GPU readings unknown, and never subtract a percentile from a single
// unrelated pass (e.g. comparing a cold E with a warm F).
export function lightingChanges(rows){
  const f=rows.filter(row=>row.stage==='F');
  if(f.map(r=>r.key).join('/')!=='light/noShadows/light/noEffects/light')return;
  if(f.some(r=>!r.hardware||r.invalid||r.incomplete||r.limited||r.elapsed<60000||
    !r.map.frames||r.map.answers!==r.map.frames||r.settings!==f[0].settings))return;
  return [1,3].map(i=>{
    const a=f[i-1].map,b=f[i].map,c=f[i+1].map;
    if(!a.fps||Math.abs(c.fps/a.fps-1)>.1)return {key:f[i].key,drift:true};
    const gpu=[a,b,c].every(r=>r.gpu?.count>0);
    return {key:f[i].key,fps:b.fps-(a.fps+c.fps)/2,
      gpu:gpu?b.gpu.median-(a.gpu.median+c.gpu.median)/2:null};
  });
}
