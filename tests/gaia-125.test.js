import {it,expect} from 'vitest';
import {bystridFoundation} from '../features/map/adventure-battle-setup.js';
import {planeMatrix} from '../features/map/prometheus/gaia.js';
import {framing,project,groundMatrix} from '../features/map/prometheus/pixi-camera.js';

it('restricts GAIA to the two Bystrid boards in DEV',()=>{
  const dev='https://wkiuyklzzroavclnsxna.supabase.co',campaign='8cc37c85-5b1a-4fea-805f-9b9862e698dc';
  const size={width:1254,height:1254};
  const trial={...size,id:'96cc5310-4bfe-4fb8-b68e-24f057644d3a'};
  const play={...size,id:'c1c82cce-073d-4c3f-8f0c-b7244c759521'};
  expect(bystridFoundation(trial,campaign,dev)).toEqual(size);
  expect(bystridFoundation(play,'other',dev)).toEqual(size);
  expect(bystridFoundation(trial,'other',dev)).toBeUndefined();
  expect(bystridFoundation(play,campaign,'https://wbmosmkirsitkonejzpg.supabase.co')).toBeUndefined();
  expect(bystridFoundation({...trial,id:'other'},campaign,dev)).toBeUndefined();
});

function xy(m,x,y){
  const w=x*m[3]+y*m[7]+m[15];
  return [0,1].map(i=>(x*m[i]+y*m[i+4]+m[i+12])/w);
}
it.each(['map','low','fight','duel','portrait'])('joins the top to the SVG and bottom to the table in %s',mode=>{
  const svg={clientWidth:820,clientHeight:660,viewBox:{baseVal:{width:1800,height:1400,x:-114,y:-6}}};
  for(const yaw of [-2.7,-1.57,0,.52,1.3,Math.PI]){
    const {cam}=framing(svg,[{x:611,y:549,r:45,id:'a',model:'astrid'}],{},mode,'a',null,yaw);
    const x=-cam.cx/cam.r,z=-cam.cy/cam.r;
    const edge=planeMatrix(cam,[x,0,z],[1,0,0],[0,-1,0]);
    const grid=planeMatrix(cam,[x,-2,z],[1,0,0],[0,0,1]);
    for(const u of [0,3,12]){
      const top=xy(groundMatrix(cam),cam.px+(x+u)*cam.k,cam.py+z*cam.k);
      const bottom=xy(grid,u,0);
      for(const i of [0,1]){
        expect(xy(edge,u,0)[i]).toBeCloseTo(top[i],6);
        expect(xy(edge,u,2)[i]).toBeCloseTo(bottom[i],6);
        if(!cam.near)expect(bottom[i]).toBeCloseTo(project(cam,x+u,-2,z)[i],6);
      }
    }
  }
});
