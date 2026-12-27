import {createScene} from '../../features/map/prometheus/pixi-scene.js';
import {compare,versions} from './trial.js';

const $=id=>document.getElementById(id);
const cards=versions.map(({label,type})=>{
  const card=$('card').content.firstElementChild.cloneNode(true);
  card.querySelector('h2').textContent=label;
  card.querySelector('.headline span').textContent=type;
  $('frames').append(card);
  return card;
});
const decimal=value=>value.toLocaleString('sv-SE',{maximumFractionDigits:1});
let running;

function status(state,text){
  $('status').dataset.state=state;
  $('status').textContent=text;
}
function reset(){
  $('save').disabled=true;
  for(const card of cards){
    const waiting=document.createElement('span');
    waiting.textContent='Väntar';
    card.querySelector('.stage').replaceChildren(waiting);
    card.querySelector('figcaption').textContent='';
    card.removeAttribute('aria-busy');
  }
  status('ready','Välj Jämför för att rendera en modell i taget.');
}
function progress(index,step){
  const card=cards[index],version=versions[index];
  card.setAttribute('aria-busy','true');
  card.querySelector('.stage span').textContent=step+' …';
  status('running',step+' · '+version.label+' '+version.type+' · '+(index+1)+' av 3');
}
function capture(index,source,{width,height,backend,software,triangles,timing}){
  const card=cards[index],canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  canvas.setAttribute('aria-label',versions[index].label+' '+versions[index].type);
  const c=canvas.getContext('2d');
  const gradient=c.createRadialGradient(width*.5,height*.33,0,width*.5,height*.33,height*.8);
  gradient.addColorStop(0,'#506066');gradient.addColorStop(.7,'#25323a');gradient.addColorStop(1,'#141e27');
  c.fillStyle=gradient;c.fillRect(0,0,width,height);
  c.drawImage(source,0,0);
  const lines=[
    decimal(triangles)+' trianglar · '+width+' × '+height+' px',
    backend+(software?' · mjukvarurendering':'')
  ];
  if(timing)lines.push(decimal(timing.fps)+' bilder/s · '+timing.n+' intervall',
    'Median '+decimal(timing.median)+' ms · P95 '+decimal(timing.p95)+' ms',
    'Över 50 ms · '+timing.long+' st · Längst '+decimal(timing.max)+' ms');
  if(timing?.gpuSamples)lines.push('GPU-median '+decimal(timing.gpuMs)+' ms · '+timing.gpuSamples+' prov');
  card.querySelector('.stage').replaceChildren(canvas);
  card.querySelector('figcaption').textContent=lines.join('\n');
  card.removeAttribute('aria-busy');
}

$('controls').onchange=reset;
$('run').onclick=async()=>{
  if(running)return;
  reset();
  running=new AbortController();
  $('controls').disabled=true;
  $('stop').hidden=false;
  try{
    await compare({view:$('view').value,pose:$('pose').value,light:$('light').value,
      size:Number($('size').value),intervals:Number($('intervals').value)},
      {open:createScene,signal:running.signal,progress,capture});
    $('save').disabled=false;
    status('done','Alla tre bilder är klara. Spara PNG för att granska detaljer i full storlek.');
  }catch(error){
    if(running.signal.aborted)status('stopped','Provet avbröts. Välj Jämför för att börja om.');
    else status('error','Provet kunde inte slutföras. '+error.message);
    for(const card of cards){
      card.removeAttribute('aria-busy');
      const note=card.querySelector('.stage span');
      if(note)note.textContent='Ingen bild';
    }
  }finally{
    running=null;
    $('controls').disabled=false;
    $('stop').hidden=true;
  }
};
$('stop').onclick=()=>running?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden)running?.abort();});

$('save').onclick=()=>{
  const canvas=document.createElement('canvas'),source=cards[0].querySelector('canvas');
  const {width:w,height:h}=source;
  const pad=26;
  canvas.width=3*w+4*pad;
  canvas.height=h+($('intervals').value==='0'?224:337);
  const c=canvas.getContext('2d');
  c.fillStyle='#0a1116';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#f6ead3';c.font='36px Georgia, serif';
  c.fillText('Lyra Gråväv',pad,50);
  c.fillStyle='#a7baba';c.font='21px system-ui';
  const titles=['view','pose','light'].map(id=>$(id).selectedOptions[0].text);
  c.fillText([...titles,'1,5 s','ALEA DEV','139E'].join('   ·   '),pad,86);
  for(const [index,card] of cards.entries()){
    const x=pad+index*(w+pad);
    c.fillStyle='#e7bf80';c.font='29px Georgia, serif';
    c.fillText(versions[index].label+'   /   '+versions[index].type,x,137);
    c.drawImage(card.querySelector('canvas'),x,154);
    c.fillStyle='#cbd8d7';c.font='19px system-ui';
    const lines=card.querySelector('figcaption').textContent.split('\n');
    lines.forEach((line,i)=>c.fillText(line,x,180+h+i*27,w));
  }
  const link=document.createElement('a');
  link.download='Lyra_139E_'+$('view').value+'_'+$('pose').value+'_'+$('light').value+'.png';
  canvas.toBlob(blob=>{
    if(!blob)return status('error','PNG-filen kunde inte skapas. Prova en mindre storlek.');
    link.href=URL.createObjectURL(blob);
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  },'image/png');
};
