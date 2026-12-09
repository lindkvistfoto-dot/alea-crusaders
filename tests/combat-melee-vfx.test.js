import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {attackVector,weaponMotionModel} from '../features/combat/weapon-motion.js';

const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const source=runtime.slice(runtime.indexOf('function combatStartMeleeFx('),runtime.indexOf('async function combatResolveAttackAction('));
const bastard='weapon/8f352926-fc88-4f09-be96-c920bf813765/c000389b-68f2-4148-b1c5-577571941666.webp';
const short='weapon/392eecf3-0bec-4f5a-8467-e67e322a96bd/c227ddb4-478f-401e-84eb-fe00ec8ff5cb.webp';

function fixture({gm=true,reduce=false,art=bastard}={}){
 const actor={id:'astrid',q:1,r:1,visible_to_players:true},target={id:'skeleton',q:2,r:0,visible_to_players:true};
 const weapon={equipId:'chosen',name:'Dödsbringaren'};
 const token={},other={},nodes=[],svg={isConnected:true,contains:el=>el===token||el===other,
  querySelector:sel=>sel.includes(actor.id)?token:other,appendChild:n=>nodes.push(n)};
 const handle={stop:vi.fn(),started:()=>true},play=vi.fn(()=>handle);
 const ctx={window:{matchMedia:()=>({matches:reduce}),aleaBattleWeaponMotion:{play,weaponMotionModel},
  aleaEquipmentArt:{src:s=>s}},CSS:{escape:s=>s},
  document:{querySelector:()=>svg,createElementNS:()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v},remove(){}})},
  combatRuntimeGeometry:()=>({xPitch:24,rowPitch:20,offsetX:0,offsetY:0,size:12}),combatFootprintCells:c=>[c],
  combatCanManage:()=>gm,ruleWeaponForItem:()=>({name:'Bastardsvärd',image_path:art}),combatAttackProfile:()=>({currentEquipment:{leftHand:{kind:'weapon',itemId:'chosen'}}}),
  combatSlashSpriteStyle:outcome=>outcome==='success'?'classic':null,combatSlashSpriteOnMap:vi.fn(),setTimeout:()=>1,clearTimeout(){}};
 runInNewContext(source,ctx);
 return {actor,target,weapon,svg,nodes,play,handle,sprite:ctx.combatSlashSpriteOnMap,start:ctx.combatStartMeleeFx};
}

describe('stationary melee presentation',()=>{
 it('plays the selected hand and art toward the resolved target and observes board replacement',()=>{
  const {actor,target,weapon,svg,start,play,nodes}=fixture();
  start(actor,target,weapon);
  const [options]=play.mock.calls[0];
  expect(options).toMatchObject({a:{x:36,y:20},b:{x:48,y:0},reference:bastard,hand:'left'});
  expect(attackVector(options.a,options.b).angle).toBeLessThan(0);
  expect(options.isCurrent()).toBe(true);
  svg.isConnected=false;expect(options.isCurrent()).toBe(false);options.onFailure();
  expect(nodes).toHaveLength(0);
 });
 it('uses the selected short sword override and rejects uncalibrated art',()=>{
  const {actor,target,weapon,start,play}=fixture();
  start(actor,target,{...weapon,imageOverridePath:short});expect(play.mock.calls[0][0].reference).toBe(short);
  start(actor,target,{...weapon,imageOverridePath:'unknown.webp'});expect(play).toHaveBeenCalledTimes(1);
 });
 it.each([{reduce:true},{art:''}])('shows only a neutral direction until a successful result',opt=>{
  const {actor,target,weapon,start,nodes,play}=fixture(opt);
  start(actor,target,weapon).finish('fail');
  expect(nodes.map(n=>n.attrs.class)).toEqual(['combat-melee-direction-cue']);expect(play).not.toHaveBeenCalled();
  start(actor,target,weapon).finish('success');
  expect(nodes.at(-1).attrs).toMatchObject({class:'combat-melee-target-cue',cx:48,cy:0});
 });
 it('uses the existing resolved slash for a rendered blade and cancels a late blade before showing a fallback hit',()=>{
  const {actor,target,weapon,start,handle,sprite,nodes}=fixture();
  const shown=start(actor,target,weapon);shown.finish('success');shown.finish('success');expect(sprite).toHaveBeenCalledTimes(1);
  handle.started=()=>false;start(actor,target,weapon).finish('success');
  expect(handle.stop).toHaveBeenCalledOnce();expect(sprite).toHaveBeenCalledTimes(1);
  expect(nodes.at(-1).attrs.class).toBe('combat-melee-target-cue');
 });
 it('drops hidden, absent and reserve figures before selecting art, even when the weapon is known',()=>{
  const {actor,target,weapon,start,play,nodes,svg}=fixture({gm:false});
  for(const hidden of [actor,target]){
   hidden.visible_to_players=false;expect(start(actor,target,weapon)).toBeNull();hidden.visible_to_players=true;
  }
  target.state={in_reserve:true};expect(start(actor,target,weapon)).toBeNull();target.state={};
  svg.querySelector=()=>null;expect(start(actor,target,weapon)).toBeNull();
  expect(play).not.toHaveBeenCalled();expect(nodes).toHaveLength(0);
 });
});
