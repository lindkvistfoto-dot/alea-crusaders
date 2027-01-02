import {probes177} from './actors177.js';

export const actorNames={lyra:'Lyra',astrid:'Astrid',evalin:'Evalin',fire:'Eldsalamandern',
  a:'Skelettvakt 1',b:'Skelettvakt 2',c:'Skelettvakt 3',d:'Skelettvakt 4'};
export function plan177({short=false}={}){
  const tests=[];
  function add(part,key,title,seconds,extra={}){
    tests.push({id:tests.length,study:'lens177',part,key,title,dual:true,queue:'independent',
      prewarm:true,expanded:true,pixels177:true,batch:key,firstSeconds:0,...extra,
      rasters:{map:[1014,1014],lens:[883,660]},
      config:{profile:'real3d',lens:'max3d',size:'1014',seconds:short?1:seconds,dual:true}});
  }
  // Focus the lens on every individual, including the guard who only
  // appears as an extra in the normal battle. Bracket every diagnostic
  // group with the same unmodified shot. D uses the regular camera cuts.
  function isolate(part,focus,keys){
    const group=part+'-'+(focus||'cast');
    const label=actorNames[focus]||'Strid';
    function sample(key,title){
      add(part,key,title,focus?6:20,{batch:'actors',group,focus,prewarm:!focus,
        expanded:!focus,pixels177:false,diagnosis:true});
    }
    sample('control',label+' · före');
    for(const p of keys)sample(p.key,p.title);
    sample('control',label+' · efter');
  }
  for(const p of probes177.filter(p=>p.part==='A'))if(!short||p.key==='lyra')isolate('A',p.key,[p]);
  for(const [part,focus] of [['B','lyra'],['C','astrid'],['D',undefined]]){
    const keys=probes177.filter(p=>p.part===part);
    isolate(part,focus,short?keys.slice(0,1):keys);
  }
  add('E','reference','MAX · bildreferens',40,{batch:'terrain'});
  add('E','shadow','Skuggor som inte kan nå bilden',40,{batch:'terrain'});
  add('F','reuse','Återanvänd ledtransformer',40);
  // No expanded proof poses before G1. That would preheat its control.
  const opening=short?0:20;
  add('G','old','Övergångar som i 176',20,{firstSeconds:opening,expanded:false,pixels177:false});
  add('G','warm','Förbered även Evalin och Lyras eld',20,{firstSeconds:opening,pixels177:false});
  add('H','frustum','Geometri utanför bild',40,{batch:'frustum'});
  add('H','check','MAX · kontroll efter H',40,{batch:'frustum'});
  add('I','endurance','Långprov · nio varv',180,{firstSeconds:opening});
  add('J','before','MAX · före slutprov',60);
  add('J','target','Realism + MAX · slutprov',60);
  add('J','after','MAX · efter slutprov',60);
  // A fresh device may still discover a rig between the fixed warmup
  // poses. Record that first loop separately even for the controls.
  if(short)for(const test of tests)test.batch='smoke';
  else for(const test of tests)if(!test.diagnosis||test.part==='D')test.firstSeconds=20;
  return tests;
}
