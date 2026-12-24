import {describe,it,expect,vi} from 'vitest';
import {cameraSubjects,secondCamera} from '../features/map/prometheus/second-camera.js';

function setup(){
  const actors=['a','b','c'].map((id,i)=>({id,name_snapshot:id,model:i?'guard':'astrid',
    x:i*30,y:0,r:16,angle:0,shown:true}));
  const label={},feed={clientWidth:320,clientHeight:240,append:vi.fn(node=>node.parentNode=feed),closest:()=>section};
  const section={dataset:{view:'camera',battleId:'battle'},querySelector:q=>q==='.combat-camera-feed'?feed:label};
  const state={actors,root:{querySelector:()=>section},fight:{id:'battle',active_actor_id:'a'},
    cameraVisible:p=>p.id!=='c',focus:'b'};
  const canvas={setAttribute:vi.fn(),remove:vi.fn(()=>canvas.parentNode=null)};
  const scene={canvas,limit:2048,draw:vi.fn(items=>items),destroy:vi.fn()};
  const open=vi.fn(async()=>scene),camera=secondCamera(open);
  const step=(now=0)=>camera.update(state,actors,null,now);
  return {state,actors,section,feed,label,scene,open,camera,step};
}
describe('Kamera 2',()=>{
  it('uses the active subject and selected target, with the current attack taking priority',()=>{
    const {state,actors}=setup();
    expect(cameraSubjects(actors,state)).toEqual(actors.slice(0,2));
    expect(cameraSubjects(actors,state,{row:{combatant_id:'b',target_combatant_id:'a'}})).toEqual([actors[1],actors[0]]);
    state.focus='a';
    expect(cameraSubjects(actors,state)).toEqual([actors[0]]);
  });
  it('excludes clipped or missing models and never substitutes an unrelated hero',()=>{
    const {state,actors}=setup();
    state.focus='c';
    expect(cameraSubjects(actors,state)).toEqual([actors[0]]);
    actors[0].shown=false;
    expect(cameraSubjects(actors,state)).toEqual([]);
  });
  it('does not open a scene for hidden, mobile, gallery or unrelated views',()=>{
    const {section,step,open}=setup();
    for(const mode of [undefined,'gallery','hit']){section.dataset.view=mode;step();}
    section.dataset.view='camera';section.dataset.battleId='other';step();
    section.dataset.battleId='battle';section.querySelector=()=>({clientWidth:0,clientHeight:0});step();
    expect(open).not.toHaveBeenCalled();
  });
  it('keeps the board poses intact, follows focus and releases the canvas on loss of visibility',async()=>{
    const {state,actors,scene,feed,step,open,camera}=setup();
    step();await Promise.resolve();step(100);
    expect(scene.draw.mock.calls[0][1].cam.mode).toBe('duel');
    expect(scene.draw.mock.calls[0][0][0]).not.toBe(actors[0]);
    expect(feed.append).toHaveBeenCalledTimes(1);
    state.focus=null;step(101);
    expect(scene.draw.mock.calls[1][1].cam.mode).toBe('portrait');
    expect(open).toHaveBeenCalledTimes(1);
    actors[0].shown=false;step(102);
    expect(scene.canvas.parentNode).toBeNull();
    camera.stop();
    expect(scene.destroy).toHaveBeenCalledOnce();
  });
  it('clears a revoked target even when the map cannot submit a frame',async()=>{
    const {camera,scene,state,actors,step}=setup();
    step();await Promise.resolve();step(100);
    state.cameraVisible=p=>p.id==='a';
    camera.recheck(state,actors);
    expect(scene.canvas.parentNode).toBeNull();
    expect(scene.draw).toHaveBeenCalledOnce();
  });
  it('keeps a late load out of a different battle',async()=>{
    const {camera,scene,step,open}=setup();
    step();camera.stop();await Promise.resolve();
    expect(open.mock.calls[0][0].signal.aborted).toBe(true);
    expect(scene.destroy).toHaveBeenCalledOnce();
    expect(scene.draw).not.toHaveBeenCalled();
  });
});

it('yields the next due secondary draw after map pressure without hiding the authorised frame',async()=>{
  const {state,actors,open,scene,feed}=setup();
  const meter={secondYield:vi.fn(),secondSample:vi.fn()};
  const camera=secondCamera(open,meter);
  camera.update(state,actors,null,0);await Promise.resolve();
  camera.update(state,actors,null,100);
  camera.update(state,actors,null,200,true);
  expect(scene.draw).toHaveBeenCalledOnce();
  expect(meter.secondYield).toHaveBeenCalledOnce();
  expect(scene.canvas.parentNode).toBe(feed);
  camera.update(state,actors,null,217);
  expect(scene.draw).toHaveBeenCalledTimes(2);
  camera.stop();
});
