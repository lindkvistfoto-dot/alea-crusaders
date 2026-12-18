// SVG units are hex radii. Use the same triangle centre as combatMapTokenHtml.
// The anchor may be any one of the three cells. It is never the claw target.
export const GRAVE_SPAN=6.6;
export const graveName=name=>/^Gravgast(?:[ #–-]+\d+)?$/iu.test(String(name||'').trim());
export const claw=name=>/^(?:Obeväpnad|Klo|Klor|Kloslag|Högerklo|Vänsterklo|Dubbelklo|Naturlig attack)$/iu.test(String(name||'').normalize('NFC').trim());
export function triangle(c,cellsOf=globalThis.combatFootprintCells){
  if(!graveName(c?.name_snapshot)||!cellsOf)return null;
  const cells=cellsOf(c);
  if(cells.length!==3)return null;
  for(let i=0;i<3;i++){
    const a=cells[i],b=cells[(i+1)%3],q=a.q-b.q,r=a.r-b.r;
    if(!Number.isInteger(a.q)||!Number.isInteger(a.r)||Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r))!==1)return null;
  }
  const q=(cells[0].q+cells[1].q+cells[2].q)/3,r=(cells[0].r+cells[1].r+cells[2].r)/3;
  const points=cells.map(c=>({x:(c.q-q+(c.r-r)/2)*Math.sqrt(3),y:(c.r-r)*1.5}));
  return {q,r,points};
}
export function geometry(a,b){
  const tri=triangle(b),solo=a.id===b.id;
  const end=tri||b,start=solo?end:a;
  const x=(end.q-start.q+(end.r-start.r)/2)*Math.sqrt(3),y=(end.r-start.r)*1.5;
  return {x,y,solo,tri,distance:Math.hypot(x,y),span:tri?GRAVE_SPAN:5,
    angle:solo?-(b.state?.footprint?.facing||0)*Math.PI/3:Math.atan2(-y,x)-Math.PI/2};
}
