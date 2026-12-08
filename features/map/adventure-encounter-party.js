import { hexCenter } from './adventure-hex.js';
import { contains } from './kartakademin-geometry.js';
import { areaPoints, onSegment } from './polygon-edit-geometry.js';

export function encounterPartyPreflight(figures, {grid, areas, otherMapParty=[]}) {
  const people=figures.filter(row=>row.character_id);
  if(!people.length) {
    if(otherMapParty.length) throw Error('Rollpersonerna är kvar på en annan karta. Flytta gruppen via Översikt och detaljkartor, eller välj Placera på kartan under Figurer, innan du startar.');
    return 'confirm-no-party';
  }
  const visible=people.filter(row=>row.player_visible!==false);
  if(!visible.length)throw Error('Alla rollpersoner på kartan är dolda. Gör minst en synlig under Figurer före start.');
  const discovered=areas.filter(area=>area.status==='explored').map(areaPoints).filter(points=>points.length>=3);
  if(!grid||!discovered.length)
    throw Error('Spelarvyn visar inget på den här kartan än. Markera en giltig kartregion som utforskad innan du startar.');
  const outside=visible.some(row=>{
    if(!Number.isInteger(row.q)||!Number.isInteger(row.r))return true;
    const point=hexCenter(grid,row.q,row.r);
    return !discovered.some(ring=>contains(ring,point)||ring.some((a,i)=>onSegment(point,a,ring[(i+1)%ring.length])));
  });
  if(outside)throw Error('Minst en synlig rollperson står utanför utforskad yta i spelarvyn. Flytta figuren eller markera rätt kartregion som utforskad före start.');
  return 'ready';
}
