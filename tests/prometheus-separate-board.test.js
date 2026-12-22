import {it,expect,vi} from 'vitest';
import {dockFigures,figureSettings} from '../features/map/prometheus/settings.js';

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

it('rotates a docked fight locally, retaining the angle across pause and resetting at a new encounter',()=>{
  const nodes=[];
  function element(){
    const node={style:{},children:[],append(...children){this.children.push(...children);},
      add(){},remove(){},after(){},setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this[k]=fn;}};
    nodes.push(node);return node;
  }
  vi.stubGlobal('MutationObserver',class {observe(){} disconnect(){}});
  vi.stubGlobal('document',{createElement:element});
  vi.stubGlobal('Option',class {});
  try{
    const redraw=vi.fn(),apply=vi.fn(),head=element(),body={querySelector:()=>head};
    const menu=figureSettings(element(),apply,()=>({redraw}));
    const camera=nodes.find(x=>x.id==='prometheusCamera');
    const orbit=nodes.find(x=>x.id==='prometheusRotation');
    const [left,reset,right]=orbit.children;
    camera.value='fight';camera.change();
    expect(orbit.style.display).toBe('none');
    menu.dock(body);
    expect(orbit.style.display).toBe('inline-flex');
    right.click();right.click();
    expect(menu.yaw).toBeCloseTo(2*Math.PI/3);
    expect(reset.textContent).toBe('120°');
    expect(redraw).toHaveBeenCalledTimes(3);
    expect(apply).not.toHaveBeenCalled();
    menu.undock();expect(menu.yaw).toBe(0);
    menu.dock(body);expect(menu.yaw).toBeCloseTo(2*Math.PI/3);
    camera.value='portrait';camera.change();
    expect(orbit.style.display).toBe('none');expect(menu.yaw).toBe(0);
    camera.value='fight';camera.change();
    reset.click();expect(menu.yaw).toBe(0);
    left.click();expect(reset.textContent).toBe('300°');
    menu.fallback('pixi');expect(orbit.style.display).toBe('none');
    menu.fallback(null);menu.resetRotation();
    expect(menu.yaw).toBe(0);expect(reset.textContent).toBe('0°');
  }finally{vi.unstubAllGlobals();}
});
