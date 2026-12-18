import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {adventureTacticalReadability} from '../features/map/adventure-tactical-readability.js';
import {actorTone,hexTone,impactPaths,impactRings,pulse,waveEnd,currentHexLevel,setHexLevel} from '../features/map/hex-presentation.js';
import {adaptiveQuality} from '../features/map/prometheus/quality.js';

const read=file=>readFileSync(new URL('../features/combat/'+file+'.js',import.meta.url),'utf8');
const runtime=read('runtime');
function part(name){
  const i=runtime.indexOf('function '+name+'(');
  return runtime.slice(i,runtime.indexOf('\n}',i)+2);
}
const footprintOf=Function(read('footprint')+';return combatFootprintCells')();
const token=Function('active',`
 const combatSelectedTargetId=null,combatIsActiveTurn=()=>active,
   combatPlayerMiniatureSvg=()=>'<g/>',combatIndicatorStatusMarkup=()=>'',combatChosenAction=()=>null,
   combatFlightCapabilities=()=>({}),combatPreparing=()=>false,escAttr=x=>x;
 ${part('combatHexPoints')}
 ${part('combatMapTokenHtml')}
 return combatMapTokenHtml;
`);
const grave={id:'g',name_snapshot:'Gravgast',status:'active',visible_to_players:true,side:'enemies',source_type:'monster',q:3,r:2};
const fire={...grave,id:'f',name_snapshot:'Eldsalamander',side:'heroes',source_type:'npc'};
const point=({q,r})=>({x:(q+r/2)*Math.sqrt(3)*50,y:r*75});
function board(c,view,active){
  const footprint=footprintOf(c),points=footprint.map(point);
  const cell={x:points.reduce((s,p)=>s+p.x,0)/points.length,y:points.reduce((s,p)=>s+p.y,0)/points.length};
  return token(active)({c,cell,footprint,points},{size:50},false,null,view,new Map());
}
for(const gm of [true,false]){
  it('uses the entire rotated footprint, one badge and one team outline per cell for '+(gm?'GM':'player'),()=>{
    const view=adventureTacticalReadability({livingHex:true,gm});
    const hex=Function(part('combatHexPoints')+';return combatHexPoints')();
    for(const [actor,shape,count,color] of [[grave,'triangle3',3,'#ff795f'],[fire,'diamond4',4,'#7ec9ff'],[fire,'single',1,'#7ec9ff']]){
      for(let facing=0;facing<6;facing++){
        const c={...actor,state:{footprint:{shape,facing}}};
        const active=board(c,view,true),rest=board(c,view,false);
        expect(active.match(/combat-active-turn-badge/g)).toHaveLength(1);
        expect(active.match(/combat-active-turn-outline/g)).toHaveLength(count);
        expect(active.match(/combat-active-turn-aura/g)).toHaveLength(count);
        for(const p of footprintOf(c).map(point))expect(active).toContain(hex(p.x,p.y,44));
        expect(active).not.toContain('adventure-combat-allegiance');
        expect(rest.match(new RegExp('stroke="'+color+'"','g'))).toHaveLength(count);
        expect(rest).not.toContain('combat-active-turn');
      }
    }
  });
}
it('keeps the existing board outside DEV and respects visibility, still motion and player preferences',()=>{
  const actor={...grave,state:{footprint:{shape:'triangle3'}}};
  expect(board(actor,adventureTacticalReadability(),true).match(/combat-active-turn-outline/g)).toHaveLength(1);
  const view=adventureTacticalReadability({livingHex:true,motion:0,glow:0,actorHexes:false});
  expect(board(actor,view,false)).not.toContain('data-living-marker');
  expect(board(actor,view,true)).toContain('data-still');
  expect(board(actor,view,true)).toContain('data-no-glow');
  for(const patch of [{visible_to_players:false},{status:'removed'},{status:'dead'}]){
    expect(view.turnHalo({...actor,...patch},[point(actor)],50,()=>'')).toBe('');
  }
  expect(hexTone(actorTone({...fire,side:'enemies'}))).toBe('#ff795f');
  expect(hexTone(actorTone({...fire,source_type:'character'}))).toBe('#8cdda0');
  expect(hexTone('unknown')).toBeNull();
});
it('propagates over unique neighbours of the footprint without adding a centroid hex',()=>{
  for(let facing=0;facing<6;facing++){
    const cells=footprintOf({...grave,state:{footprint:{shape:'triangle3',facing}}});
    const rings=impactRings(cells,2);
    expect(rings.map(r=>r.length)).toEqual([3,9,15]);
    expect(new Set(rings.flat().map(c=>c.q+','+c.r)).size).toBe(27);
    const points=cells.map(point),mean=k=>points.reduce((s,p)=>s+p[k],0)/points.length;
    const pointsOut=[];
    impactPaths(cells,mean('x'),mean('y'),50,0,(x,y)=>{pointsOut.push({x,y});return '';});
    points.forEach(({x,y},i)=>{
      expect(pointsOut[i].x).toBeCloseTo(x,7);
      expect(pointsOut[i].y).toBeCloseTo(y,7);
    });
  }
  expect(impactRings([grave],2).map(r=>r.length)).toEqual([1,6,12]);
  expect(impactRings([grave],1)).toHaveLength(2);
  expect(impactRings([grave],0)).toHaveLength(1);
});
it('never pulses before landing and resumes the same phase on redraw',()=>{
  const frame=t=>[0,1,2].map(i=>pulse(i,t,65));
  expect(frame(-1)).toEqual([0,0,0]);
  expect(frame(23).map(Boolean)).toEqual([true,false,false]);
  expect(frame(62).map(Boolean)).toEqual([true,true,false]);
  expect(frame(110).every(Boolean)).toBe(true);
  const original=frame(112);frame(172);
  expect(frame(112)).toEqual(original);
  expect(pulse(0,40,0)).toBe(0);
  expect(frame(waveEnd)).toEqual([0,0,0]);
});
it('caps decoration to the local preset and follows auto throttling without changing the preset',()=>{
  const root={dataset:{}};
  for(const [mode,limit] of [['auto',2],['medium',1],['low',0],['flat',0]]){
    const q=adaptiveQuality(mode);q.warm([3,5,6]);
    setHexLevel(root,q.hexLevel);
    expect(currentHexLevel(root)).toBe(limit);
    q.sample(110,115,100);q.sample(110,115,100);
    setHexLevel(root,q.hexLevel);
    expect(currentHexLevel(root)).toBe(0);
    expect(q.snapshot().mode).toBe(mode);
  }
});
