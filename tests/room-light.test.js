import {it,expect} from 'vitest';
import {lightDensity,roomLamp,lampFrame} from '../features/map/prometheus/room-light.js';
import {createRoomSource} from '../features/map/prometheus/room-source.js';

const map={id:'a',width:6144,height:3072};
it('lets Film bake to source resolution up to the device limit and preserves the compact editor',()=>{
  expect(lightDensity(map,map,8192,true)).toBe(1);
  expect(lightDensity(map,map,4096,true)).toBe(2/3);
  expect(lightDensity(map,{width:1536,height:768},8192,true)).toBe(.25);
  expect(lightDensity(map,map,8192,false)).toBe(1/3);
});
it('does not duplicate a summon, directional light or hidden or extinguished lamp',()=>{
  const base={type:'fackla',on:true,color:'#ffc020',intensity:1,motion:.3};
  for(const delta of [{on:false},{player_visible:false},{type:'solljus'},{type:'eldande'},{intensity:0}])
    expect(roomLamp({...base,...delta},[100,200],250)).toBeUndefined();
  const lamp=roomLamp(base,[100,200],250);
  const scene={cx:80,cy:160,r:20};
  expect(lampFrame(lamp,scene,0)).toMatchObject({x:1,z:2,y:1.75,range:12.5,color:0xffc020});
  expect(lampFrame(lamp,scene,0).power).not.toEqual(lampFrame(lamp,scene,350).power);
  const areas=[{shape_type:'rect',shape_data:{x:0,y:0,width:300,height:400},status:'explored'}];
  const lamps=[lamp,{...lamp,x:800}];
  const read=createRoomSource();
  expect(read({map,areas,lamps}).lamps).toEqual([lamp]);
  areas[0].status='unknown';
  expect(read({map,areas,lamps}).lamps).toBeUndefined();
});
