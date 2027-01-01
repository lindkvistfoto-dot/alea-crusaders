import {afterEach,expect,it,vi} from 'vitest';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {plan} from '../dev-tests/prometheus-173/plan.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));
afterEach(()=>vi.clearAllMocks());

function renderer(){
  return {name:'WebGPU',software:false,paired:true,limit:8192,canvas:{setAttribute(){}},
    destroy:vi.fn(),draw:vi.fn(items=>items),canDraw:vi.fn(()=>true),villageReady:vi.fn(()=>true),
    pending158:()=>false};
}
async function fixture(profile='film3d',lens='real3d',stage='I'){
  const board=renderer(),camera=renderer(),world=createWorld();
  board.openCamera=vi.fn(async()=>camera);
  createScene.mockResolvedValueOnce(board);
  const host={replaceChildren(){}};
  const trial=plan(stage)[0];
  const views=await openViews({size:'1014',profile,lens},trial,world,
    {board:host,lens:host,lensBox:{}},new AbortController().signal,{});
  return {views,board,camera,world};
}

it.each([['film3d','real3d',706,528],['max3d','max3d',883,660]])(
  'keeps one shared device, complete poses and the selected output through both blows (%s)',
  async(profile,lens,w,h)=>{
    const {board,camera,views,world}=await fixture(profile,lens);
    expect(createScene).toHaveBeenCalledWith(expect.objectContaining({
      backend:'webgpu',profile:expect.objectContaining({shadows:'ultra'}),pairGPU:'lab-shared'
    }));
    expect(board.openCamera).toHaveBeenCalledOnce();
    expect(views.prepared()).toBe(true);
    expect(camera.villageReady).toHaveBeenCalledOnce();
    const headings=[];
    for(const t of [10000,12000]){
      const frame=world.frame(t,'I');
      const pulse={accepted:vi.fn(),sample:()=>({})};
      const pair=views.draw(frame,t,pulse);
      expect(pair.complete).toBe(true);
      expect(pulse.accepted.mock.calls).toEqual([[],[true]]);
      const [actors,rect]=board.draw.mock.lastCall;
      const [close,pic]=camera.draw.mock.lastCall;
      expect(actors.length).toBe(8);
      expect(rect).toMatchObject({w:1014,h:1014,trialTime:t});
      expect(pic).toMatchObject({w,h,trialTime:t,principals:2});
      headings.push(pic.cam.tz);
      for(const actor of close.slice(0,2)){
        const original=actors.find(a=>a.id===actor.id);
        expect(actor).not.toBe(original);
        expect(actor.x).toBe(original.x);
        expect(actor.data).toBe(original.data);
        const cam=pic.cam;
        const depth=cam.D-((actor.x-cam.cx)*cam.tx+(actor.y-cam.cy)*cam.tz)/cam.r;
        expect(depth-cam.clipNear).toBeGreaterThan(2);
      }
    }
    expect(headings[0]*headings[1]).toBeGreaterThan(0);
    views.close();views.close();
    expect(board.destroy).toHaveBeenCalledOnce();
    expect(camera.destroy).toHaveBeenCalledOnce();
  });

it('keeps a blocked or incomplete camera out of the accepted pair count',async()=>{
  const {world,camera,views}=await fixture();
  camera.canDraw.mockReturnValueOnce(false);
  expect(views.available()).toBe(false);
  camera.draw.mockReturnValueOnce([]);
  const pulse={sample:()=>({}),accepted:vi.fn()};
  expect(views.draw(world.frame(1000,'H'),1000,pulse).complete).toBe(false);
  expect(pulse.accepted.mock.calls).toEqual([[]]);
  views.close();
});
