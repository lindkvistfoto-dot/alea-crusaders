import {describe,expect,it,vi,afterEach} from 'vitest';
import {View3D,Vector3} from '@pixi/3d';
import {cameraRig} from '../apps/diamondview/camera.js';
import {CameraPrint,selectProfile,sizePicture,profiles} from '../apps/diamondview/profiles.js';
import {meter,profileTrial} from '../apps/diamondview/performance.js';

describe('DiamondView · camera profiles',()=>{
  it('accepts only known modes and defaults to the match picture',()=>{
    for(const name of profiles) expect(selectProfile(name)).toBe(name);
    for(const name of [null,undefined,'','toString','film']) expect(selectProfile(name)).toBe('broadcast');
  });
  it('keeps the same projection in every panel and restores the original view',()=>{
    const view=new View3D();
    const aim=cameraRig(view,()=>{});
    const ball={visible:true,position:new Vector3(0,1,-.48)};
    const effect=new CameraPrint();
    const at=(name,w)=>{
      sizePicture(view,w,432,name);
      const key=aim('auto',5.2);
      effect.frame(view,name,key,5.2,1,ball,true);
      const {uBall,uProfile}=effect.uniforms.uniforms;
      expect(uProfile[0]).toBe(profiles.indexOf(name));
      expect(uProfile[1]).toBe(name==='compare'?3:1);
      expect(view.width*view.scale.x).toBe(w);
      if(ball.visible) expect(uBall[0]).toBeGreaterThan(0);
      expect(uBall[0]).toBeLessThan(1);
      return Array.from(uBall);
    };
    const source=at('broadcast',640);
    expect(at('compare',1920)).toEqual(source);
    expect(at('cinematic',640)).toEqual(source);
    expect(at('replay',640)).toEqual(source);
    ball.visible=false;
    expect(at('compare',1920)[0]).toBeLessThan(0);
  });
  it('reads one colour and depth buffer with the same pass for every profile',()=>{
    const effect=new CameraPrint();
    expect(effect.stage).toBe('afterToneMapping');
    for(const shader of [effect.fragment.gl,effect.fragment.gpu]){
      expect(shader).toContain('linearDepth(sampleDepth(p))');
      expect(shader).toContain('fract(uv.x*count)');
      expect(shader).toContain('dvGrade');
    }
    const view=new View3D({passes:[effect]});
    for(const name of profiles) {
      sizePicture(view,393,208,name);
      expect(view.passes).toHaveLength(1);
      expect(view.passes[0]).toBe(effect);
    }
  });
  it('starts fresh measurements when switching look',()=>{
    const canvas={width:1920,height:432,dataset:{profile:'compare'}};
    const output={hidden:false},button={};
    const stats=meter(canvas,button,output,'WebGL 2',new Map([['center','Centerfield']]));
    stats.sample(50,100,true,'center');
    expect(output.textContent).toContain('20.0 fps');
    canvas.dataset.profile='replay';
    stats.reset();
    expect(output.textContent).toContain('REPLAY');
    expect(output.textContent).not.toContain('20.0 fps');
  });
});

describe('same-play performance trial',()=>{
  afterEach(()=>vi.unstubAllGlobals());
  function setup(){
    const panel={setAttribute(){},remove:vi.fn()};
    const canvas=Object.assign(new EventTarget(),{width:1280,height:580,closest:()=>({append(){}})});
    const play=vi.fn(key=>{canvas.height=key==='compare'?533:580});
    const read=vi.fn(()=>({fps:59.94,p95:16.68}));
    vi.stubGlobal('document',{createElement:()=>panel});
    vi.stubGlobal('window',new EventTarget());
    const finish=profileTrial({names:profiles,canvas,backend:'WebGPU',play,read});
    return {panel,play,read,finish};
  }
  it('records each run once including its own dimensions and stops after comparison',()=>{
    const {panel,play,read,finish}=setup();
    expect(play).toHaveBeenCalledTimes(1);
    for(let i=0;i<5;i++) finish();
    expect(play.mock.calls.flat()).toEqual(profiles);
    expect(read).toHaveBeenCalledTimes(4);
    expect(panel.textContent).toContain('Broadcast · 1280×580 · 59.9 fps · P95 16.7 ms');
    expect(panel.textContent).toContain('Jämför · 1280×533');
    expect(panel.textContent).toContain('Klart');
  });
  it('cancels the series if the user intervenes or changes viewport',()=>{
    for(const event of ['pointerdown','keydown','resize','visibilitychange']){
      const {panel,play,read,finish}=setup();
      window.dispatchEvent(new Event(event));
      finish();
      expect(play).toHaveBeenCalledTimes(1);
      expect(read).not.toHaveBeenCalled();
      expect(panel.remove).toHaveBeenCalledOnce();
    }
  });
});
