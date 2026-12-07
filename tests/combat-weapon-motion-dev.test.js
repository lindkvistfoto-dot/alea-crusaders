import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {attackVector,developmentEnabled,visualHand,weaponMotionModel} from '../features/combat/weapon-motion-dev.js';

const bastard='weapon/8f352926-fc88-4f09-be96-c920bf813765/c000389b-68f2-4148-b1c5-577571941666.webp';
const short='weapon/392eecf3-0bec-4f5a-8467-e67e322a96bd/c227ddb4-478f-401e-84eb-fe00ec8ff5cb.webp';
const runtime=readFileSync(new URL('../features/combat/runtime.js',import.meta.url),'utf8');
const range=runtime.slice(runtime.indexOf('function combatNeutralMeleeCue('),runtime.indexOf('async function combatResolveAttackAction('));

function fixture({gm=true,reduce=false,engine=true,art=bastard,env='development'}={}){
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
  combatRuntimeGeometry:()=>({xPitch:24,rowPitch:20,offsetX:0,offsetY:0,size:12}),combatFootprintCells:c=>[c],
  combatCanManage:()=>gm,ruleWeaponForItem:()=>({name:'Bastardsvärd',category:'melee',image_path:art}),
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
