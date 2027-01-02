import {afterEach,expect,it,vi} from 'vitest';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {film} from '../features/map/prometheus/pixi-effects.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));
afterEach(()=>vi.resetAllMocks());

function renderer(limit=8192){
  const canvas={setAttribute(){}};
  return {name:'WebGPU',paired:true,limit,canvas,destroy:vi.fn(),
    draw:vi.fn((items,rect,sample)=>{
      [canvas.width,canvas.height]=sample.raster??[rect.w,rect.h];
      return items;
    })};
}
async function open(rasters,board=renderer(),camera=renderer()){
  board.openCamera=vi.fn(async()=>camera);
  createScene.mockResolvedValueOnce(board);
  const host={replaceChildren(){}},world=createWorld();
  const views=await openViews({size:'1014',profile:'max3d',lens:'max3d'},{stage:'I',dual:true,rasters},
    world,{board:host,lens:host,lensBox:{}},new AbortController().signal,{});
  return {views,board,camera,draw:pulse=>views.draw(world.frame(10000,'I'),10000,pulse)};
}

it.each([[1014,706,528],[1440,883,660],[1888,1059,792],[2560,1412,1056]])(
  'changes the two rasters at %i² and %i × %i with identical MAX framing in warm-up and measurement',
  async(edge,w,h)=>{
    const ref=await open();
    ref.draw();
    const rasters={map:[edge,edge],lens:[w,h]};
    const {board,camera,draw,views}=await open(rasters);
    expect(createScene.mock.lastCall[0].profile).toMatchObject({astridMax:true,board151:true});
    expect(board.openCamera.mock.lastCall[0].profile).toMatchObject({astridMax:true,camera2:true});
    const pulse={sample:()=>({}),accepted:vi.fn()};
    for(const tick of [undefined,pulse]){
      expect(draw(tick).complete).toBe(true);
      for(const [scene,reference,size] of [[board,ref.board,rasters.map],[camera,ref.camera,rasters.lens]]){
        const [items,rect,sample]=scene.draw.mock.lastCall;
        const [cast,original,baseline]=reference.draw.mock.lastCall;
        expect(sample.raster).toEqual(size);
        expect(baseline.raster).toBeUndefined();
        expect([rect.w,rect.h,rect.cam]).toEqual([original.w,original.h,original.cam]);
        expect(items.map(p=>p.id)).toEqual(cast.map(p=>p.id));
      }
    }
    expect(pulse.accepted.mock.calls).toEqual([[],[true]]);
    ref.views.close();views.close();
  });

it.each([[[2560,2560],[706,528],'K1'],[[1014,1014],[1412,1056],'K2'],
  [[1014,900],[706,528],'K1'],[[1014,1014],[1000,1000],'K2']])(
  'rejects oversized or distorted targets %j and %j before drawing',async(map,lens,name)=>{
    const board=renderer(2048),camera=renderer(1200);
    await expect(open({map,lens},board,camera)).rejects.toThrow(name);
    expect(board.destroy).toHaveBeenCalledOnce();
    expect(camera.destroy).toHaveBeenCalledOnce();
  });

it.each(['K1','K2'])('rejects a silent resize on %s before accepting a pair',async name=>{
  const {board,camera,draw,views}=await open({map:[1888,1888],lens:[1412,1056]});
  draw();
  const scene=name==='K1'?board:camera;
  scene.draw.mockImplementationOnce(items=>{scene.canvas.height--;return items;});
  const pulse={sample:()=>({}),accepted:vi.fn()};
  expect(()=>draw(pulse)).toThrow(name);
  expect(pulse.accepted).not.toHaveBeenCalledWith(true);
  views.close();
});

it('scales depth of field to the real output height and preserves the reference height',()=>{
  const view={};
  const paint=film(view,{camera2:true,shadows:'ultra',hdrGuard:false},'noLighting');
  const rect={cam:{near:true,D:7},w:883,h:660,supportFocus:1,roomBounds:{}};
  for(const sample of [{},{raster:[1412,1056]},{}]){
    paint(0,[],rect,sample);
    expect(view.passes[1].maxBlur).toBeCloseTo((sample.raster?1056:660)*.008);
    expect(rect.h).toBe(660);
  }
});
