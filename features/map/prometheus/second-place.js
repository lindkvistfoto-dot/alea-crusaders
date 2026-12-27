import {lampFrame} from './room-light.js';

// Use only the title of the displayed map. A prepared encounter can take
// place on a completely different map from the exploration board behind it.
export function placeTheme(map,environment,gm,separate){
  if(!map||!gm&&(map.player_visible===false||map.visible_to_players===false||
      separate&&!(map.player_visible&&map.fully_revealed)))return 'field';
  const name=typeof map.name==='string'?map.name.toLowerCase():'';
  if(/katakomb|krypt|grott|källar|gruv|underjord|tunnel|catacomb|crypt|dungeon|cave/.test(name))return 'catacomb';
  if(/kapell|kyrk|tempel|kloster|katedral|chapel|church|temple/.test(name))return 'chapel';
  if(/skog|lund|snår|forest|woods/.test(name))return 'forest';
  if(/skelettby|\bby(strid|n)?\b|ruin|stad(en)?\b|village/.test(name))return 'village';
  return environment==='indoor'?'catacomb':'field';
}

// The board has already removed private entries, cut hidden wall spans
// and projected discoveries for this viewer. Only work on that snapshot.
// Keep the nearest six hexes and a fixed mesh budget even on very large maps.
const windows=new WeakMap();
function windowFor(source,{cx,cy,r}){
  const x=Math.round(cx/r)*r,y=Math.round(cy/r)*r;
  const previous=windows.get(source);
  if(previous&&previous.r===r&&previous.x===x&&previous.y===y)return previous;
  const reach=6*Math.sqrt(3)*r;
  function nearest(list,limit){
    return list.filter(p=>(p.x-x)**2+(p.y-y)**2<=reach**2)
      .sort((a,b)=>(a.x-x)**2+(a.y-y)**2-((b.x-x)**2+(b.y-y)**2)).slice(0,limit);
  }
  const spans=[];
  for(const wall of source.walls||[]){
    const [u,v]=wall.a,dx=wall.b[0]-u,dy=wall.b[1]-v;
    const length=Math.hypot(dx,dy);
    if(!(length>0))continue;
    // Keep the bays fixed in map space while walking. A single wall can run
    // across the entire map, so bound the search before generating meshes.
    const n=Math.ceil(length/(2.9*r));
    if(!Number.isSafeInteger(n))continue;
    const at=((x-u)*dx+(y-v)*dy)/(length*length)*n;
    const t=Math.min(1,Math.max(0,at/n));
    if((u+t*dx-x)**2+(v+t*dy-y)**2>reach**2)continue;
    const radius=reach/length*n+1;
    const point=i=>[u+dx*(i/n),v+dy*(i/n)];
    for(let i=Math.max(0,Math.floor(at-radius));i<Math.min(n,at+radius);i++){
      const [x,y]=point(i+.5);
      spans.push({x,y,wall:{a:point(i),b:point(i+1),material:wall.material}});
    }
  }
  const walls=nearest(spans,8).map(p=>p.wall);
  const doors=nearest((source.doors||[]).map(door=>({
    x:(door.a[0]+door.b[0])/2,y:(door.a[1]+door.b[1])/2,door
  })),2).map(p=>p.door);
  const props=nearest(source.props||[],5);
  const room=walls.length||doors.length||props.length||source.village?{walls,doors,props}:undefined;
  if(source.village)room.village={...source.village,floor:true};
  const lamps=nearest(source.lamps||[],3);
  const next={x,y,r,room,lamps};
  windows.set(source,next);
  return next;
}

export function secondPlace(s,rect,source,now=0,reduced=false){
  const theme=s.cameraTheme||'field';
  if(!source||!(rect.r>0&&Number.isFinite(rect.r+rect.cx+rect.cy)))return {theme,lights:[]};
  const {room,lamps}=windowFor(source,rect);
  // Localise the already approved lamps only once. The normal room pass
  // must not apply them a second time. Summons use the animated cast.
  const lights=lamps.map(lamp=>lampFrame(lamp,rect,reduced?0:now));
  return {theme,room,lights};
}
