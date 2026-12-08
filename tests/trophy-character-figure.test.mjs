import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const room=readFileSync(new URL('../features/trophy-room/room.js',import.meta.url),'utf8');
const armor='data:image/webp;base64,YQ==',base='data:image/png;base64,Yg==';
function setup(){
 const images=[],layer={},cutout={removeAttribute(key){delete this[key]}};
 const picker={value:'',addEventListener(){}};
 const ids={trophyRoomCharacter:picker,trophyRoomCharacterLayer:layer,trophyRoomCharacterCutout:cutout};
 const roster=[
  {id:1,name:'A',figureImages:{armored:armor,base}},
  {id:2,identity:{namn:'B'},figureImages:{base}},
  {id:3,name:'C',data:{figureImages:{base}}},
  {id:4,figureImages:{armored:'https://example.org/a.png',base:'data:image/svg+xml;base64,Yg=='}}
 ];
 const window={ArcaneAwardRenderer:{},addEventListener(){},shopEligibleBuyers:()=>roster};
 runInNewContext(room.replace('})(window);','root.renderCharacter=renderCharacter;})(window);'),{
  window,document:{getElementById:id=>ids[id]||null},Image:class{constructor(){images.push(this)}}
 });
 return {images,layer,cutout,select(id){picker.value=String(id);window.renderCharacter()}};
}

describe('Trophy room character selection',()=>{
 it('keeps the existing armor art and uses the equipment figure for either roster shape',()=>{
  const {images,layer,cutout,select}=setup();
  for(const [id,src,alt] of [[1,armor,'A i rustning'],[2,base,'B'],[3,base,'C']]){
   select(id);
   expect(layer.hidden).toBe(true);
   expect(images.at(-1).src).toBe(src);
   images.at(-1).onload();
   expect(layer.hidden).toBe(false);
   expect(cutout).toMatchObject({src,alt});
  }
 });
 it('falls back after a decode error and clears missing or unsafe selections',()=>{
  const {images,layer,cutout,select}=setup();
  select(1);images[0].onerror();images[1].onload();
  expect(cutout).toMatchObject({src:base,alt:'A'});
  for(const id of [4,'',99]){
   select(id);
   expect(layer.hidden).toBe(true);
   expect(cutout.src).toBeUndefined();
   expect(cutout.alt).toBe('');
   expect(images).toHaveLength(2);
  }
 });
 it('ignores a previous selection finishing late and hides an unreadable last image',()=>{
  const {images,layer,cutout,select}=setup();
  select(1);select(2);images[1].onload();images[0].onload();
  expect(cutout).toMatchObject({src:base,alt:'B'});
  select(3);images[2].onerror();
  expect(layer.hidden).toBe(true);
  expect(cutout.src).toBeUndefined();
 });
});
