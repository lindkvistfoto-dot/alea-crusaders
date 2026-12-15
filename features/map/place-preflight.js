import {adventureCombatTerrain} from './adventure-combat-terrain.js';

// Run before saving, including on an unsaved import. The server still checks
// the actual board under lock at activation, arrival and encounter start.
export function placePreflight({map,config,objects=[],draft,locations=[],cells,party=[]}){
 const issues=[];
 const problem=(message,target)=>issues.push({message,...target});
 const scale=Number(config?.pixelsPerMeter??map.pixels_per_meter);
 if(!(scale>0))return [{message:'Kartakademin · Ange skala i pixlar per meter.'}];
 const ground=adventureCombatTerrain(map,config,objects);
 const blocked=new Set(draft.terrain.filter(t=>t.movement_mode==='blocked').map(t=>[t.q,t.r].join(',')));
 const occupied=new Map(),ids=new Set();
 function reason(q,r){
  if(!Number.isInteger(q)||!Number.isInteger(r))return 'välj heltal för q och r';
  if(blocked.has(q+','+r))return 'spärrad terräng';
  if(!ground.stand(q,r))return 'utanför kartan eller blockerad golvyta';
 }
 for(const [i,f] of draft.figures.entries()){
  const who=(f.name||'Figur')+' (#'+(i+1)+')';
  const issue=message=>problem(who+' · '+message,{figure:f.id});
  if(!f.id||ids.has(f.id))issue('Exemplaret måste ha ett eget ID.');
  ids.add(f.id);
  if(!f.source_id)issue('Välj en källa i figurregistret.');
  if(!Number.isInteger(f.q)||!Number.isInteger(f.r)){issue('Starthex · välj q och r.');continue;}
  for(const {q,r} of cells(f)){
   const key=q+','+r,other=occupied.get(key);
   const error=reason(q,r)||(other&&'upptagen av '+other.who);
   if(error)issue('Starthex ('+key+') · '+error+'.');
   if(!other)occupied.set(key,{who,hero:f.kind==='character'});
  }
 }
 for(const link of draft.links){
  const loc=locations.find(p=>p.id===link.location);
  const label=[loc?.location_key,loc?.name].filter(Boolean).join(' · ')||'Plats '+link.location;
  const issue=message=>problem(label+' · '+message,{location:link.location});
  const seen=new Set();
  for(const [i,[q,r]] of link.cells.entries()){
   const key=q+','+r,other=occupied.get(key);
   // A planned hero may use the same arrival hex as its own first placement.
   const error=reason(q,r)||(seen.has(key)&&'dubbel ingång')||
    (other&&!other.hero&&'upptagen av '+other.who);
   if(error)issue('Ingång '+(i+1)+' ('+key+') · '+error+'.');
   seen.add(key);
  }
  if(link.cells.length&&party.length>seen.size)
   issue('Ingång · saknar plats för '+party.slice(seen.size).map(f=>f.name).join(', ')+'.');
 }
 return issues;
}
