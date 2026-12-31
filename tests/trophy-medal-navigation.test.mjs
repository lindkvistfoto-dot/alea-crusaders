import {describe,expect,it,vi,afterEach} from 'vitest';
import {addMedalArrows,medalNeighbours,wallArrows} from '../dev-tests/trophy-medal/navigation.js';

function setup(...names){
  const events=[];
  const triggers=names.map(name=>({
    dataset:{name},isConnected:true,click(){events.push(name);}
  }));
  const wall={querySelectorAll:()=>triggers};
  const close=()=>events.push('close');
  return {events,triggers,wall,close};
}

function node(){
  return {
    children:[],attributes:{},dataset:{},
    append(child){this.children.push(child);},
    setAttribute(k,v){this.attributes[k]=v;},
    addEventListener(type,listener){this[type]=listener;}
  };
}
afterEach(()=>vi.unstubAllGlobals());

describe('Äventyrsmedaljer på mittväggen',()=>{
  it('navigates in both directions in the order of the three granted medals and wraps at the ends',()=>{
    vi.stubGlobal('document',{createElement:node});
    const {events,triggers,wall,close}=setup('A','Skelettbyns hemlighet','Svavelvinter');
    for(let i=0;i<3;i++){
      const before=triggers[(i+2)%3].dataset.name,after=triggers[(i+1)%3].dataset.name;
      const host=node();
      const arrows=wallArrows(host,wall,triggers[i],close);
      const [prev,next]=arrows.children;
      expect(host.children).toEqual([arrows]);
      expect(prev.attributes['aria-label']).toBe('Föregående medalj · '+before);
      expect(next.attributes['aria-label']).toBe('Nästa medalj · '+after);
      const stopPropagation=vi.fn();
      prev.click({stopPropagation});
      next.click({stopPropagation});
      expect(stopPropagation).toHaveBeenCalledTimes(2);
      expect(events.splice(0)).toEqual(['close',before,'close',after]);
    }
  });
  it('skips unavailable medals and gives a two-medal wall both arrows',()=>{
    const {wall,triggers:[a,b,c,d,e]}=setup('A','B','C','D','E');
    b.disabled=true;c.hidden=true;d.isConnected=false;
    expect(medalNeighbours(wall,a)).toEqual({previous:e,next:e});
    expect(medalNeighbours(wall,b)).toBeNull();
    wall.hidden=true;
    expect(medalNeighbours(wall,e)).toBeNull();
  });
  it('does not create arrows for a single medal, an ungranted medal or the standalone preview',()=>{
    const {wall,triggers:[item],close}=setup('A');
    expect(wallArrows(node(),wall,item,close)).toBeNull();
    expect(medalNeighbours(wall,{})).toBeNull();
    expect(medalNeighbours(null,null)).toBeNull();
    expect(addMedalArrows(node(),{})).toBeNull();
  });
  it('does not click a previous character’s stale buttons when the wall has been rebuilt',()=>{
    vi.stubGlobal('document',{createElement:node});
    const {events,wall,triggers,close}=setup('A','B','C');
    const arrows=wallArrows(node(),wall,triggers[0],close);
    wall.querySelectorAll=()=>setup('D','E').triggers;
    arrows.children[1].click({stopPropagation(){}});
    expect(events).toEqual([]);
  });
});
