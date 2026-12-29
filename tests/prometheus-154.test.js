import {describe,it,expect,vi} from 'vitest';
import {Container3D} from '@pixi/3d';
import {boardProfile,presets} from '../features/map/prometheus/quality.js';
import {frameMeter} from '../features/map/prometheus/frame-meter.js';
import {film} from '../features/map/prometheus/pixi-effects.js';
import {sunBudget} from '../features/map/prometheus/shadow-budget.js';

function setup(profile=boardProfile('real3d'),diagnostic){
  const view={root:new Container3D()};
  const update=film(view,{...profile,hdrGuard:false},diagnostic);
  const rect={w:1014,h:1014,r:25,cx:5,cy:5,timeOfDay:'morning'};
  const actor={id:'a',model:'astrid',shown:true,x:10,y:15,angle:0,scale:1,kit:'sword'};
  const tick=(time,items=[actor])=>{
    const sample={};
    update(time,items,rect,sample);
    return sample;
  };
  return {view,rect,actor,sun:view.root.children[0],tick};
}

describe('PROMETHEUS 154 · tactical sun',()=>{
  it('uses the output size with hysteresis and preserves the full portrait',()=>{
    for(const mode of ['real3d','max3d']){
      const {view,rect,tick}=setup(boardProfile(mode));
      const size=w=>{rect.w=w;return tick(0).sunSize;};
      expect([1014,1500,1537,1500,1344,1888].map(size)).toEqual([2048,2048,4096,4096,2048,4096]);
      expect(view.shadowQuality).toBe('ultra');
      view.root.destroy({children:true});
    }
    const {view,sun,tick}=setup({...presets.max3d.pixi,camera2:true});
    tick(0);
    expect(view.shadowQuality).toBe('ultra');
    expect(sun.shadow.update).toBe(1);
    view.root.destroy({children:true});
  });
  it('reuses one quiet frame and refreshes immediately after a turn, gesture, camera or room change',()=>{
    const {view,rect,actor,sun,tick}=setup(boardProfile('max3d'));
    const refresh=vi.spyOn(sun,'refreshShadows');
    expect(sun.shadow.update).toBe('manual');
    expect(tick(0).sunReuse).toBe(false);
    expect(tick(16,[{...actor}]).sunReuse).toBe(true);
    expect(tick(33).sunReuse).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(2);
    actor.angle=1;
    expect(tick(36).sunReuse).toBe(false);
    actor.kit='shield';
    expect(tick(37).sunReuse).toBe(false);
    rect.roomBounds={};
    expect(tick(38).sunReuse).toBe(false);
    rect.cx++;
    expect(tick(39).sunReuse).toBe(false);
    rect.timeOfDay='evening';
    expect(tick(40).sunReuse).toBe(false);
    expect(tick(41,[]).sunReuse).toBe(false);
    expect(tick(42).sunReuse).toBe(false);
    actor.target=true;
    expect(tick(43).sunReuse).toBe(false);
    expect(tick(44).sunReuse).toBe(false);
    expect(tick(90).sunReuse).toBe(false);
    view.root.destroy({children:true});
  });
  it('keeps animated close-ups live even at high frame rates',()=>{
    const sun={shadow:{},refreshShadows:vi.fn()};
    const update=sunBudget({},sun,{camera2:true});
    for(const t of [0,8,16])update(t,[],{w:768,h:512});
    expect(sun.refreshShadows).toHaveBeenCalledTimes(3);
  });
  it('reports the last texture size and actual requests per measurement group',()=>{
    const meter=frameMeter();
    meter.start();
    for(const now of [0,17]){
      const sample=meter.sceneSample('idle',1,now,60);
      Object.assign(sample,{camera:'map',triangles:123,drawn:1,sunSize:2048,sunReuse:!!now,adapterLabel:'test'});
      meter.sceneFrame(sample,'WebGPU',1014,1014,1);
    }
    expect(meter.stop().scene[0]).toMatchObject({sunSize:2048,sunReuse:1,frames:2,adapterLabel:'test'});
  });
});

it('isolates light, shadow and post-processing probes without changing presets',()=>{
  for(const name of ['noLighting','noShadows','noEffects',undefined]){
    const {view,sun,tick}=setup(boardProfile('real3d'),name);
    tick(0);
    if(name==='noLighting')expect(view.root.children).toHaveLength(0);
    else expect(sun.castShadow).toBe(name!=='noShadows');
    expect(view.passes.length>0).toBe(name!=='noEffects');
    view.root.destroy({children:true});
  }
});
