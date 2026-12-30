import {mountGallery} from '../../features/trophy-room/sal.js';

// Deliberately separate from the authenticated route. No user or game reads.
const characters=['Astrid Eldhjärta','Lyra Gråväv','Evalin Hugger från Caddo'].map((name,id)=>({id:'hero-'+id,name}));
const awards=['Första blodet','Sköldmuren','Bågmästare','Livräddaren','Den siste på benen','Finthugg','Riddarmod','Stålsvärdet','Obeveklig','Nattväktaren','Beskyddaren'];
const badges=['Skelettbane','Vidstige','Mitt i plymen','Elementärt Doctor Watson','Drakväktare','Alkemisten','Vargöga','Vägvisare','Skattletare','Stigfinnaren'];
const feats=[
  'För det första träffsäkra hugget i en strid.', 'För att ha hållit linjen när fienden bröt igenom.',
  'För ett välriktat skott på långt håll.', 'För att ha räddat en svårt sårad kamrat.',
  'För att ha stått kvar när alla andra föll.', 'För en fint som öppnade motståndarens gard.',
  'För mod inför en övermäktig fiende.', 'För skicklighet med klingan.', 'För att ha trotsat ett hopplöst underläge.',
  'För en lång natt på vakt.', 'För att ha skyddat en försvarslös vän.',
];
function sample(character){
  const n=characters.indexOf(character);
  const items=[{
    id:'byn',kind:'adventure',name:'Skelettbyns hemlighet',tier:'silver',stars:0,count:1,
    description:'En sprucken dödskalle i mörknat silver. I infattningen brinner ännu ett blått ljus från gravkapellet.',
    events:[{date:'2026-12-14',title:'Klockan under kapellet',description:'När den sista skelettvakten föll hördes ett klockslag under golvet. Lyra höjde ljuset. I dammet syntes tre färska fotspår som slutade vid en vägg utan dörr.',participants:characters.map(c=>c.name)}],
  }];
  for(const [kind,source] of [['award',awards],['badge',badges]]) {
    source.forEach((name,i)=>{
      if(n&&i>8-n*2)return;
      const level=(i+n)%3;
      const tier=['gold','silver','bronze'][level];
      const stars=kind==='badge'&&!level?3-i%4:0;
      const count=kind==='award'&&i<3?4-i:1;
      const events=Array.from({length:count},(_,j)=>({
        date:'2026-'+String(12-j).padStart(2,'0')+'-'+String(15-i).padStart(2,'0'),
        title:['Skelettbyns hemlighet','Över bron','Vid stadsporten','Den sista vakten'][j],
        description:kind==='award'?['Vid gravkapellet','På den smala bron','Utanför Kandra','På värdshuset'][j]+' förtjänade '+character.name.split(' ')[0]+' denna utmärkelse.':'',
        tier:['gold','silver','bronze'][Math.min(2,level+j)],stars,
      }));
      items.push({id:kind+i,name,kind,tier,count,stars,events,
        description:kind==='award'?feats[i]:'Ett tecken på erfarenhet som vuxit fram under färden genom Ereb Altor.',
        progress:name==='Vidstige'?{value:742,target:1000}:undefined});
    });
  }
  return {items,errors:[]};
}
mountGallery(document.getElementById('sal'),{characters,collection:sample,demo:true});
