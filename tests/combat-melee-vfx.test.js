import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {attackVector,spearHexStroke,weaponMotionModel} from '../features/combat/weapon-motion.js';

const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const source=runtime.slice(runtime.indexOf('function combatStartMeleeFx('),runtime.indexOf('async function combatResolveAttackAction('));
const bastard='weapon/8f352926-fc88-4f09-be96-c920bf813765/c000389b-68f2-4148-b1c5-577571941666.webp';
const short='weapon/392eecf3-0bec-4f5a-8467-e67e322a96bd/c227ddb4-478f-401e-84eb-fe00ec8ff5cb.webp';

const shortSpear='weapon/db604287-f5f4-4239-94ab-628cc2410112/10503f15-48f7-4b6e-b5e6-9652bf756b22.webp';
const longSpear='weapon/1218ba28-dbca-42fa-b2e1-d3c036e5c596/090c6c61-c8f2-47b7-b3a2-c558a829de60.webp';
const thrownSpear='weapon/87ee8315-e756-4077-847b-330aed1b2900/47229a12-ef94-46de-b7de-1496990e14bb.webp';

function fixture({gm=true,reduce=false,art=bastard,rule={name:'Bastardsvärd'},footprint}={}){
 const actor={id:'astrid',q:1,r:1,visible_to_players:true},target={id:'skeleton',q:2,r:0,visible_to_players:true};
 const weapon={equipId:'chosen',name:'Dödsbringaren'};
 const token={},other={},nodes=[],svg={isConnected:true,contains:el=>el===token||el===other,
  querySelector:sel=>sel.includes(actor.id)?token:other,appendChild:n=>nodes.push(n)};
 const handle={stop:vi.fn(),started:()=>true},play=vi.fn(()=>handle);
 const ctx={window:{matchMedia:()=>({matches:reduce}),aleaBattleWeaponMotion:{play,weaponMotionModel},
  aleaEquipmentArt:{src:s=>s}},CSS:{escape:s=>s},
  document:{querySelector:()=>svg,createElementNS:()=>({attrs:{},setAttribute(k,v){this.attrs[k]=v},remove(){}})},
  combatRuntimeGeometry:()=>({xPitch:24,rowPitch:20,offsetX:0,offsetY:0,size:12}),combatFootprintCells:c=>c===actor&&footprint?footprint:[c],
  combatCanManage:()=>gm,ruleWeaponForItem:()=>({...rule,image_path:art}),combatAttackProfile:()=>({currentEquipment:{leftHand:{kind:'weapon',itemId:'chosen'}}}),
  combatSlashSpriteStyle:outcome=>outcome==='success'?'classic':null,combatSlashSpriteOnMap:vi.fn(),setTimeout:()=>1,clearTimeout(){}};
 runInNewContext(source,ctx);
 return {actor,target,weapon,svg,nodes,play,handle,sprite:ctx.combatSlashSpriteOnMap,start:ctx.combatStartMeleeFx};
}

describe('stationary melee presentation',()=>{
 it('starts on the facing edge for all six neighboring directions',()=>{
   for(let i=0;i<6;i++){
    const angle=i*Math.PI/3, toward={x:120*Math.cos(angle),y:120*Math.sin(angle)};
    const stroke=spearHexStroke({x:0,y:0},toward,40);
    expect(stroke.origin.x).toBeCloseTo(20*Math.sqrt(3)*Math.cos(angle));
    expect(stroke.origin.y).toBeCloseTo(20*Math.sqrt(3)*Math.sin(angle));
    expect(stroke.reach).toBeGreaterThan(0);
   }
   expect(spearHexStroke({x:0,y:0},{x:0,y:120},40).origin.y).toBeCloseTo(40);
   expect(spearHexStroke({x:0,y:0},{x:0,y:5},40)).toBeNull();
 });
 it.each([shortSpear,longSpear])('calibrates the master spear and uses the closest occupied hex, not the group centre: %s',art=>{
   const run=fixture({art,rule:{name:'Spjut',category:'melee',weapon_class:'spjut'},
    footprint:[{q:0,r:1},{q:1,r:0}]});
   run.start(run.actor,run.target,run.weapon);
   expect(run.play.mock.calls[0][0]).toMatchObject({
    mode:'thrust',hexThrust:true,fromHex:{x:24,y:0},hexSize:11.64,reference:art
   });
 });
 it('keeps the thrown spear out of the melee animation',()=>{
   const rule={name:'Kastspjut',category:'thrown',weapon_class:'spjut',image_path:thrownSpear};
   expect(weaponMotionModel({name:rule.name},rule,{},null,x=>x)).toBeNull();
 });
 it('uses Astrids actual Dödsbringaren override in her equipped left hand',()=>{
   const rule={name:'Bastardsvärd',category:'melee',weapon_class:'ovriga_svard'};
   const run=fixture({art:bastard,rule});
   const reference='item/66e4fd1b-ccd1-49a5-bbed-2b7264981732/08dae9c5-1c1f-4836-b98a-485ed999181e/d656cb9b-833a-4ac9-a422-1b589dfaec23.webp';
   run.start(run.actor,run.target,{...run.weapon,imageOverridePath:reference});
   expect(run.play.mock.calls[0][0]).toMatchObject({
    reference,mode:'sweep',url:reference,hand:'left'
   });
   expect(run.nodes).toHaveLength(0);
 });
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
