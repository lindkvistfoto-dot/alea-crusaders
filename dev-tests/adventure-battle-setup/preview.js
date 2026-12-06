import {createAdventureBattleSetup} from '../../features/map/adventure-battle-setup.js';
import demoImage from './bygata.svg?url';

const key='alea-dev-demo-battle-setup-v1';
const maps=[{id:'bystrid',name:'Bystrid (testkarta)',image_path:'demo',width:960,height:700,pixels_per_meter:39}];
const people=[{kind:'character',source_id:'astrid',name:'Astrid Eldhjärta'},{kind:'character',source_id:'lyra',name:'Lyra Gråväv'},
  {kind:'npc',source_id:'berta',name:'Bybo'},{kind:'monster',source_id:'skelett',name:'Skelettvakt'}];
let isGm=true;
function read(){return JSON.parse(localStorage.getItem(key)||'null');}
const setup=createAdventureBattleSetup({
  current:()=>isGm?'demo':null,readSession:async()=>({id:'demo-session',status:'active'}),
  loadMaps:async()=>maps,loadBoard:async()=>({url:demoImage}),
  loadScenes:async(_campaign,map)=>map==='bystrid'?[{id:'patrull',name:'Skelettpatrullen (testscen)'}]:[],
  loadScene:async()=>[{source_type:'character',source_id:'astrid',start_q:3,start_r:4,visible_to_players:true},
    {source_type:'monster',source_id:'skelett',start_q:5,start_r:6,visible_to_players:false}],
  sources:()=>people,
  readDraft:async()=>read(),
  saveDraft:async(_campaign,_session,map,rev,figures)=>{
    if(!isGm)throw Error('Endast SL får spara.');
    if(rev!==(read()?.revision||0))throw Error('Uppställningen har ändrats. Läs om innan du sparar.');
    const draft={map_id:map,revision:rev+1,figures};
    localStorage.setItem(key,JSON.stringify(draft));return draft;
  },
});
const byId=id=>document.getElementById(id);
byId('open').onclick=setup.open;
function role(gm){
  isGm=gm;
  setup.close();
  byId('gm').setAttribute('aria-pressed',String(gm));
  byId('player').setAttribute('aria-pressed',String(!gm));
  byId('sl').hidden=!gm;
  byId('player-note').hidden=gm;
}
byId('gm').onclick=()=>role(true);
byId('player').onclick=()=>role(false);
