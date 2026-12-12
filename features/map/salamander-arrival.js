// Local to one encounter. Remember placements, not spell ids. One cast of an
// artefact can create several spirits, possibly on different turns.
export const arrivalMs=1650;
export function trackArrivals(){
  let initial=true;
  const seen=new Set(),playing=new Map();
  return function project(actors,lights,now,animate){
    const visible=new Set(lights.map(light=>light.id));
    const present=new Set();
    for(const {id,state,status,q,r} of actors){
      if(state?.summon_template_key!=='eldsalamander_frammanad'||state.in_reserve)continue;
      const fresh=!seen.has(id);
      seen.add(id);
      if(!animate||initial||state.summon_bond||!state.summoning_action_id||
        status!=='active'||!visible.has('summon:'+id))continue;
      present.add(id);
      if(fresh)playing.set(id,{start:now,q,r});
      const cue=playing.get(id);
      if(cue&&(now-cue.start>=arrivalMs||cue.q!==q||cue.r!==r))playing.delete(id);
    }
    for(const id of playing.keys())if(!present.has(id))playing.delete(id);
    initial=false;
    return playing;
  };
}
