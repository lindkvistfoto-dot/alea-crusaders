import {probes178} from './evalin178.js';

export const variants178={
  shadow:{hero:'evalin',title:'Evalin · skuggor'},
  hair:{hero:'lyra',title:'Lyra · hår'},
  fabric:{hero:'lyra',title:'Lyra · kläder'},
  armor:{hero:'astrid',title:'Astrid · rustning'},
  shared:{hero:'evalin',title:'Evalin · gemensam pose'}
};
export const final178=t=>t.key==='endurance'||t.key==='target';
export function plan178({short=false}={}){
  const tests=[];
  function add(part,key,title,options={}){
    const {seconds=40,opening=20,pictures=true,prepare=true,batch=key,...rest}=options;
    tests.push({id:tests.length,study:'hero178',part,key,title,dual:true,queue:'independent',
      prewarm:true,expanded:true,pixels177:pictures,prepare,firstSeconds:short?0:opening,
      batch:short?'smoke':batch,rasters:{map:[1014,1014],lens:[883,660]},
      config:{profile:'real3d',lens:'max3d',size:'1014',seconds:short?1:seconds,dual:true},...rest});
  }
  const portrait={seconds:6,opening:0,pictures:false,batch:'portrait',prewarm:false,expanded:false,focus:'evalin',diagnosis:true};
  add('A','control','Evalins MAX-modell · före',portrait);
  for(const p of probes178)add('B',p.key,p.title,portrait);
  add('B','control','Evalins MAX-modell · efter',portrait);
  function experiment(part,key,batch){
    add(part,key,variants178[key].title,{batch});
  }
  add('C','reference','Realism + MAX · referens',{batch:'evalin'});
  experiment('C','shadow','evalin');
  add('C','postShadow','Kontroll efter skuggprov',{batch:'evalin'});
  experiment('D','hair','lyra');
  experiment('E','fabric','lyra');
  add('E','postLyra','Kontroll efter Lyra',{batch:'lyra'});
  experiment('F','armor','armor');
  add('F','postArmor','Kontroll efter Astrid',{batch:'armor'});
  // Pure diagnostics. Hidden triangles can affect a shadow even when
  // the camera cannot see them directly. Never select a G experiment.
  const audit={diagnosis:true,opening:0,seconds:20,batch:'coverage'};
  add('G','lyraTorso','Lyra · bål under kläder',audit);
  add('G','astridTorso','Astrid · bål under rustning',audit);
  experiment('H','shared','pose');
  add('H','postPose','Kontroll efter delad pose',{batch:'pose'});
  // No extra proof poses before the hitch experiment. Each long-form
  // case starts on its own device, including the two 177 F replays.
  const cut={seconds:20,pictures:false,prepare:false};
  add('I','stock','177 utan F',cut);
  add('I','cold','177 F · tidigare förberedelse',cut);
  add('I','hot','177 F · förbered bakgrundsbytet',{...cut,prepare:true});
  add('J','before','MAX · före långprov',{seconds:60});
  add('J','endurance','Valda ändringar · långprov',{seconds:180});
  add('J','target','Valda ändringar · upprepning',{seconds:60});
  add('J','after','MAX · efter slutprov',{seconds:60});
  return tests;
}
