import {sizes,faceValues} from './catalog.js';

const shapes={3:'Tre utfall',4:'Tetraeder',6:'Kub',8:'Oktaeder',10:'Tio drakformade sidor',12:'Dodekaeder',20:'Ikosaeder',100:'Tiotal och ental'};
const pictures=import.meta.glob('../../../../dev-tests/dice-max-122/stills/t*-*.webp',{query:'?url',import:'default',eager:true});

// The play surface only presents values committed by the game. A trial has a
// separate die and finish, and cannot change the active roll or the character.
function install(page){
  const $=id=>document.getElementById(id);
  const host=$('dice3dHost'),fallback=$('diceStage'),input=$('maxValue');
  const label=(id,value)=>$(id).textContent=value;
  const press=(button,active)=>button.setAttribute('aria-pressed',String(active));
  const visible=()=>!page.classList.contains('hidden');
  let context=null,counts={},items=[],landed=false,stone='emerald';
  let inspecting=false,gem=stone,trial={sides:20,value:20},drag;
  let busy=false,active=false,offline=false,revision=0,scene,loader,lift;

  function controls(){
    const locked=busy||context?.skillPhase==='confirm';
    const color=inspecting?gem:stone;
    page.dataset.stone=color;
    page.classList.toggle('max-vault',inspecting);
    page.classList.toggle('max-context',!!context&&!inspecting);
    page.classList.toggle('max-rolling',busy);
    press($('maxPlay'),!inspecting);press($('maxVault'),inspecting);
    $('maxVault').disabled=locked;
    label('maxTitle',inspecting?'Tärningsvalvet':'Tärningslådan');
    label('maxHeading',inspecting?'T'+trial.sides:context?'Resultat':'Fritt slag');
    label('maxShape',inspecting?shapes[trial.sides]:'');
    page.querySelector('.dice-subject').hidden=!context||inspecting;
    $('maxClear').hidden=!!context||inspecting;
    $('maxClear').disabled=busy||(!items.length&&!landed);
    $('maxCollect').hidden=inspecting;
    $('maxStudy').hidden=!inspecting;
    $('maxPicker').hidden=!!context&&!inspecting;
    $('maxInspect').hidden=inspecting||!items.length||locked;
    $('diceSelectionSummary').hidden=!!context;
    if(!context)$('rollDiceBtn').disabled=busy||!Object.values(counts).some(Boolean);
    const quick=landed&&!context&&items.length===1&&
      (counts[items[0].sides]!==1||Object.values(counts).filter(Boolean).length!==1);
    $('rollDiceBtn').querySelector('span').textContent=busy?'Rullar …':quick?'Slå valda':landed?'Slå igen':'Slå';
    if(quick&&!inspecting)label('maxHeading','Snabbslag');
    label('maxHint',inspecting?'Välj en tärning för närbild':'Tryck för att lägga till eller dra till skålen för snabbslag');
    for(const b of $('maxGems').children){
      press(b,b.dataset.gem===color);
      b.disabled=locked;
    }
    for(const button of $('diceTypes').querySelectorAll('[data-die]')){
      const n=Number(button.dataset.die),count=counts[n]||0;
      const tile=button.parentElement;
      tile.classList.toggle('active',inspecting?trial.sides===n:count>0);
      button.setAttribute('aria-label',inspecting?'Visa T'+n:'Lägg till T'+n+' ('+count+' valda)');
      button.disabled=locked||(!inspecting&&count>=20);
      tile.querySelector('.die-count').hidden=inspecting;
      const [minus,plus]=tile.querySelectorAll('.die-count button');
      minus.disabled=locked||!count;
      plus.disabled=locked||count>=20;
    }
    input.max=trial.sides;input.value=trial.value;
    const [tens,ones]=faceValues(trial.sides,trial.value);
    label('maxPair',trial.sides===100?String(tens).padStart(2,'0')+' + '+ones:'');
    for(const b of [input,$('maxPrev'),$('maxNext'),$('maxAdd'),$('maxTry')])b.disabled=busy;
    const full=counts[trial.sides]>=20;
    label('maxAdd',context?'Tillbaka till slaget':full?'20 valda':'Lägg till i slaget');
    $('maxAdd').disabled=busy||(!context&&full);
    host.tabIndex=inspecting&&!offline?0:-1;
    host.hidden=offline;
    fallback.hidden=!offline;
    host.setAttribute('aria-label',busy?'Tärningarna rullar':(inspecting?[trial]:items)
      .map(d=>'T'+d.sides+(inspecting||landed?' visar '+d.value:'')).join(', ')||'Tom skål');
    const tip=inspecting?(offline?'Bildläge · 3D saknas':(trial.sides===4?'Läs vid spetsen · ':'')+'Dra för att vrida'):
      offline?'Bildläge · 3D saknas':busy?'Tärningarna rullar …':!items.length?'Välj tärningar nedan':'';
    label('dice3dStatus',tip);
  }

  function showFallback(){
    fallback.replaceChildren();
    if(inspecting&&trial.value===trial.sides){
      const img=new Image();
      img.src=pictures['../../../../dev-tests/dice-max-122/stills/t'+trial.sides+'-'+gem+'.webp'];
      img.alt='T'+trial.sides+' i bildläge';
      fallback.append(img);
    }else{
      for(const d of inspecting?[trial]:items){
        const tag=document.createElement('span');
        tag.textContent='T'+d.sides+(landed||inspecting?' · '+d.value:'');
        fallback.append(tag);
      }
    }
  }

  function release(){
    loader=null;
    scene?.dispose();
    scene=null;
    lift?.cancel();
    drag=null;
  }
  function failed(error){
    console.warn('Tärningslådan MAX byter till bildläge.',error);
    offline=true;
    release();
    showFallback();
    controls();
  }
  function load(){
    if(!loader){
      const task=import('./scene.js').then(async({makeScene})=>{
        if(task!==loader)return;
        const next=await makeScene(host,error=>{if(task===loader)failed(error)});
        if(task!==loader){next.dispose();return}
        scene=next;
        return next;
      });
      loader=task;
    }
    return loader;
  }

  // Move the chosen model from its actual position in the tray to the
  // inspection camera. Percentile dice travel together as one selection.
  function bounds(index){
    const center=scene?.bounds(index);
    if(!center)return;
    const rect=host.getBoundingClientRect();
    return {x:rect.left+center.x*rect.width,y:rect.top+center.y*rect.height,r:center.r*rect.width};
  }
  function raise(from){
    const to=bounds(0);
    if(!to?.r||!from.r||!host.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const x=from.x-to.x,y=from.y-to.y;
    lift=host.animate([
      {transform:'translate('+x+'px,'+y+'px) scale('+from.r/to.r+')'},
      {transform:'translate(0,-2%) scale(1.025)',offset:.75},
      {transform:'none'}
    ],{duration:480,easing:'cubic-bezier(.22,.65,.3,1)'});
  }
  async function paint({roll=false,from}={}){
    const stamp=++revision;
    lift?.cancel();
    drag=null;
    busy=roll;
    controls();
    let timeout;
    try{
      if(!visible())return;
      if(offline){showFallback();return}
      if(!scene&&!items.length&&!inspecting)return;
      const draw=async()=>{
        const view=scene||await load();
        if(!view||stamp!==revision)return;
        const shown=await view.show(inspecting?[trial]:items,inspecting?gem:stone,{roll,inspect:inspecting});
        if(shown&&stamp===revision&&from)raise(from);
      };
      // A stalled graphics request cannot keep the game waiting indefinitely.
      await Promise.race([draw(),new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(Error('3D-svaret dröjde för länge')),roll?3200:12000);
      })]);
    }catch(error){
      if(stamp===revision&&!offline)failed(error);
    }finally{
      clearTimeout(timeout);
      if(stamp===revision&&busy){busy=false;controls()}
    }
  }
  function inspect(index=0){
    if(inspecting||busy||context?.skillPhase==='confirm')return;
    const from=bounds(index);
    if(items[index])trial={...items[index]};
    inspecting=true;
    gem=stone;
    paint({from});
  }
  function back(){
    if(!inspecting)return;
    inspecting=false;
    paint();
  }
  function select(sides){
    if(!inspecting||busy||!sizes.includes(sides))return;
    if(trial.sides!==sides)trial={sides,value:sides};
    paint();
  }
  function viewFace(value,roll=false){
    if(!inspecting||busy)return;
    if(Number.isInteger(value)&&value>=1&&value<=trial.sides)trial.value=value;
    paint({roll});
  }
  $('maxPlay').onclick=back;
  $('maxVault').onclick=$('maxInspect').onclick=()=>inspect();
  $('maxAdd').onclick=()=>{
    if(context){back();return}
    if(busy||counts[trial.sides]>=20)return;
    inspecting=false;
    stone=gem;
    window.changeDieCount(trial.sides,1);
  };
  $('maxTry').onclick=()=>viewFace(window.secureDie(trial.sides),true);
  $('maxPrev').onclick=()=>viewFace(trial.value===1?trial.sides:trial.value-1);
  $('maxNext').onclick=()=>viewFace(trial.value%trial.sides+1);
  input.onchange=()=>viewFace(input.valueAsNumber);
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur()}};
  for(const b of $('maxGems').children)b.onclick=()=>{
    if(inspecting)gem=b.dataset.gem;
    else stone=b.dataset.gem;
    paint();
  };
  $('diceResult').addEventListener('click',e=>{
    const button=e.target.closest('[data-roll-index]');
    if(button)inspect(Number(button.dataset.rollIndex));
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&inspecting&&visible())back();
  });
  host.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||busy||!inspecting)return;
    drag=[e.clientX,e.clientY];
    host.setPointerCapture(e.pointerId);
  };
  function pick(e){
    const rect=host.getBoundingClientRect();
    return scene?.pick((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height)??-1;
  }
  host.onpointermove=e=>{
    if(!inspecting){host.classList.toggle('max-pickable',!busy&&pick(e)>=0);return}
    if(!e.isPrimary||!drag||busy)return;
    scene?.rotate((e.clientX-drag[0])/host.clientWidth,(e.clientY-drag[1])/host.clientHeight);
    drag=[e.clientX,e.clientY];
  };
  host.onlostpointercapture=()=>drag=null;
  host.onclick=e=>{
    if(!inspecting&&!busy){
      const index=pick(e);
      if(index>=0)inspect(index);
    }
  };
  host.onkeydown=e=>{
    if(!inspecting||busy)return;
    const axis={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowRight:[1,0],ArrowLeft:[-1,0]}[e.key];
    if(axis){e.preventDefault();scene?.rotate(axis[0]*.05,axis[1]*.05)}
    if(e.key==='Home')paint();
  };

  function suspend(){
    ++revision;
    active=false;
    busy=false;
    release();
  }
  const api={
    get inspecting(){return inspecting},
    select,
    open(next){
      active=true;
      context=next;
      items=[];
      landed=inspecting=offline=busy=false;
    },
    close(){
      suspend();
      inspecting=false;
      context=null;
      items=[];
    },
    selection(next){
      counts=next;
      if(!active)return;
      if(landed)$('diceResult').replaceChildren();
      landed=false;
      items=sizes.flatMap(sides=>Array(counts[sides]||0).fill({sides,value:sides}));
      paint();
    },
    roll(rolls){
      inspecting=false;
      landed=true;
      items=rolls.map(({sides,value})=>({sides,value}));
      return paint({roll:true});
    }
  };
  window.aleaDiceMax=api;
  // Some navigation paths (notably map ↔ dice) only toggle the page class.
  function sync(){
    if(visible()===active)return;
    if(!visible()){
      if(typeof quickDrag!=='undefined'&&quickDrag.pointerId!=null){
        clearTimeout(quickDrag.timer);
        window.endQuickDieDrag();
      }
      suspend();
      return;
    }
    active=true;
    offline=false;
    paint();
  }
  new MutationObserver(sync).observe(page,{attributes:true,attributeFilter:['class']});
  if(visible()){
    api.open(typeof diceRollContext==='undefined'?null:diceRollContext);
    window.renderDicePicker?.();
  }
}
const page=document.getElementById('dicePage');
if(page&&document.getElementById('maxVault'))install(page);
