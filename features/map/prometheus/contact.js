// Match the combat engine's minimum distance, not just its anchor cells.
// This only places artwork. Eligibility, attacks and occupancy stay in ALEA.
export function contact(a,b,cellsOf=globalThis.combatFootprintCells){
  const A=cellsOf?cellsOf(a):[a],B=cellsOf?cellsOf(b):[b];
  let edges=0,q=0,r=0;
  for(const from of A)for(const to of B){
    const x=to.q-from.q,y=to.r-from.r;
    const distance=Math.max(Math.abs(x),Math.abs(y),Math.abs(x+y));
    if(distance===0)return null;
    if(distance===1){
      // A dual contact aims between adjacent edges. The angle therefore
      // does not depend on which tile was saved as the anchor.
      q+=x;r+=y;edges++;
    }
  }
  if(!edges||(!q&&!r))return null;
  return {angle:Math.atan2(-r*Math.sqrt(3)/2,q+r/2)-Math.PI/2,edges};
}
