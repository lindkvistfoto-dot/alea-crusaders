import {afterEach,expect,it,vi} from 'vitest';
import {RenderPassBit} from '@pixi/3d';
import {openViews} from '../dev-tests/prometheus-173/views.js';
import {createWorld} from '../dev-tests/prometheus-173/world.js';
import {createScene} from '../features/map/prometheus/pixi-scene.js';
import {film} from '../features/map/prometheus/pixi-effects.js';

vi.mock('../features/map/prometheus/pixi-scene.js',()=>({createScene:vi.fn()}));
vi.mock('../dev-tests/prometheus-173/selection.js',()=>({
  createSelection:()=>({prepare(){},bind(){},destroy(){}})
}));
afterEach(()=>vi.resetAllMocks());

// Use the game's lighting policy, then model the Pixi 3D 0.2 shadow
// target at render time. A stale allocation must fail the size check.
function renderer(profile,forced){
  const canvas={setAttribute(){}};
  const view={root:{addChild:node=>node},passByBit:{}};
  const effects=film(view,{...profile,hdrGuard:false});
  return {name:'WebGPU',paired:true,limit:8192,canvas,view,profile,destroy(){},
    draw(items,rect,sample){
      [canvas.width,canvas.height]=sample.raster;
      effects(rect.trialTime,items,rect,sample);
      sample.experiment?.beforeRender?.(view,null,items,rect,sample);
      const size=forced??{high:2048,ultra:4096}[view.shadowQuality];
      view.passByBit[RenderPassBit.SHADOW]={renderTarget:{
        depthStencilTexture:{pixelWidth:size,pixelHeight:size}
      }};
      return items;
    }};
}

async function open({profile='real3d',lens='max3d',study='hybrid176',lensShadow,forced}={}){
  let board,camera;
  createScene.mockImplementationOnce(async opts=>{
    board=renderer(opts.profile);
    board.openCamera=async options=>(camera=renderer(options.profile,forced));
    return board;
  });
  const host={replaceChildren(){}},world=createWorld();
  const trial={study,lensShadow,stage:'I',dual:true,queue:'independent',
    rasters:{map:[1888,1888],lens:[706,528]}};
  const views=await openViews({size:'1014',profile,lens},trial,world,
    {board:host,lens:host,lensBox:{}},new AbortController().signal,{});
  return {board,camera,views,draw:(t,pulse)=>views.draw(world.frame(t,'I'),t,pulse)};
}

it.each([
  [{},4096],[{profile:'max3d'},4096],[{lens:'real3d'},2048],
  [{study:'maxPair',lensShadow:2048},4096],[{lensShadow:2048},2048]
])('isolates K2 shadow diagnostic and reports actual size with %j',async(options,size)=>{
  const {board,camera,views,draw}=await open(options);
  const pulse={sample:()=>({}),accepted:vi.fn()};
  for(const [t,tick] of [[1000,undefined],[8450,pulse],[10000,pulse],[15400,pulse]]){
    const data=draw(t,tick);
    expect(data).toMatchObject({complete:true,sun:2048,lensSun:size});
    expect(board.view.shadowQuality).toBe('high');
    expect(camera.view.shadowQuality).toBe(size===4096?'ultra':'high');
    expect(camera.view.shadowFilter).toBe('pcf-high');
    if(options.lens!=='real3d')expect(camera.profile).toMatchObject({shadows:'ultra',lyraMax:true});
    if(options.study==='maxPair')expect(data.lensCast).toBeUndefined();
    else if(t===8450)expect(data.lensCast.some(p=>p.background&&p.model==='lyra')).toBe(true);
  }
  views.close();
});

it.each([[2048,4096],[undefined,2048]])('rejects a stale shadow atlas before accepting K2 (%s → %s)',async(lensShadow,forced)=>{
  const {views,draw}=await open({lensShadow,forced});
  const pulse={sample:()=>({}),accepted:vi.fn()};
  expect(()=>draw(1000,pulse)).toThrow('solskuggan');
  expect(pulse.accepted.mock.calls).toEqual([[]]);
  views.close();
});

it.each([0,1])('flags a momentary atlas downgrade in timed view %i',async i=>{
  const {views,board,camera,draw}=await open({lens:'real3d'});
  const scene=[board,camera][i],render=scene.draw;
  scene.draw=(actors,pic,sample)=>{
    const result=render(actors,pic,sample);
    sample.sunSize/=2;
    return result;
  };
  const samples=[{},{}],constrained=[];
  draw(8450,{sample:(lens=false)=>samples[+lens],
    accepted:(lens=false)=>constrained.push(!!samples[+lens].constrained)});
  expect(constrained).toEqual([i===0,i===1]);
  views.close();
});
