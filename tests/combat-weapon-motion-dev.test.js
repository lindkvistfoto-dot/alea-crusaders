import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {attackVector,spearHexStroke,developmentEnabled,visualHand,weaponMotionModel} from '../features/combat/weapon-motion-dev.js';

const bastard='weapon/8f352926-fc88-4f09-be96-c920bf813765/c000389b-68f2-4148-b1c5-577571941666.webp';
const short='weapon/392eecf3-0bec-4f5a-8467-e67e322a96bd/c227ddb4-478f-401e-84eb-fe00ec8ff5cb.webp';
const shortSpear='weapon/db604287-f5f4-4239-94ab-628cc2410112/10503f15-48f7-4b6e-b5e6-9652bf756b22.webp';
const longSpear='weapon/1218ba28-dbca-42fa-b2e1-d3c036e5c596/090c6c61-c8f2-47b7-b3a2-c558a829de60.webp';
const thrownSpear='weapon/87ee8315-e756-4077-847b-330aed1b2900/47229a12-ef94-46de-b7de-1496990e14bb.webp';
const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=runtime.slice(runtime.indexOf('function combatNeutralMeleeCue('),runtime.indexOf('async function combatResolveAttackAction('));

function fixture({gm=true,reduce=false,engine=true,art=bastard,env='development',rule={name:'Bastardsvärd',category:'melee'},footprint}={}){
 const children=[];
 const node=()=>({dataset:{},attrs:{},setAttribute(key,value){this.attrs[key]=value;},remove:vi.fn()});
 const token={getAttribute:()=>actor.id,animate:vi.fn()};
 const svg={isConnected:true,appendChild:vi.fn(n=>children.push(n)),querySelectorAll:vi.fn(()=>[token])};
 const actor={id:'astrid',q:1,r:1,visible_to_players:true};
 const target={id:'skeleton',q:2,r:0,visible_to_players:true};
 const weapon={equipId:'main',name:'Dödsbringaren'};
 const handle={stop:vi.fn(),finish:vi.fn()};
 const engineMock={weaponMotionModel,play:vi.fn(()=>handle)};
 const ctx={
  window:{ALEA_SUPABASE_CONFIG:{name:env},matchMedia:()=>({matches:reduce}),aleaBattleWeaponMotion:engine?engineMock:null,
   aleaEquipmentArt:{src:x=>x},aleaHermesAssetResolver:{reference:rule=>rule?.image_path}},
  document:{querySelector:()=>svg,createElementNS:()=>node()},
  combatRuntimeGeometry:()=>({xPitch:24,rowPitch:20,offsetX:0,offsetY:0,size:12}),combatFootprintCells:c=>c===actor&&footprint?footprint:[c],
  combatCanManage:()=>gm,ruleWeaponForItem:()=>({...rule,image_path:art}),
  combatAttackProfile:()=>({currentEquipment:{leftHand:{kind:'weapon',itemId:'main'}}}),
  setTimeout:vi.fn(()=>1),clearTimeout:vi.fn()
 };
 runInNewContext(range,ctx);
 return {ctx,actor,target,weapon,engineMock,handle,children,token};
}

describe('DEV weapon motion',()=>{
 it('aims at all six neighboring hexes, including up-right at −60°',()=>{
   const directions=[[2,0],[1,Math.sqrt(3)],[-1,Math.sqrt(3)],[-2,0],[-1,-Math.sqrt(3)],[1,-Math.sqrt(3)]];
   directions.forEach(([x,y],i)=>{
    const a=attackVector({x:4,y:5},{x:4+x,y:5+y});
    expect(a.distance).toBeCloseTo(2);
    expect((Math.round(a.angle*180/Math.PI)+360)%360).toBe(i*60);
   });
   expect(attackVector({x:1,y:1},{x:1,y:1})).toBeNull();
 });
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
   run.ctx.combatStartMeleeFx(run.actor,run.target,run.weapon);
   expect(run.engineMock.play.mock.calls[0][0]).toMatchObject({
    mode:'thrust',hexThrust:true,fromHex:{x:24,y:0},hexSize:11.64,reference:art
   });
 });
 it('keeps the thrown spear out of the melee animation',()=>{
   const rule={name:'Kastspjut',category:'thrown',weapon_class:'spjut',image_path:thrownSpear};
   expect(weaponMotionModel({name:rule.name},rule,{},null,x=>x)).toBeNull();
 });
 it('honors the chosen equipped hand; mirrors two-handed art only if the primary hand is left',()=>{
   const ref={kind:'weapon',itemId:'id'};
   expect(visualHand({currentEquipment:{leftHand:ref}},'id')).toBe('left');
   expect(visualHand({currentEquipment:{rightHand:ref},dominant_hand:'left'},'id')).toBe('right');
   expect(visualHand({currentEquipment:{leftHand:ref,rightHand:ref},dominant_hand:'left'},'id')).toBe('left');
 });
 it('is active in ordinary DEV, not on LIVE',()=>{
   expect(developmentEnabled({name:'development'})).toBe(true);
   expect(developmentEnabled({name:'live'})).toBe(false);
   expect(developmentEnabled(undefined)).toBe(false);
 });
 it('selects the exact Bastardsvärd and Kortsvärd master art and skips unfamiliar overrides',()=>{
   const profile={currentEquipment:{leftHand:{kind:'weapon',itemId:'l'},rightHand:{kind:'weapon',itemId:'r'}}};
   const url=x=>'https://art.test/'+x;
   const a={name:'Dödsbringaren',equipId:'l'}, weapon={name:'Kortsvärd',equipId:'r'};
   expect(weaponMotionModel(a,{name:'Bastardsvärd',image_path:bastard},profile,null,url)).toEqual({reference:bastard,mode:'sweep',url:url(bastard),hand:'left'});
   expect(weaponMotionModel(weapon,{name:'Kortsvärd',image_path:short},profile,null,url)).toEqual({reference:short,mode:'sweep',url:url(short),hand:'right'});
   expect(weaponMotionModel({...a,imageOverridePath:'not-calibrated.webp'},{image_path:bastard},profile,null,url)).toBeNull();
   expect(weaponMotionModel({...a,imageOverridePath:short},{image_path:bastard},profile,null,url).reference).toBe(short);
 });
 it('uses Astrids actual Dödsbringaren override in her equipped left hand',()=>{
   const rule={name:'Bastardsvärd',category:'melee',weapon_class:'ovriga_svard'};
   const run=fixture({art:bastard,rule});
   const reference='item/66e4fd1b-ccd1-49a5-bbed-2b7264981732/08dae9c5-1c1f-4836-b98a-485ed999181e/d656cb9b-833a-4ac9-a422-1b589dfaec23.webp';
   run.ctx.combatStartMeleeFx(run.actor,run.target,{...run.weapon,imageOverridePath:reference});
   expect(run.engineMock.play.mock.calls[0][0]).toMatchObject({
    reference,mode:'sweep',url:reference,hand:'left'
   });
   expect(run.children).toHaveLength(0);
 });
 it('runs Pixi on ordinary DEV, uses the selected hand and centers, never animates the token',()=>{
   const {ctx,actor,target,weapon,engineMock,handle,children,token}=fixture();
   const fx=ctx.combatStartMeleeFx(actor,target,weapon);
   const options=engineMock.play.mock.calls[0][0];
   expect(options).toMatchObject({a:{x:36,y:20},b:{x:48,y:0},reference:bastard,hand:'left'});
   expect(children).toHaveLength(0);
   expect(token.animate).not.toHaveBeenCalled();
   fx.finish('success');
   expect(children).toHaveLength(0); // a successful skill roll does not paint a hit
   options.onFailure();
   expect(children[0].attrs).toMatchObject({class:'combat-melee-direction-cue','aria-hidden':'true','pointer-events':'none'});
   fx.stop();
   expect(handle.stop).toHaveBeenCalledOnce();
   expect(children[0].remove).toHaveBeenCalledOnce();
 });
 it.each([{reduce:true},{engine:false},{art:'unknown.webp'}])('uses an immobile neutral cue with %j',options=>{
   const {ctx,actor,target,weapon,engineMock,children,token}=fixture(options);
   ctx.combatStartMeleeFx(actor,target,weapon)?.finish('fail');
   expect(engineMock.play).not.toHaveBeenCalled();
   expect(children.map(child=>child.attrs.class)).toEqual(['combat-melee-direction-cue']);
   expect(token.animate).not.toHaveBeenCalled();
 });
 it('does not expose either hidden participant to the player',()=>{
   for(const subject of ['actor','target']){
    const run=fixture({gm:false});
    run[subject].visible_to_players=false;
    expect(run.ctx.combatStartMeleeFx(run.actor,run.target,run.weapon)).toBeNull();
    expect(run.engineMock.play).not.toHaveBeenCalled();
    expect(run.children).toEqual([]);
   }
 });
});
