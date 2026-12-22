import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {afterEach,expect,it,vi} from 'vitest';

// Exercise the real frame host in isolation from the authenticated child runtime.
const source=readFileSync(new URL('../features/map/adventure-encounter.js',import.meta.url),'utf8');
const host=source.slice(source.indexOf('let mounted;'),source.indexOf('let attachedEncounter;'))
  .replaceAll('export ','');
afterEach(()=>vi.useRealTimers());
const flush=()=>vi.advanceTimersByTimeAsync(0);
function board({separate=false,gm=true}={}){
  vi.useFakeTimers();
  const menu={endMeasurement:vi.fn(),dock:vi.fn(),undock:vi.fn(),fallback:vi.fn()};
  const window={ALEA_SUPABASE_CONFIG:{name:'development'},aleaAdventureFigures:{refresh:vi.fn()}};
  window.parent=window;
  const frames=[],decode=vi.fn().mockResolvedValue(undefined);
  const work={append:frame=>frames.push(frame),classList:{add(){},remove(){},toggle(){}},
    style:{removeProperty(){}},scrollIntoView(){}};
  const document={
    getElementById:()=>({after(){},decode}),
    querySelector:()=>work,
    createElement:()=>({
      setAttribute(){},addEventListener(){},append(){},replaceChildren(){},remove:vi.fn(),
      contentWindow:{aleaPrometheus:{redraw:vi.fn(),confirmed:vi.fn()}},
      contentDocument:{getElementById:()=>({})}
    })
  };
  const display=runInNewContext(host+'\ndisplayEncounter',{
    document,window,setTimeout,clearTimeout,campaignMapAreas:[],scope:()=>'',adventureCameraFrame:vi.fn(),
    figureSettings:(_,apply,engine)=>Object.assign(menu,{engine})
  });
  const view={ready:true,session:'meeting',encounter:'fight',gm,map:{id:'by',name:'Byn'},rows:[],
    separateBoard:separate?{map:{id:'battle',name:'Bystrid'},rows:[]}:null};
  function attach(){
    display(view);
    const frame=frames.at(-1),context=window.aleaAdventureEncounterContext(frame.contentWindow);
    const child={suspend:vi.fn(),resume:vi.fn(),layout:vi.fn(),presentOpening:vi.fn()};
    context.attach(child);
    context.ready();
    return {frame,context,child,engine:frame.contentWindow.aleaPrometheus};
  }
  function pause(paused){
    view.encounter=paused?null:'fight';view.pausedEncounter=paused?'fight':null;display(view);
  }
  return {attach,pause,decode,display,frames,menu,view,window};
}

it.each([false,true])('rebinds after reveal without replaying combat, separate board = %s',async separate=>{
  const b=board({separate});
  const {frame,child,engine,context}=b.attach();
  expect(b.menu.engine()).toBeUndefined();
  await flush();
  expect(b.menu.engine()).toBe(engine);
  expect(child.layout).toHaveBeenCalledBefore(engine.redraw);
  expect(engine.redraw).toHaveBeenCalledBefore(child.presentOpening);
  expect(b.menu.dock).toHaveBeenCalledTimes(separate?1:0);
  expect(b.decode).toHaveBeenCalledTimes(separate?0:1);
  b.pause(true);b.pause(true);
  expect(context.active).toBe(false);
  expect(frame).toMatchObject({hidden:true,inert:true});
  expect(child.suspend).toHaveBeenCalledOnce();
  expect(b.menu.endMeasurement).toHaveBeenCalledOnce();
  expect(b.menu.engine()).toBeUndefined();
  b.pause(false);
  expect(frame.hidden).toBe(true);
  await flush();
  b.display(b.view);
  expect(b.frames).toEqual([frame]);
  expect(frame).toMatchObject({hidden:false,inert:false});
  expect(context.active).toBe(true);
  expect(child.resume).toHaveBeenCalledOnce();
  expect(engine.redraw).toHaveBeenCalledTimes(2);
  expect(engine.confirmed).not.toHaveBeenCalled();
});

it('ignores a stale reveal after a second pause and after a session change',async()=>{
  const b=board({gm:false});
  const {child,frame,context,engine}=b.attach();
  await flush();
  expect(context.holdReport()).toBe(false);
  let resolve;
  child.resume.mockImplementationOnce(()=>new Promise(done=>{resolve=done;}));
  b.pause(true);b.pause(false);await flush();
  b.pause(true);resolve();await flush();
  expect(frame.hidden).toBe(true);
  expect(child.presentOpening).toHaveBeenCalledOnce();
  b.pause(false);
  b.view.session='different';
  const next=b.attach();
  await flush();
  expect(frame.remove).toHaveBeenCalledOnce();
  expect(context.active).toBe(false);
  expect(engine.redraw).toHaveBeenCalledOnce();
  expect(b.menu.engine()).toBe(next.engine);
});

it('skips a superseded resume and keeps both controls usable without a 3D engine',async()=>{
  const b=board();
  const {frame,child}=b.attach();
  delete frame.contentWindow.aleaPrometheus;
  await flush();
  expect(frame.hidden).toBe(false);
  b.pause(true);b.pause(false);b.pause(true);
  await flush();
  expect(child.resume).not.toHaveBeenCalled();
  expect(frame.hidden).toBe(true);
  b.pause(false);await flush();
  expect(child.resume).toHaveBeenCalledOnce();
  expect(frame.hidden).toBe(false);
  expect(child.presentOpening).toHaveBeenCalledTimes(2);
});

it('suspends a failed reveal and leaves the board available for exploration',async()=>{
  const b=board();
  b.decode.mockRejectedValueOnce(Error('map'));
  const {context,frame,child,engine}=b.attach();
  await flush();
  expect(context.active).toBe(false);
  expect(child.suspend).toHaveBeenCalledOnce();
  expect(frame.hidden).toBe(true);
  expect(engine.redraw).not.toHaveBeenCalled();
  expect(b.menu.engine()).toBeUndefined();
  b.pause(true);b.pause(false);await flush();
  expect(b.menu.engine()).toBe(engine);
});

it('keeps the GM report separate from the renderer until returning to exploration',async()=>{
  const b=board();
  const {context,frame,engine}=b.attach();
  await flush();
  expect(context.holdReport()).toBe(true);
  b.view.encounter=null;b.display(b.view);
  expect(b.menu.engine()).toBeUndefined();
  expect(b.menu.endMeasurement).toHaveBeenCalledOnce();
  expect(engine.redraw).toHaveBeenCalledOnce();
  expect(frame.remove).not.toHaveBeenCalled();
  context.closeReport();
  expect(frame.remove).toHaveBeenCalledOnce();
  expect(b.window.aleaAdventureFigures.refresh).toHaveBeenCalledOnce();
});
