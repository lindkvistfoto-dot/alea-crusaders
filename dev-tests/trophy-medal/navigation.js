// The wall contains only the chosen character's granted medals with resolved art.
// Use its actual ordering and keep the existing click handler for every medal.
export function medalNeighbours(wall,trigger){
  if(!wall || wall.hidden || !trigger)return null;
  const items=Array.from(wall.querySelectorAll('.trophy-room-medal-trigger'))
    .filter(button=>button.isConnected && !button.hidden && !button.disabled);
  const index=items.indexOf(trigger);
  if(index<0 || items.length<2)return null;
  return {
    previous:items[(index+items.length-1)%items.length],
    next:items[(index+1)%items.length]
  };
}

export function addMedalArrows(host,{previous,next,onStep}){
  if(!previous||!next)return null;
  const arrows=document.createElement('div');
  arrows.className='medal-arrows';
  function button(direction,label,name){
    const node=document.createElement('button');
    node.type='button';
    node.dataset.step=String(direction);
    node.title=label+' · '+name;
    node.setAttribute('aria-label',node.title);
    node.addEventListener('click',event=>{
      event.stopPropagation();
      onStep(direction);
    });
    arrows.append(node);
  }
  button(-1,'Föregående medalj',previous);
  button(1,'Nästa medalj',next);
  host.append(arrows);
  return arrows;
}

export function wallArrows(host,wall,trigger,close){
  const pair=medalNeighbours(wall,trigger);
  if(!pair)return null;
  return addMedalArrows(host,{
    previous:pair.previous.dataset.name,next:pair.next.dataset.name,
    onStep(direction){
      // A roster refresh or image change may have replaced the entire wall.
      const current=medalNeighbours(wall,trigger);
      if(!current)return;
      const target=direction<0?current.previous:current.next;
      close();
      target.click();
    }
  });
}
