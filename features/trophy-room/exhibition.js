const tiers = [null, 'bronze', 'silver', 'gold'];
export const names = {overview:'Hela salen',award:'Utmärkelser', adventure:'Äventyr', badge:'Badges'};
export const single = {award:'Utmärkelse',adventure:'Äventyrsmedalj',badge:'Badge'};
export const metal = {bronze:'Brons',silver:'Silver',gold:'Guld'};
export const orders = {level:'Högsta valör',recent:'Senaste tilldelning',count:'Flest tilldelningar',name:'Namn'};

export function rank(items,order,pins=[]) {
  const index = new Map(pins.map((id,i)=>[id,i]));
  const recent = item => Date.parse(item.events[0]?.date)||0;
  const score = item => order==='recent' ? recent(item) : order==='count' ? item.count
    : order==='level' ? tiers.indexOf(item.tier)*4+item.stars : 0;
  return [...items].sort((a,b)=>
    (index.get(a.id)??Infinity)-(index.get(b.id)??Infinity) ||
    score(b)-score(a) || a.name.localeCompare(b.name,'sv'));
}

export function selection(items,order,pins) {
  return ['award','adventure','badge'].flatMap(kind=>rank(
    items.filter(x=>x.kind===kind),order,pins
  ).slice(0,9));
}

export function validPins(list,items) {
  if(!Array.isArray(list))return [];
  const found=new Set();
  const counts=new Map();
  for(const id of list) {
    if(found.has(id))continue;
    const item=items.find(x=>x.id===id);
    if(!item)continue;
    const n=counts.get(item.kind)||0;
    if(n===9)continue;
    counts.set(item.kind,n+1);
    found.add(id);
  }
  return [...found];
}
