// Fixed, local sample using the board's real renderer. No session or RPC.
import {arrangeInitiative} from '../../features/map/arcane-initiative.js';
import {prepare,createScene} from '../../src/features/dice/initiative/scene.js';
import './initiative.css';

const entries=arrangeInitiative([
  {combatant_id:'a',name:'Astrid',smi:14,die:10,total:24},
  {combatant_id:'b',name:'Skelettvakt',smi:10,die:9,total:19},
  {combatant_id:'c',name:'Väktare',smi:11,die:5,total:16}
],[
  {id:'a',side:'heroes',source_type:'character'},
  {id:'b',side:'enemies',source_type:'monster'},
  {id:'c',side:'heroes',source_type:'npc'}
]);

document.title='Initiativ · T10 MAX · ALEA Crusaders';
document.body.insertAdjacentHTML('afterbegin',`
  <main id="initiative">
    <header>
      <div class="brand"><p>Alea Crusaders</p><div class="title">
        <h1>Initiativ</h1><a href="./" aria-label="Visa T10 i närbild">T10</a>
      </div></div>
      <div class="mode" role="group" aria-label="Visning">
        <button disabled>Spela kastet</button><button disabled>Landning</button><button disabled>Turordning</button>
      </div>
    </header>
    <div id="stage"><canvas width="1080" height="1080" aria-label="Astrid slår 10, Skelettvakt 9 och Väktare 5"></canvas></div>
    <footer><p id="credit">T10 MAX · Spelprov</p><p id="status" role="status">Förbereder tärningar …</p></footer>
  </main>`);

const stage=document.getElementById('stage'),status=document.getElementById('status');
const buttons=[...document.querySelectorAll('#initiative button')];
let frame,paint;
prepare(false).then(()=>{
  const canvas=stage.querySelector('canvas');
  const select=mode=>buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)));
  function show(mode){
    cancelAnimationFrame(frame);
    select(mode);
    if(!paint||mode===0){
      paint?.dispose();
      paint=createScene(canvas,1,entries,false);
    }
    const start=performance.now();
    function draw(now){
      const t=mode===0?Math.min((now-start)/1000,3.8):mode===1?2.22:3.8;
      paint(t);
      const note=stage.dataset.renderer==='pixi3d'?'PixiJS 3D · WebGL 2':'Reservvisning';
      if(t>=.2&&status.textContent!==note)status.textContent=note;
      if(mode===0&&t<3.8)frame=requestAnimationFrame(draw);
      else if(mode===0)select(2);
    }
    frame=requestAnimationFrame(draw);
  }
  buttons.forEach((button,i)=>{button.disabled=false;button.onclick=()=>show(i)});
  show(1);
  window.addEventListener('pagehide',()=>{cancelAnimationFrame(frame);paint.dispose();paint=null});
  window.addEventListener('pageshow',e=>{if(e.persisted)prepare(false).then(()=>show(1))});
});
