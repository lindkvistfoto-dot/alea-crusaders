import {afterEach,expect,it,vi} from 'vitest';
import {Container} from 'pixi.js';
import {hitCaption} from '../features/map/prometheus/second-hit-caption.js';

afterEach(()=>vi.unstubAllGlobals());

function setup(){
  const text=[];
  const context={
    clearRect(){text.length=0;},fillText(value){text.push(value);},
    createLinearGradient:()=>({addColorStop(){}}),fillRect(){},beginPath(){},
    lineTo(){},moveTo(){},closePath(){},fill(){},stroke(){}
  };
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>context})});
  const stage=new Container(),paint=hitCaption(stage);
  const wound={id:'attack-1',label:'Höger arm',roll:6,progress:.4,
    damage:{gross_damage:8,armor_absorption:3,net_damage:5}};
  return {stage,paint,wound,text};
}

it('reuses one sprite and one upload through a full 3D reaction, then releases it',async()=>{
  const {stage,paint,wound,text}=setup();
  paint({w:704,h:528});
  expect(stage.children).toHaveLength(0);
  paint({w:704,h:528,wound});
  expect(text).toEqual(['6','TRÄFFOMRÅDE','Höger arm','8 skada − 3 ABS','−5 KP']);
  const [sprite]=stage.children,{texture}=sprite,{source}=texture;
  const uploaded=vi.fn();
  source.on('update',uploaded);
  for(let i=0;i<60;i++)paint({w:768,h:576,wound:{...wound,damage:{...wound.damage},progress:i/60}});
  expect(uploaded).not.toHaveBeenCalled();
  expect(sprite.alpha).toBeLessThan(.2);
  expect(sprite.width).toBe(768);
  expect(sprite.y).toBeGreaterThan(576-sprite.height);
  paint({w:768,h:576});
  expect(sprite.visible).toBe(false);
  wound.id='next';wound.label='Bröstkorg';
  paint({w:768,h:576,wound});
  expect(stage.children).toHaveLength(1);
  expect(stage.children[0]).toBe(sprite);
  expect(sprite.visible).toBe(true);
  expect(text).toContain('Bröstkorg');
  expect(uploaded).toHaveBeenCalledOnce();
  stage.destroy({children:true});await Promise.resolve();
  expect(texture.destroyed).toBe(true);
  expect(source.resource).toBeNull();
});

it('shows confirmed ward points and drops missing or inconsistent details even on the same row',()=>{
  const {stage,paint,wound,text}=setup();
  const draw=()=>paint({w:352,h:264,wound});
  wound.damage.effect_protection=1;
  wound.damage.net_damage=4;
  draw();
  expect(text).toContain('8 skada − 3 ABS − 1 skydd');
  delete wound.roll;
  delete wound.damage.effect_protection;
  draw();
  expect(text).toEqual(['TRÄFFOMRÅDE','Höger arm','−4 KP']);
  delete wound.damage.armor_absorption;
  draw();
  expect(text).toEqual(['TRÄFFOMRÅDE','Höger arm','−4 KP']);
  stage.destroy({children:true});
});
