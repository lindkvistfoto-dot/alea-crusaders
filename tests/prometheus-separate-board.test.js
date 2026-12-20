import {it,expect,vi} from 'vitest';
import {dockFigures} from '../features/map/prometheus/settings.js';

it('moves one settings group across separate board redraws and restores the host',()=>{
  let notify;
  const observe=vi.fn(),disconnect=vi.fn();
  vi.stubGlobal('MutationObserver',class {
    constructor(fn){notify=fn;this.observe=observe;this.disconnect=disconnect;}
  });
  try{
    const slot=()=>({append:vi.fn(function(node){node.parentNode=this;})});
    const home=slot(),first=slot(),second=slot();
    const group={parentNode:home};
    let current=first;
    const body={querySelector:s=>s==='.combat-board-footer-head'?current:null};
    const restore=dockFigures(group,home,body);
    expect(observe).toHaveBeenCalledWith(body,{childList:true});
    expect(group.parentNode).toBe(first);
    notify();
    expect(first.append).toHaveBeenCalledTimes(1);
    current=null;
    notify();
    current=second;
    notify();
    expect(group.parentNode).toBe(second);
    restore();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(group.parentNode).toBe(home);
  }finally{vi.unstubAllGlobals();}
});
