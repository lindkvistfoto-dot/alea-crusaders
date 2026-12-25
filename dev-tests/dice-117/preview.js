import {makePixiDice} from '../../src/features/dice/initiative/pixi-dice.js';
import {createScene,prepareArt} from '../../src/features/dice/initiative/scene.js';
import {arrangeInitiative} from '../../features/map/arcane-initiative.js';

const by=id=>document.getElementById(id);
const surface=by('surface'),tiles=by('tiles'),opening=by('opening'),shapes=by('shapes');
const palettes=by('palettes'),face=by('face'),result=by('result');
const still=matchMedia('(prefers-reduced-motion: reduce)');
const colors={emerald:'#0b3522',ruby:'#641b1d',sapphire:'#102e52',ivory:'#d8bd82'};
const set=[
  [3,3,'emerald'],[4,4,'ivory'],[6,6,'ruby'],[8,8,'sapphire'],
  [10,7,'ruby'],[12,12,'sapphire'],[20,20,'emerald'],[100,73,'ivory']
].map(([sides,value,color])=>({sides,value,color}));
let dice,selected,frame,openingRound=false,palette='mix';

function fail(error){
  console.error("Tärningsbordet",error);
  cancelAnimationFrame(frame);
  surface.style.visibility='hidden';
  for(const button of document.querySelectorAll('button,select'))button.disabled=true;
  by('message').hidden=false;
  by('message').textContent='3D-visningen är inte tillgänglig. Öppna sidan i en webbläsare med WebGL 2 och ladda om.';
  observer.disconnect();
  dispose();
}
function dispose(){
  cancelAnimationFrame(frame);
  dice?.dispose();
  dice=null;
}
function play(duration,draw,done){
  cancelAnimationFrame(frame);
  const start=performance.now();
  function paint(now){
    try{
      if(dice.lost())return fail();
      const elapsed=still.matches||document.hidden?duration:Math.min(duration,Math.max(0,now-start)/1000);
      draw(elapsed);
      if(elapsed<duration)frame=requestAnimationFrame(paint);
      else done();
    }catch(error){fail(error)}
  }
  paint(start);
}
function controls(){
  by('back').hidden=!selected&&!openingRound;
  by('roll').hidden=openingRound;
  by('initiative').hidden=!!selected;
  by('initiative').textContent=openingRound?'Spela igen':'Prova initiativ';
  by('hint').hidden=!!selected;
  by('hint').textContent=openingRound?'Provslag i Skelettbyn med sju kombattanter.':'Välj en tärning för att se den i närbild.';
  by('choice').hidden=!selected;
  palettes.hidden=openingRound;
  tiles.hidden=shapes.hidden=openingRound;
  opening.hidden=!openingRound;
  result.textContent='';
}
function values(die){
  const options=[];
  for(let n=1;n<=die.sides;n++){
    const tens=String(Math.floor(n%100/10)*10).padStart(2,'0');
    options.push(new Option(die.sides===100?n+'  ·  '+tens+' + '+n%10:String(n),String(n)));
  }
  face.replaceChildren(...options);
  face.value=String(die.value);
}
function inspect(die){
  openingRound=false;
  selected=die;
  if(die)values(die);
  controls();
  tiles.classList.toggle('close-up',!!die);
  tiles.replaceChildren();
  opening.replaceChildren();
  const shown=die?[die]:set;
  for(const item of shown){
    const button=document.createElement('button');
    const spot=document.createElement('span'),label=document.createElement('span');
    spot.className='spot';
    label.className='caption';
    label.textContent='T'+item.sides;
    button.append(spot,label);
    button.title=die?'Alla tärningar':'Visa T'+item.sides+' i närbild';
    button.setAttribute('aria-label',button.title);
    button.onclick=()=>{
      inspect(die?null:item);
      tiles.children[die?set.indexOf(item):0].focus({preventScroll:true});
    };
    tiles.append(button);
  }
  display();
}
function display(animate=false){
  if(!dice||openingRound)return;
  const shown=selected?[selected]:set;
  const rect=surface.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const ratio=Math.min(2,Math.max(1.5,devicePixelRatio),2048/Math.max(rect.width,rect.height));
  const width=Math.round(rect.width*ratio),height=Math.round(rect.height*ratio);
  // Let the same CSS grid place the hit targets, captions and projected centres.
  const entries=shown.map(({sides,value,color},i)=>{
    const spot=tiles.children[i].firstElementChild.getBoundingClientRect();
    const x=(spot.left-rect.left+spot.width/2)*ratio;
    const y=(spot.top-rect.top+spot.height/2)*ratio;
    const size=.46*ratio*Math.min(spot.height,spot.width/(sides===100?2.08:1));
    return {type:'d'+sides,value,x,y,size,base:colors[palette==='mix'?color:palette]};
  });
  const describe=()=>{result.textContent=shown.map(item=>'T'+item.sides+' visar '+item.value).join('. ')};
  try{
    dice.attach(shapes,entries,width,height);
    play(animate ? .78 : 0,t=>dice.preview(animate?t:.78),describe);
  }catch(error){fail(error)}
}

// Local display fixtures only. Use the same assignment of colours and ranks as the board.
function sampleRound(){
  const actors=[],rows=[];
  for(const [name,smi,die,role] of [
    ['Evalin',18,8,'hero'],['Astrid',14,10,'hero'],['Lyra',11,5,'hero'],
    ['Eldande',10,3,'npc'],['Vakt I',8,9,'foe'],['Vakt II',8,4,'foe'],['Vakt III',8,2,'foe']
  ]){
    const id=String(rows.length);
    actors.push({id,side:role==='foe'?'enemies':'heroes',source_type:role==='hero'?'character':'npc'});
    rows.push({combatant_id:id,name,smi,die,total:smi+die});
  }
  rows.sort((a,b)=>b.total-a.total);
  return arrangeInitiative(rows,actors);
}
function initiative(){
  if(!dice)return;
  openingRound=true;
  controls();
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1080;
  opening.replaceChildren(canvas);
  const entries=sampleRound();
  try{
    const paint=createScene(canvas,1,entries,false,dice);
    // Warm the dice layer even when reduced motion skips straight to the final order.
    paint(.15);
    play(3.75,t=>paint(t),()=>{
      result.textContent='Turordning. '+entries.sort((a,b)=>a.rank-b.rank).map(a=>a.name+' '+a.total).join(', ');
    });
  }catch(error){fail(error)}
}
const observer=new ResizeObserver(()=>display());
function start(renderer){
  dice=renderer;
  by('message').hidden=true;
  by('initiative').disabled=by('roll').disabled=false;
  inspect(null);
  if(dice)observer.observe(surface);
}

by('roll').onclick=()=>{
  for(const item of selected?[selected]:set)item.value=1+Math.floor(Math.random()*item.sides);
  if(selected)face.value=String(selected.value);
  display(true);
};
face.onchange=()=>{selected.value=Number(face.value);display()};
by('back').onclick=()=>inspect(null);
by('initiative').onclick=initiative;
for(const button of palettes.querySelectorAll('button')){
  button.disabled=true;
  button.onclick=()=>{
    palette=button.dataset.color;
    for(const option of palettes.querySelectorAll('button'))option.setAttribute('aria-pressed',String(option===button));
    display();
  };
}
window.addEventListener('pagehide',event=>{
  if(!event.persisted){observer.disconnect();dispose()}
});
prepareArt();
makePixiDice().catch(async error=>{
  console.warn('PixiJS 3D kunde inte starta',error);
  const {referenceDice}=await import('./reference.js');
  const label=document.querySelector('.version');
  label.textContent='Reservvisning · CPU · DEV 117';
  label.title=String(error?.message||'WebGL 2 saknas');
  return referenceDice();
}).then(renderer=>{
  for(const button of palettes.querySelectorAll('button'))button.disabled=false;
  start(renderer);
}).catch(fail);
