import {expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {BRAZIERS,SUNBEAMS,sceneBox,canAnimate} from '../features/trophy-room/atmosphere-model.js';

it('fits the effect layer over the painting without stretching or losing letterbox offsets',()=>{
  expect(sceneBox(1280,720)).toEqual({left:0,top:0,width:1280,height:720});
  expect(sceneBox(1000,720)).toEqual({left:0,top:78.75,width:1000,height:562.5});
  expect(sceneBox(800,360)).toEqual({left:80,top:0,width:640,height:360});
  expect(sceneBox(320,180)).toEqual({left:0,top:0,width:320,height:180});
});
it('keeps animated anchors within the source painting',()=>{
  for(const [x,y,size] of BRAZIERS) expect(x>0 && x<1280 && y>0 && y<720 && size>0).toBe(true);
  for(const [x,y,x2,y2] of SUNBEAMS) expect(x>480 && x<810 && y<24 && x2>0 && x2<1280 && y2>y).toBe(true);
});
it('never runs while loading, off screen, paused or in reduced-motion mode',()=>{
  const active={ready:true,visible:true,tabVisible:true,onScreen:true,reduced:false,enabled:true};
  expect(canAnimate(active)).toBe(true);
  for(const key of Object.keys(active)) expect(canAnimate({...active,[key]:!active[key]})).toBe(false);
});
it('mounts inside the existing room camera, using the readiness of the published painting',()=>{
  const entry=readFileSync(new URL('../features/trophy-room/atmosphere-entry.js',import.meta.url),'utf8');
  expect(entry).toContain("getElementById('trophyRoomScene')");
  expect(entry).toContain("viewport.dataset.ready==='true'");
});
