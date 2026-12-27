import {test} from 'vitest';
import assert from 'node:assert/strict';
import {softwareVillage} from '../dev-tests/gaia-140/cpu.js';
import {shot} from '../dev-tests/gaia-140/trial.js';
import {project} from '../features/map/prometheus/pixi-camera.js';

test('software terrain follows both lenses, bakes light changes and releases its buffers',()=>{
  let frame;
  const canvas={width:300,height:220};
  const ctx={canvas,createImageData(width,height){
    return {width,height,data:new Uint8ClampedArray(width*height*4)};
  },putImageData(image){frame=image.data.slice();}};
  const scene=softwareVillage();
  const render=(view,yaw,light,flame=true)=>{
    const {width:w,height:h}=canvas;
    const {rect}=shot({view,yaw,light,flame,w,h,zoom:1});
    scene.draw(ctx,rect);
    assert.equal(frame.length,w*h*4);
    assert.equal(frame[3],0);
    const {cam}=rect;
    for(const [x,z] of [[6.1,7.5],[8.65,6],[7.8,10.5]]){
      const [u,v]=project(cam,x-cam.cx,0,z-cam.cy);
      assert.equal(frame[(Math.floor(v)*w+Math.floor(u))*4+3],255);
    }
    const covered=frame.filter((a,i)=>i%4===3&&a===255).length;
    assert.ok(covered>w*h*.23&&covered<w*h*.85);
    return frame;
  };
  try{
    const first=render(45,0,'morning');
    const rotated=render(45,.23,'morning');
    assert.notDeepEqual(first,rotated);
    assert.deepEqual(first,render(45,0,'morning'));
    const night=render(45,0,'night');
    assert.notDeepEqual(first,night);
    const dark=render(45,0,'night',false);
    assert.ok(night.some((c,i)=>i%4===0&&c>dark[i]+20));
    canvas.width=322;
    render(80,-.31,'evening');
  }finally{scene.destroy();}
  frame=null;
  scene.draw(ctx,{});
  assert.equal(frame,null);
},30000);
