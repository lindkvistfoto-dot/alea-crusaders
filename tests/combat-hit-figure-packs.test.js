import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const load=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const rendererSource=()=>{
 const source=load('src/main.js');
 return source.slice(source.indexOf('const TRANSPARENT_HIT_CAMERA='),source.indexOf('/* v0.33.65 — image-only hit location camera */'));
};
function loadRenderer(){
 const window={
  ALEA_HIT_BODY_MODEL:{src:'data:image/webp;base64,AAAA'},
  ALEA_HIT_BODY_ZONES:{
   outline:'M0 0 L10 0 L10 20 Z',viewBox:'0 0 1024 1536',
   zones:{head:{paths:['M0 0 L10 0 Z']},left_leg:{paths:['M0 0 L10 10 Z']}}
  }
 };
 runInNewContext(rendererSource(),{window});
 return window;
}
function loadRegistry(){
 const window={};
 runInNewContext(load('features/combat/hit-figures.js'),{window,console,Map,Set});
 return window.aleaHitFigures;
}
const complete=(race,gender)=>{
 const p=['neutral','head','chest','abdomen','left_arm','right_arm','left_leg','right_leg'];
 return p.map(part=>({race_id:race,gender,body_part:part,image_path:'figure/11111111-1111-4111-8111-111111111111.webp'}));
};

const flush=()=>new Promise(resolve=>setImmediate(resolve));
function hydration(records,storage){
 const window={},classes=new Set(['combat-hit-art-pending']);
 const img={isConnected:true,dataset:{hitRace:'Skelett',hitGender:'Man',hitPart:'head'},
  naturalWidth:0,naturalHeight:0,style:{setProperty(){}},parentElement:{style:{getPropertyValue(){return ""}},classList:{
   toggle(key,on){if(on)classes.add(key);else classes.delete(key)},
   remove(key){classes.delete(key)}
  }}};
 runInNewContext(load('features/combat/hit-figures.js'),{window,console:{warn(){}},
  dbJson:async()=>records,mapStorageFetch:storage,URL:{createObjectURL:()=> 'blob:skeleton'}});
 const root={querySelectorAll:()=>[img]};
 return {img,classes,warm:window.aleaHitFigures.warm,hydrate:()=>window.aleaHitFigures.hydrate(root)};
}
it('hides generic anatomy until the skeleton art actually loads, even across rerenders',async()=>{
 expect(loadRenderer().combatHitLocationFigureHtml({key:'head'})).toContain('combat-hit-art-pending');
 expect(load('src/styles/app.css')).toContain('.combat-hit-art-pending > .combat-hit-model-stage');
 let resolve,reads=0;
 const {img,classes,hydrate}=hydration(complete('skelett','male'),()=>{
  reads++;return new Promise(done=>{resolve=done});
 });
 await hydrate();await hydrate();
 expect(reads).toBe(1);
 expect(classes.has('combat-hit-art-pending')).toBe(true);
 resolve({ok:true,blob:async()=>({type:'image/webp'})});await flush();
 expect(img.src).toBe('blob:skeleton');
 expect(classes.has('combat-hit-art-pending')).toBe(true);
 img.onload();
 expect([...classes]).toEqual(['combat-hit-art-loaded']);
});
it('shows the anatomical fallback when the catalog has no pack or asset retrieval fails',async()=>{
 const absent=hydration([],()=>{throw new Error('unexpected fetch')});
 await absent.hydrate();
 expect([...absent.classes]).toEqual([]);
 const failed=hydration(complete('skelett','male'),async()=>({ok:false,status:404}));
 await failed.hydrate();await flush();
 expect([...failed.classes]).toEqual([]);
});
it('ignores a late image load for a detached target',async()=>{
 let resolve;
 const {img,classes,hydrate}=hydration(complete('skelett','male'),()=>new Promise(done=>{resolve=done}));
 await hydrate();img.isConnected=false;
 resolve({ok:true,blob:async()=>({type:'image/webp'})});await flush();
 expect(img.src).toBeUndefined();
 expect(classes.has('combat-hit-art-loaded')).toBe(false);
});
describe('Shared race/gender hit-location image packs',()=>{
 it('renders race, gender, and hit area within unchanged anatomical fallback camera',()=>{
  const window=loadRenderer();
  const html=window.combatHitLocationFigureHtml({key:'head',label:'Huvud',race:'Dvärg',gender:'Kvinna'});
  expect(html).toContain('class="combat-hit-art-image"');
  expect(html).toContain('data-hit-part="head"');
  expect(html).toContain('data-hit-race="Dvärg"');
  expect(html).toContain('data-hit-gender="Kvinna"');
  expect(html).toContain('class="combat-hit-camera"');
  expect(html).toContain('combat-hit-model-overlay');
  expect(html).toContain('--hit-scale:2.5');
 });
 it('uses desired gender first, then male of same race, then human female, then human male',()=>{
  const figures=loadRegistry();
  const all=[...complete('manniska','male'),...complete('manniska','female'),...complete('dvarg','male'),...complete('dvarg','female')];
  expect(figures.choosePack('Dvärg','Kvinna',all)?.key).toBe('dvarg|female');
  expect(figures.choosePack('Dvärg','Kvinna',all.filter(row=>!(row.race_id==='dvarg'&&row.gender==='female')))?.key).toBe('dvarg|male');
  expect(figures.choosePack('Dvärg','Kvinna',all.filter(row=>row.race_id==='manniska'))?.key).toBe('manniska|female');
  expect(figures.choosePack('Okänd ras','Kvinna',complete('manniska','male'))?.key).toBe('manniska|male');
 });
 it('does not use an incomplete series as if it were complete',()=>{
  const figures=loadRegistry();
  const partial=complete('dvarg','female').filter(x=>x.body_part!=='head');
  expect(figures.choosePack('Dvärg','Kvinna',partial)).toBeNull();
  expect(figures.choosePack('Dvärg','Kvinna',[...partial,...complete('manniska','male')])?.key).toBe('manniska|male');
 });
 it('normalizes absent gender to man and supports known humanoid race spellings',()=>{
  const figures=loadRegistry();
  expect(figures.normalizeRace('Människa')).toBe('manniska');
  expect(figures.normalizeRace('Humanoid anka')).toBe('anka');
  expect(figures.normalizeRace('Gråalv')).toBe('graalv');
  expect(figures.normalizeGender('')).toBe('male');
  expect(figures.normalizeGender('Kvinna')).toBe('female');
  expect(figures.candidateKeys('Anka','Kvinna').join(',')).toBe('anka|female,anka|male,manniska|female,manniska|male');
 });
 it('saves source race and gender in the defender snapshot and returned rolled hit',()=>{
  const source=load('features/combat/runtime.js');
  expect(source).toContain('race_name:stats.race_name,gender:stats.gender');
  expect(source).toContain('race:figureRace,gender:figureGender');
  expect(source).toContain('combatHydrateFigureIdentity()');
  expect(source).toContain("return attackMode==='melee'&&defenseMode==='parry_failed'?'B':'A'");
  expect(source).toContain('result.damage=await combatResolveDamage');
  expect(source).toContain('window.aleaHitFigures?.hydrate?.(body)');
 });
 it('has admin routing, persistent RLS table, and eight upload slots',()=>{
  const html=load('index.html'),legacy=load('legacy/app.js'),code=load('features/combat/hit-figures.js');
  const sql=load('supabase/legacy-migrations/pre-baseline/20261012130000_hit_figure_race_gender_registry.sql');
  expect(html).toContain('openAdminSection(\'specialImages\')');
  expect(html).toContain('id="adminHitFigures"');
  expect(html).toContain('features/combat/hit-figures.js');
  expect(legacy).toContain("activeAdminSection==='specialImages'");
  expect(code).toContain("'neutral','Neutral figur'");
  expect(code).toContain("rule_hit_figure_images?on_conflict=race_id,gender,body_part");
  expect(sql).toContain('private.is_admin()');
  expect(sql).toContain("'alea-hit-figures'");
  expect(sql).toContain('enable row level security');
 });
});

it('starts only the resolved art early, shares the in-flight blob and retries a failed warmup',async()=>{
 const rows=complete('skelett','male');
 const head='figure/22222222-1111-4111-8111-111111111111.webp';
 rows.find(r=>r.body_part==='head').image_path=head;
 const reads=[];
 let finish;
 const panel=hydration(rows,path=>{
  reads.push(path);
  if(reads.length===1)return Promise.resolve({ok:false,status:503});
  return new Promise(resolve=>{finish=resolve});
 });
 const location={race:'Skelett',gender:'Man',key:'head'};
 await panel.warm({...location,key:'other'});
 expect(reads).toEqual([]);
 await panel.warm(location);
 const pending=panel.warm(location);await flush();
 expect(reads).toEqual(Array(2).fill('object/alea-hit-figures/'+head));
 await panel.hydrate();
 expect(reads).toHaveLength(2);
 finish({ok:true,blob:async()=>({type:'image/webp'})});await pending;await flush();
 expect(panel.img.src).toBe('blob:skeleton');
});

it('resolves a LIVE hit without waiting for artwork, and skips absent hit tables',async()=>{
 const code=load('features/combat/runtime.js');
 const source=code.slice(code.indexOf('async function combatResolveHitLocation('),code.indexOf('let combatHitMaskSeq'));
 const reads=[];
 const resolve=runInNewContext(source+'\ncombatResolveHitLocation',{
  combatHitLocationProfile:()=> 'humanoid',combatHitLocationTableKey:mode=>mode,
  COMBAT_HIT_LOCATION_TABLES:{humanoid:{melee:{die:20,label:'Närstrid'}}},
  combatRollDice:async()=>({rolls:[{value:3}]}),
  combatHitLocationRule:()=>({row:{key:'head',label:'Huvud'}}),
  aleaHitFigures:{warm:location=>{reads.push(location);return new Promise(()=>{})}}
 });
 const target={state:{race_name:'Skelett',gender:'Man'}};
 expect(await resolve({},target,'missing')).toBeNull();
 expect(reads).toEqual([]);
 const result=await resolve({},target);
 expect(result).toMatchObject({key:'head',roll:3,race:'Skelett',gender:'Man'});
 expect(reads).toEqual([result]);
});
