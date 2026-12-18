// Device-local decoration only. The board owns the footprint, visibility,
// team, path and hit areas even when a worker replaces the portrait.
const tones={emerald:'#8cdda0',ruby:'#ff795f',sapphire:'#7ec9ff'};
export function actorTone(actor){
  return actor.side==='enemies'?'ruby':actor.source_type==='npc'?'sapphire':
    actor.side==='heroes'?'emerald':'sapphire';
}
export function hexTone(tone){
  return Object.hasOwn(tones,tone)?tones[tone]:null;
}
export function hexLevel(level){
  return level>=2?2:level>=1?1:0;
}
export function setHexLevel(root,level){
  const next=String(hexLevel(level));
  if(root&&root.dataset.hexLevel!==next)root.dataset.hexLevel=next;
}
export function currentHexLevel(root){
  return hexLevel(Number(root?.dataset.hexLevel??2));
}
const strength=glow=>Number.isFinite(glow)?Math.max(0,Math.min(1,glow/100)):.65;

export function markerAttrs(tone,context){
  const color=hexTone(tone)||'#ffde87';
  return ' data-living-marker="'+tone+'" style="--hex-glow:'+strength(context.glow)+';color:'+color+'"'+
    (context.motion===0?' data-still=""':'')+(context.glow===0?' data-no-glow=""':'');
}

// Distance to the nearest occupied cell, including rotated footprints.
// Each shared neighbour belongs to its innermost ring exactly once.
export function impactRings(cells,depth){
  const rings=Array.from({length:hexLevel(depth)+1},()=>[]);
  const seen=new Set();
  function add(i,q,r){
    const key=q+','+r;
    if(!seen.has(key)){seen.add(key);rings[i].push({q,r});}
  }
  for(const {q,r} of cells)add(0,q,r);
  const steps=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
  for(let i=1;i<rings.length;i++)for(const p of rings[i-1])
    for(const [q,r] of steps)add(i,p.q+q,p.r+r);
  return rings;
}

// The pilot's bronze pulse runs on the coin clock, not a second animation.
// The centre of mass remains the coin origin, never an extra fake hex.
export function impactPaths(cells,x,y,size,depth,hex){
  if(!cells.length)return [];
  const q=cells.reduce((sum,c)=>sum+c.q,0)/cells.length;
  const r=cells.reduce((sum,c)=>sum+c.r,0)/cells.length;
  return impactRings(cells,depth).map(ring=>ring.map(c=>
    hex(x+(c.q-q+(c.r-r)/2)*Math.sqrt(3)*size,y+(c.r-r)*1.5*size,size*.96)
  ).join(''));
}
const delays=[0,40,92],duration=245;
export const waveEnd=delays.at(-1)+duration;
export function pulse(i,elapsed,glow){
  const u=(elapsed-delays[i])/duration;
  if(u<0||u>=1)return 0;
  const rise=.14,fade=u<rise?u/rise:((1-u)/(1-rise))**2;
  return [1,.75,.53][i]*fade*strength(glow);
}
