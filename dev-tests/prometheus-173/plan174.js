// Every pass replays all of stage I of REBIRTH 173. The experiment letter
// must never select a smaller cast, a different clock or a different room.
export const stages174={
  A:'Referensstrid', B:'Kartans upplösning', C:'GAIA 144', D:'Figurer och material',
  E:'Sol och eld', F:'Förberäknad skugga', G:'Delat fotfäste', H:'Köer och schemaläggning',
  I:'Uthållighet', J:'Bildkvalitet och bildflyt'
};
export const labels174={
  reference:'Referens',solo:'Endast kartan',
  groundOff:'Utan mark',plantsOff:'Utan växter',objectsOff:'Utan ruiner och objekt',gaiaOff:'Utan GAIA',
  actorsOff:'Utan figurgeometri',plainMaterials:'Enkla figurmaterial',lyraOff:'Utan Lyra',
  astridOff:'Utan Astrid',evalinOff:'Utan Evalin',guardOff:'Utan vakter',fireOff:'Utan eldsalamander',
  noSun:'Utan solskugga',noFire:'Utan eldskugga',noShadows:'Utan båda skuggorna',
  bakedSun:'Bakad solskugga',sharedGround:'Delad markkontakt',serial:'Invänta närbild',
  independent:'Separata kögränser',split:'Två WebGPU-enheter',candidate:'Delad markkontakt och separata kögränser'
};
const variants={
  A:[['solo']],
  B:[['512','692','800'],['900','1888']],
  C:[['groundOff','plantsOff'],['objectsOff','gaiaOff']],
  D:[['actorsOff','plainMaterials'],['lyraOff','evalinOff','astridOff'],['guardOff','fireOff']],
  E:[['noSun','noFire'],['noShadows']],
  F:[['bakedSun']],G:[['sharedGround']],H:[['serial','independent'],['split']],
  I:[],J:[['candidate']]
};
export function plan174({profile='real3d',short=false}={}){
  if(!['real3d','film3d','max3d'].includes(profile))throw Error('Okänd profil');
  const list=[];
  for(const [part,groups] of Object.entries(variants)){
    const map=part==='E'?'film3d':part==='F'?'real3d':profile;
    const seconds=short?2:'AIJ'.includes(part)?60:20;
    function add(key,window){
      const dual=key!=='solo'&&'AGHIJ'.includes(part);
      const rasterEdge=part==='B'?key==='reference'?1014:Number(key):undefined;
      const title=window?(short?'Fönster ':'Minut ')+window:part==='B'?rasterEdge+' px'+(key==='reference'?' · referens':''):labels174[key];
      const queue=part==='H'&&key!=='reference'?key:key==='candidate'?'independent':'overlap';
      const diagnostic=part==='E'&&key!=='reference'?key:undefined;
      const variant=key==='candidate'?'sharedGround':key;
      list.push({id:list.length,part,key,title,window,dual,queue,rasterEdge,diagnostic,variant,
        config:{profile:map,lens:'real3d',size:'1014',seconds,dual}});
    }
    if(part==='I'){
      for(let i=1;i<=3;i++)add('reference',i);
    }else{
      add('reference');
      for(const group of groups){
        for(const key of group)add(key);
        add('reference');
      }
    }
  }
  return list;
}

// Keep H's split queue policy throughout. Change only the vegetation,
// never the detail settings, camera cuts, map size or animation clock.
export function splitPlantsPlan(){
  return ['reference','plantsOff','reference'].map((key,id)=>({
    id,study:'splitPlants',part:'H',key,variant:key,dual:true,queue:'split',
    title:['Med växtlighet','Utan växtlighet','Med växtlighet igen'][id],
    config:{profile:'real3d',lens:'real3d',size:'1014',seconds:60,dual:true}
  }));
}
