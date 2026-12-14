// Use the board's point-up axial lattice. Integer corner keys make neighbours
// meet exactly, including at negative coordinates and fractional zoom levels.
const corners=[[1,-1],[1,1],[0,2],[-1,1],[-1,-1],[0,-2]];
const neighbours=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
const key=(q,r)=>q+','+r;
const num=value=>Number(value.toFixed(3));

export function terrainLoops(cells){
 const occupied=new Set(cells.map(c=>key(c.q,c.r)));
 const edges=new Map();
 for(const {q,r} of cells){
  const x=2*q+r,y=3*r;
  for(let i=0;i<6;i++){
   const [dq,dr]=neighbours[i];
   if(occupied.has(key(q+dq,r+dr)))continue;
   const [a,b]=corners[i],[c,d]=corners[(i+1)%6];
   edges.set(key(x+a,y+b),key(x+c,y+d));
  }
 }
 // Every boundary vertex has one outgoing edge. Separate loops also preserve
 // walkable islands inside a region via the even-odd fill rule.
 const loops=[];
 for(const start of edges.keys()){
  const loop=[];
  let at=start;
  do{
   loop.push(at.split(',').map(Number));
   const next=edges.get(at);
   edges.delete(at);
   at=next;
  }while(at!==start);
  loops.push(loop);
 }
 return loops;
}

export function terrainKind(cell,wall,ignoreTerrain=false){
 if(wall||cell.adventure_movement_blocked)return 'blocked';
 if(ignoreTerrain&&cell.movement_mode==='difficult')return '';
 return ['blocked','difficult'].includes(cell.movement_mode)?cell.movement_mode:'';
}

function region(kind,cells,g,planning){
 if(!cells.length)return '';
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
 const d=terrainLoops(cells).map(loop=>'M'+loop.map(([u,v])=>{
  const x=(g.offsetX||0)+u*g.xPitch/2,y=(g.offsetY||0)+v*g.size/2;
  left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
  return num(x)+','+num(y);
 }).join('L')+'Z').join('');
 const id='terrain-'+kind,blocked=kind==='blocked';
 const rim='<path class="terrain-rim" d="'+d+'"/>';
 let content;
 if(planning){
  // Marks follow the existing hex centres. Keep the centre line free for the
  // selected route and let figures, destinations and action targets paint above.
  const mark=blocked?'×':'2';
  const labels=cells.map(c=>'<tspan x="'+num(c.x)+'" y="'+num(c.y-g.size*.29)+'">'+mark+'</tspan>').join('');
  content='<path class="terrain-bed" fill-rule="evenodd" d="'+d+'"/>'+rim+
   '<text class="terrain-marks" font-size="'+num(g.size*(blocked ? .64 : .52))+'" stroke-width="'+num(g.size*.12)+'">'+labels+'</text>';
 }else{
  const w=num(right-left),h=num(bottom-top);
  content='<defs><clipPath id="'+id+'-clip"><path clip-rule="evenodd" d="'+d+'"/></clipPath>'+
   '<linearGradient id="'+id+'-light" x1="0" x2="1" y1="0" y2=".24">'+
    '<stop offset=".32" stop-color="currentColor" stop-opacity="0"/>'+
    '<stop offset=".48" stop-color="currentColor" stop-opacity=".16"/>'+
    '<stop offset=".50" stop-color="#fff5ce" stop-opacity=".29"/>'+
    '<stop offset=".56" stop-color="currentColor" stop-opacity=".1"/>'+
    '<stop offset=".65" stop-color="currentColor" stop-opacity="0"/>'+
   '</linearGradient></defs>'+
   '<g clip-path="url(#'+id+'-clip)"><rect class="terrain-sheen" x="'+num(left)+'" y="'+num(top)+
   '" width="'+w+'" height="'+h+'" fill="url(#'+id+'-light)"/></g>'+
   '<path class="terrain-bloom" d="'+d+'"/>'+rim+
   '<path class="terrain-spark" d="'+d+'"/>';
 }
 return '<g class="terrain-field terrain-'+kind+'">'+content+'</g>';
}

const percent=(value,fallback)=>Number.isFinite(value)?Math.min(100,Math.max(0,value))/100:fallback;

// Share the animation clock across board redraws. A turn update or zoom must
// never restart a flash. No timers, extra requests or per-cell animation loops.
export function terrainOverlay(fields,g,{planning=false,motion,glow,now=performance.now()}={}){
 const passages=planning?(fields.passage||[]).map(c=>'<text x="'+num(c.x)+'" y="'+num(c.y-g.size*.29)+'" text-anchor="middle" fill="#bef5ff" stroke="#092535" stroke-width="'+num(g.size*.1)+'" paint-order="stroke" font-size="'+num(g.size*.68)+'">↝</text>').join(''):'';
 if(!fields.blocked.length&&!fields.difficult.length&&!passages)return '';
 const intensity=percent(glow,.65),speed=percent(motion,.8);
 if(!planning&&!intensity)return '';
 const mode=planning?'planning':speed?'ambient':'still';
 const period=10-2*speed;
 const style='--terrain-level:'+intensity+';--terrain-period:'+period+'s;--terrain-phase:-'+
  num((now/1000)%period)+'s;--terrain-lag:'+num(period*.09)+'s';
 return '<g class="terrain-fields terrain-'+mode+'" style="'+style+'" pointer-events="none" aria-hidden="true">'+
  region('difficult',fields.difficult,g,planning)+region('blocked',fields.blocked,g,planning)+passages+'</g>';
}
