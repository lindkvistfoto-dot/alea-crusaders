import {describe,expect,it} from 'vitest';
import {View3D} from '@pixi/3d';
import {cameraRig,cameras} from '../apps/diamondview/camera.js';
import {createPlay,clock} from '../apps/diamondview/game.js';
import {optics} from '../apps/diamondview/optics.js';

describe('DiamondView lens cues',()=>{
  const view=new View3D({width:1920,height:1080});
  const aim=cameraRig(view,()=>{});
  const play=createPlay(view.root);
  function sample(t,key='auto',speed=1){
    play.update(t);
    const camera=aim(key,t);
    return optics(camera,t,speed,view.camera.position,play.ball.position,key==='auto');
  }

  it('pulls focus from the pitcher to the batter and keeps the pitch sharp',()=>{
    let previous=sample(clock.pitch).focus;
    for(let i=1;i<=30;i++){
      const {focus,range}=sample(clock.pitch+i/60);
      expect(focus).toBeGreaterThan(previous);
      expect(Math.abs(-view.camera.toLocal(play.ball.position).z-focus)).toBeLessThanOrEqual(range);
      previous=focus;
    }
    expect(previous-sample(clock.pitch).focus).toBeGreaterThan(16);
  });

  it('keeps the visible ball inside the sharp band through both throws and catches',()=>{
    const times=[clock.field,clock.throw,clock.second,clock.pivot,clock.first];
    for(let i=clock.hit*60;i<clock.first*60;i++) times.push(i/60);
    for(const t of times){
      const {focus,range}=sample(t);
      const depth=-view.camera.toLocal(play.ball.position).z;
      expect(Math.abs(depth-focus),'ball depth at '+t).toBeLessThan(range);
    }
  });

  it('has no directional smear at edits or in manual shots',()=>{
    for(const t of [0,2.8,5.29,6.46,8.63,11.15,clock.end]){
      expect(sample(t)).toMatchObject({motionX:0,motionY:0});
    }
    for(const [key] of cameras.slice(1)){
      const shot=sample(7.7,key);
      expect(shot.focus).toBeGreaterThan(0);
      expect(shot.range).toBeGreaterThan(0);
      expect(shot).toMatchObject({motionX:0,motionY:0});
    }
  });

  it('replays the same cues after a seek and shortens the trail in slow motion',()=>{
    for(const t of [5.8,7.5,9.25]){
      const shot=sample(t);
      sample(0);
      expect(sample(t)).toEqual(shot);
      expect(Math.hypot(shot.motionX,shot.motionY)).toBeGreaterThan(0);
      expect(sample(t,'auto',.25)).toEqual({...shot,motionX:shot.motionX/4,motionY:shot.motionY/4});
    }
  });
});
