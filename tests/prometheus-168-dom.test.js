import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';

const source=readFileSync('features/combat/runtime.js','utf8');
const gridCode=source.slice(source.indexOf('const combatHexLayers='),source.indexOf('function renderCombatMap()'));

function encounter(){
  const classes=new Set(['adventure-encounter-document']);
  const group={childElementCount:1200};
  const body={gaia:{width:800,height:650},querySelector:()=>group,
    ownerDocument:{documentElement:{classList:{contains:name=>classes.has(name)}}}};
  const env={aleaPrometheus:{},ALEA_SUPABASE_CONFIG:{name:'development'},
    activeCombat:{id:'fight',campaign_id:'campaign',map_id:'village',status:'active',settings:{position_scope:'battle'}},
    centralCampaignId:'campaign',combatBoardViewer:()=>'viewer',matchMedia:()=>({matches:true}),
    combatMovementDrag:null,combatMapPointers:new Map(),
    MutationObserver:class{observe(){} disconnect(){} takeRecords(){return []}}};
  const api=runInNewContext(gridCode+';({combatHexLayer,combatHexMarkup,combatReplaceShell})',env);
  const layer=(gm=true)=>api.combatHexLayer(body,gm);
  const rows=Array.from({length:1200},(_,i)=>'<polygon data-q="'+i+'"><title>'+i+'</title></polygon>');
  const first=layer();
  api.combatReplaceShell(body,api.combatHexMarkup(first,rows),first);
  return {body,classes,env,layer,rows,markup:api.combatHexMarkup};
}

it('keeps the separate GAIA grid and sends only the changed, newly authorised cell to the DOM',()=>{
  const {layer,rows,markup}=encounter();
  const stable=layer();
  expect(markup(stable,rows.slice())).toBe('<g data-combat-grid></g>');
  expect(stable.patches).toEqual([]);
  const next=layer(),changed=rows.slice();
  changed[930]='<polygon data-q="930" onclick="combatChooseAreaCenter(event,930,0)"><title>Area</title></polygon>';
  expect(markup(next,changed)).toBe('<g data-combat-grid>'+changed[930]+'</g>');
  expect(next.patches).toEqual([930]);
});

it('does not keep separate grids across map, foundation, battle, viewer or overlay changes',()=>{
  const {env,body,classes,layer}=encounter();
  for(const [object,key,value] of [[env.activeCombat,'id','other'],[env.activeCombat,'map_id','other'],
    [env,'combatBoardViewer',()=>'another viewer'],[body,'gaia',{...body.gaia}]]){
    const saved=object[key];
    object[key]=value;
    expect(layer().previous).toBeNull();
    object[key]=saved;
  }
  classes.add('adventure-tactical-overlay');
  delete body.gaia;
  expect(layer().previous).toBeNull();
});

it('uses the ordinary renderer outside an active, unmasked desktop DEV GM encounter',()=>{
  const {env,body,classes,layer}=encounter();
  expect(layer(false)).toBeUndefined();
  for(const [object,key,value] of [[body,'gaia',null],[body,'prometheusMask',()=>{}],
    [env.activeCombat.settings,'position_scope','room'],[env.activeCombat,'status','paused'],
    [env,'centralCampaignId','other'],[env,'combatBoardViewer',()=>undefined],
    [env.ALEA_SUPABASE_CONFIG,'name','production'],[env,'matchMedia',()=>({matches:false})],
    [env,'aleaPrometheus',null],[env,'MutationObserver',undefined],
    [env,'combatMovementDrag',{}],[env,'combatMapPointers',new Map([[1,{}]])]]){
    const saved=object[key];
    object[key]=value;
    expect(layer(),key).toBeUndefined();
    object[key]=saved;
  }
  classes.clear();
  expect(layer()).toBeUndefined();
});
