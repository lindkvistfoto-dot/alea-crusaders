(() => {
'use strict';
const assetRoot='https://wkiuyklzzroavclnsxna.supabase.co/storage/v1/object/public/alea-hermes-public/';
const basePath='hermes/system-asset/arcane-bronze-ivory-pointed-hex-high-angle/59d0c314e733bdd933053685f55dd6daec65bf60bd38d805286317cd2f4e0603.webp';
const referenceAssets=Object.freeze({
 hero:{type:'character-npc',key:'enhandssvard_shield',path:'hermes/battle-pose-cutout/d0307875-5488-48c6-91f6-7608c19de768/0523350e0a8e68a7a13f63a19e3ffe4f768fcb01ff7c6d04ff4b5f310aa46a56.webp',shield:true},
 foe:{type:'enemy',key:'enhandssvard',path:'hermes/battle-pose-cutout/b95926e1-a4a8-4fe5-96b4-55fecc5be911/edcf81ec97b5921eaeed05b5501ef46697f3e210a85aa229ba95f28c63262f0d.webp',shield:false}
});
const labels={
 ready:['Beredd','Båda figurerna står stadigt i sin hex. Inget rör sig i vänteläget.'],
 selected:['På tur','En kort sättning i kroppen och en varm ring visar vem som agerar.'],
 attack:['Attack','En liten tyngdöverföring framåt, följd av en kort reaktion från målet. Samma start- och slutposition.'],
 parry:['Parad','Befintlig svärd- och sköldbild: en kort sammandragning och sval sköldsignal, inte en ny parerande pose.'],
 spell:['Förbered magi','Stand-in: kroppen ligger stilla medan ett lila ljus visar att magi förbereds. Inget kast animeras.']
};
const boards=Array.from(document.querySelectorAll('[data-board]'));
const active=boards.find(e=>e.dataset.board==='motion');
const controls=Array.from(document.querySelectorAll('button[data-action]'));
const motion=document.querySelector('#motion'),play=document.querySelector('#play');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let current='ready',run=null;
function svg(name,attrs){
 const e=document.createElementNS('http://www.w3.org/2000/svg',name);
 for(const [key,value] of Object.entries(attrs))e.setAttribute(key,value);
 return e;
}
function polygon(cx,cy){
 return Array.from({length:6},(_,i)=>{
 const a=(i*60-90)*Math.PI/180;
 return [cx+29*Math.cos(a),cy+29*Math.sin(a)].map(x=>x.toFixed(2)).join(',');
 }).join(' ');
}
const heroPos=[173,181],foePos=[254,135];
const same=(point,x,y)=>point[0]===x&&point[1]===y;
function field(){
 const e=svg('svg',{class:'field',viewBox:'0 0 400 260',preserveAspectRatio:'none','aria-hidden':'true'});
 for(let row=0;row<8;row++){
  const y=43+46*(row-1);
  for(let col=0;col<10;col++){
   const x=38+54*(col-1)+(row%2?0:27);
   e.append(svg('polygon',{points:polygon(x,y),class:same(heroPos,x,y)||same(foePos,x,y)?'hex footprint':'hex'}));
  }
 }
 return e;
}
function slot(role,position){
 const sample=referenceAssets[role], holder=document.createElement('span');
 holder.className='slot '+role; holder.style.left=position[0]/4+'%'; holder.setAttribute('aria-hidden','true');
 const signal=document.createElement('span');signal.className='signal';
 const spark=document.createElement('span');spark.className='spark';
 const base=new Image();base.className='base';base.alt='';base.src=assetRoot+basePath;
 base.addEventListener('error',()=>{base.hidden=true;base.style.display='none';holder.dataset.baseFailed='true';updateAssets()});
 const shape=svg('svg',{class:'silhouette',viewBox:'0 0 90 145'});
 shape.append(svg('path',{d:'M23 140 30 88 17 89 21 55 38 43 49 43 67 56 74 87 61 88 69 140 53 140 43 96 39 140Z M31 33a13 17 0 1 1 26 0a13 17 0 1 1-26 0',fill:'#a38f70'}));
 holder.append(signal,base,shape,spark);
 const catalog=globalThis.aleaBattlePoseCatalog;
 const requested={weaponClass:'enhandssvard',grip:'1H',hasShield:sample.shield};
 const choice=catalog?.resolveHierarchy({actorType:sample.type,equipment:requested,ownPoses:[{pose_key:sample.key,image_path:sample.path,is_active:true,publication_status:'published'}]});
 const resolver=globalThis.aleaCombatPaperDollResolver;
 const art=choice?.pose?.image_path;
 const baseUrl=assetRoot+basePath;
 const visual=resolver?.resolve({source_type:sample.type},{footprint:'single',assets:{[resolver.BASE]:{src:baseUrl}},battlePoseUrl:art?assetRoot+art:''});
 if(visual?.mode==='battle-pose'){
  const img=new Image();img.className='sprite';img.alt='';
  img.addEventListener('load',()=>{holder.classList.add('has-sprite');updateAssets()});
  img.addEventListener('error',()=>{holder.dataset.assetFailed='true';img.remove();updateAssets()});
  img.src=visual.poseUrl;
  holder.append(img);
 } else holder.dataset.assetFailed='true';
 return holder;
}
function updateAssets(){
 const slots=[...document.querySelectorAll('.slot')];
 const ready=slots.filter(s=>s.classList.contains('has-sprite')).length;
 const fallback=slots.filter(s=>s.dataset.assetFailed==='true'||s.dataset.baseFailed==='true').length;
 document.querySelector('#assetStatus').textContent=fallback?'Minst en DEV-bild saknas. Provet använder siluett eller basmarkering i reserv.':
 ready===slots.length&&ready?'Befintliga DEV-figurer laddade.':'Läser figurer…';
}
for(const board of boards){board.setAttribute('role','img');board.setAttribute('aria-label',board===active?'Stridsfält, rörelseprov':'Stridsfält, stilla jämförelse');board.append(field(),slot('hero',heroPos),slot('foe',foePos));}
function allowMotion(){return motion.checked&&!reduced.matches&&!document.hidden}
function display(key){
 current=key;
 for(const button of controls)button.setAttribute('aria-pressed',String(button.dataset.action===key));
 active.classList.remove('animate');
 active.dataset.state=key;
 active.setAttribute('aria-label','Stridsfält, '+labels[key][0]+'; två figurer på oförändrade hexar');
 document.querySelector('#state').textContent=labels[key][0];
 document.querySelector('#readout').textContent=labels[key][1];
 if(allowMotion()&&key!=='ready'){void active.offsetWidth;active.classList.add('animate');}
}
function stop(){if(run!==null)clearTimeout(run);run=null;play.textContent='Spela sekvens';}
for(const button of controls)button.addEventListener('click',()=>{stop();display(button.dataset.action)});
motion.addEventListener('change',()=>{stop();display(current)});
reduced.addEventListener('change',()=>{stop();display(current)});
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();active.classList.remove('animate')}});
document.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.repeat||e.target.matches('input,textarea,select,[contenteditable=true]'))return;
 const control=controls[Number(e.key)-1];
 if(control&&/^[1-5]$/.test(e.key)){e.preventDefault();control.click();}
});
play.addEventListener('click',()=>{
 if(run!==null){stop();return;}
 if(reduced.matches||!motion.checked){display('selected');return;}
 const sequence=['ready','selected','attack','parry','spell','ready'];
 let i=0;
 function step(){
  display(sequence[i++]);
  if(i>=sequence.length){stop();return;}
  run=setTimeout(step,1050);
 }
 play.textContent='Pausa sekvens';step();
});
display('ready');updateAssets();
})();