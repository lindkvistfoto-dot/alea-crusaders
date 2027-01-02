// Fixed 1014 framing and a single WebGPU device. The hybrid view uses
// the normal MAX close-up. Only G holds the smaller raster across profiles.
const real='real3d',max='max3d';
export function plan176({short=false}={}){
  const tests=[];
  function add(part,key,title,options={}){
    const {profile=real,lens=max,prewarm=true,queue='independent',variant,lensShadow}=options;
    const matrix=part==='G';
    tests.push({id:tests.length,study:'hybrid176',part,key,title,variant,lensShadow,prewarm,
      proofGroup:matrix?null:'main',dual:true,queue,firstSeconds:short?0:20,
      rasters:{map:[1014,1014],lens:matrix?[706,528]:[883,660]},
      config:{profile,lens,size:'1014',seconds:short?2:60,dual:true}});
  }
  add('A','reference','Separata kögränser',{prewarm:false});
  add('B','overlap','Gemensam kögräns',{prewarm:false,queue:'overlap'});
  add('C','repeat','Separata kögränser igen',{prewarm:false});
  add('D','warm','Förbered Lyras entré');
  add('E','ground','Dela markkontakt',{variant:'sharedGround'});
  add('F','warmRepeat','Separat markkontakt igen');
  for(const [profile,lens] of [[real,real],[max,real],[max,max],[real,max]])
    add('G',profile+'-'+lens,profileName(profile)+' + '+profileName(lens),{profile,lens});
  add('H','sun','MAX-skugga i närbild');
  add('I','halfSun','Skuggprov i närbild',{lensShadow:2048});
  add('J','target','Realism + MAX igen');
  return tests;
}
export const profileName=p=>p==='max3d'?'MAX':'Realism';
export const stepName=t=>t.part==='G'?'G'+(t.id-5):t.part;
export const expectedSun=t=>t.lensShadow??(t.config.lens==='max3d'?4096:2048);
