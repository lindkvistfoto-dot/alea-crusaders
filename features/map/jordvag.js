// The server supplies only traversable edges. A second distance (0..3)
// keeps a slightly longer detour viable when the short path uses too much stone.
const key=(q,r)=>q+','+r;
export function earthGraph(projection){
 const edges=new Map(),interior=new Set();
 for(const [x,y,a,b,through,start,end] of projection.edges){
  edges.set([x,y,a,b].join(','),through);
  edges.set([a,b,x,y].join(','),through);
  if(start)interior.add(key(x,y));
  if(end)interior.add(key(a,b));
 }
 return {...projection,edges,interior};
}

export function earthRoutes(actor,graph,terrain,budget,flight,rules){
 const costs=new Map(),routes=new Map(),via=new Set();
 costs.routes=routes;costs.earth=via;
 if(!graph||graph.id!==actor.id||graph.q!==actor.q||graph.r!==actor.r||
    graph.round!==rules.round||graph.remaining!==rules.remaining)return costs;
 const start=key(actor.q,actor.r);
 const best=new Map([[start+',0',0]]);
 const queue=[{q:actor.q,r:actor.r,used:0,cost:0,path:[]}];
 costs.set(start,0);
 while(queue.length){
  queue.sort((a,b)=>a.cost-b.cost||a.used-b.used);
  const from=queue.shift(),{q,r,used,cost}=from;
  if(best.get([q,r,used].join(','))!==cost||cost>=budget)continue;
  for(const [x,y] of rules.neighbors(q,r)){
   const id=key(x,y);
   if(id===start||!terrain.has(id)||rules.occupied(actor,x,y)||!rules.mental(actor,{q,r},{q:x,r:y}))continue;
   let through=false,blocked=false,transit=false,slow=false;
   for(const p of rules.cells(actor,x,y)){
    const k=key(p.q,p.r),cell=terrain.get(k);
    const step=graph.edges.get([p.q+q-x,p.r+r-y,p.q,p.r].join(','));
    if(step==null||!cell||cell.earth_obstructed){blocked=true;break;}
    if(cell.earth_tile_blocked){
     if(!flight||!rules.air(cell)){blocked=true;break;}
     transit=true;
    }
    through ||= step;
    slow ||= cell.earth_difficult;
   }
   const next=used+Number(through),total=cost+(slow&&!flight?2:1);
   if(blocked||next>graph.remaining||total>budget)continue;
   // Reaching the same hex with more cost AND more matter is never useful.
   let dominated=false;
   for(let n=0;n<=next;n++)if(best.get(id+','+n)<=total){dominated=true;break;}
   if(dominated)continue;
   const path=[...from.path,{q:x,r:y}];
   best.set(id+','+next,total);
   queue.push({q:x,r:y,cost:total,used:next,path});
   if(!transit&&(!costs.has(id)||total<costs.get(id)||(total===costs.get(id)&&next<routes.get(id).earth))){
    costs.set(id,total);routes.set(id,{path,cost:total,earth:next});
    if(next)via.add(id);else via.delete(id);
   }
  }
 }
 return costs;
}
