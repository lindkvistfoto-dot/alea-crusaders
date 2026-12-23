import {expect,it,vi} from 'vitest';
import {createSelection} from '../features/map/olympus/selection.js';

// Each fixture owns a separate document, like the embedded encounter. Hit
// stacks, SVG bounds and mutation notifications are explicit in Node.
function fixture(battle=false){
  let active=true,modal=false,observe,captured;
  const win=Object.assign(new EventTarget(),{AbortController,
    MutationObserver:class{
      constructor(fn){observe=fn}
      observe(){}
      disconnect(){}
    },
    getComputedStyle:el=>({visibility:'visible',opacity:'1',pointerEvents:'all',...el.css})
  });
  const element=()=>({style:{},remove(){this.isConnected=false},setAttribute(){},getClientRects:()=>[{}]});
  const hits=new Map(),layers=[];
  const doc={defaultView:win,createElement:element,querySelectorAll:()=>modal?[element()]:[],
    head:{append:vi.fn()},body:{append:el=>layers.push(el)},
    elementsFromPoint:(x,y)=>hits.get([x,y].join())??[]};
  const selector=battle?'.combat-token-group[data-token-id]':'[data-figure-id]';
  const svg={...element(),classList:{contains:()=>!battle},tokens:[],
    closest:()=>null,contains:el=>el===svg||svg.tokens.includes(el),
    querySelectorAll:s=>s===selector?svg.tokens:[]};
  const host={ownerDocument:doc,isConnected:true,contains:el=>el===host||svg.contains(el),
    setPointerCapture:id=>captured=id,hasPointerCapture:id=>captured===id,
    releasePointerCapture:()=>captured=null};
  function token(id,x,y,body){
    const el={...element(),dataset:battle?{tokenId:id}:{figureId:id},css:{},
      setAttribute:vi.fn(),removeAttribute:vi.fn(),closest:s=>s===selector?el:null,
      getBoundingClientRect:()=>({left:x-4,top:y-4,width:8,height:8}),
      contains:node=>node===el||node===shape,
      querySelector:s=>s.includes('polygon')?shape:null};
    const shape=body&&{closest:el.closest,
      getBoundingClientRect:()=>({left:body[0]-5,top:body[1]-10,width:10,height:20})};
    svg.tokens.push(el);
    hits.set([x,y].join(),[el]);
    if(shape)hits.set(body.join(),[shape]);
    return el;
  }
  const change=vi.fn();
  const selection=createSelection({host,surface:()=>svg,active:()=>active,tokenSelector:selector,onChange:change});
  function emit(type,x,y,extras={}){
    const event=Object.assign(new Event(type,{cancelable:true}),{clientX:x,clientY:y,
      pointerType:'mouse',isPrimary:true,pointerId:1,button:0,shiftKey:true,detail:1,...extras});
    Object.defineProperty(event,'target',{value:extras.node||svg});
    win.dispatchEvent(event);
    return event.defaultPrevented;
  }
  function click(x,y){
    for(const name of ['pointerdown','pointerup','click'])expect(emit(name,x,y)).toBe(true);
  }
  return {emit,click,change,selection,token,svg,hits,layers,host,mutate:()=>observe([{type:'childList'}]),
    block:()=>active=false,dialog:()=>modal=true,capture:()=>captured};
}

it.each([false,true])('toggles exact 2D and projected bodies without transferring to a stale hit, battle=%s',battle=>{
  const {token,click,selection,change,emit}=fixture(battle);
  const first=token('a',20,30);
  token('b',60,50,[150,70]);
  click(20,30);click(150,70);
  expect(selection.ids()).toEqual(['a','b']);
  expect(first.setAttribute).toHaveBeenCalledWith('data-olympus-selected','');
  click(20,30);
  expect(selection.ids()).toEqual(['b']);
  expect(first.removeAttribute).toHaveBeenCalledWith('data-olympus-selected');
  click(60,50);
  expect(selection.ids()).toEqual([]);
  expect(change).toHaveBeenCalledTimes(4);
  expect(emit('pointerdown',20,30,{shiftKey:false})).toBe(false);
  expect(emit('click',20,30)).toBe(false);
});

it('adds centres in a reverse drag, respecting clipping, visibility, projection and document ownership',()=>{
  const {token,click,selection,emit,hits,layers,capture}=fixture();
  token('kept',5,5);token('a',30,30);token('b',230,200,[65,70]);
  token('out',42,45,[350,380]);
  token('hidden',45,30).css.visibility='hidden';
  token('transparent',55,40).css.opacity='0';
  token('clipped',78,70);hits.delete('78,70');
  token('foreign',80,70);hits.set('80,70',[fixture().token('foreign',80,70)]);
  click(5,5);
  emit('pointerdown',100,100);emit('pointermove',10,10);
  expect(layers[0].style.width).toBe('90px');
  expect(capture()).toBe(1);
  expect(selection.ids()).toEqual(['kept']);
  emit('pointerup',10,10);
  expect(selection.ids()).toEqual(['kept','a','b']);
  expect(capture()).toBeNull();
  expect(emit('keydown',0,0,{key:'Escape'})).toBe(true);
  expect(selection.ids()).toEqual([]);
});

it('rebinds the same selection after SVG replacement and forgets removed IDs',()=>{
  const {selection,click,token,mutate,change,svg}=fixture(true);
  const before=token('hero',50,50);
  click(50,50);
  svg.tokens=[];
  const after=token('hero',60,60);
  mutate();
  expect(before.removeAttribute).toHaveBeenCalledOnce();
  expect(after.setAttribute).toHaveBeenCalledOnce();
  expect(change).toHaveBeenCalledOnce();
  svg.tokens=[];mutate();
  expect(change).toHaveBeenLastCalledWith([]);
});

it('leaves other controls, modifiers, documents, dialogs and disabled GM interactions alone',()=>{
  const {emit,token,block}=fixture(true);
  const target=token('control',10,10);
  for(const extras of [{pointerType:'touch'},{button:2},{shiftKey:false},{ctrlKey:true},
    {altKey:true},{metaKey:true},{isPrimary:false},{node:fixture().svg}]){
    expect(emit('pointerdown',10,10,extras)).toBe(false);
  }
  target.closest=()=>target;
  expect(emit('pointerdown',10,10,{node:target})).toBe(false);
  block();
  expect(emit('pointerdown',10,10)).toBe(false);
  const other=fixture();
  other.dialog();
  expect(other.emit('pointerdown',10,10)).toBe(false);
});

it.each(['Escape','pointercancel','lostpointercapture','disabled'])('discards an unfinished box on %s and disposes listeners',reason=>{
  const {selection,click,token,emit,block,host,change,capture}=fixture(true);
  token('one',20,30);token('two',60,40);
  click(20,30);emit('pointerdown',5,5);emit('pointermove',100,100);
  if(reason==='disabled')block();
  else if(reason==='Escape')emit('keydown',0,0,{key:reason});
  else emit(reason,100,100,{node:host});
  emit('pointerup',100,100);
  expect(selection.ids()).toEqual(['one']);
  expect(capture()).toBeNull();
  selection.destroy();
  expect(change).toHaveBeenLastCalledWith([]);
  expect(emit('pointerdown',20,30)).toBe(false);
});
