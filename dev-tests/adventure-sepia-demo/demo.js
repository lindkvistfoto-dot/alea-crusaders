import {knownMarkers,redactRaster} from '../../supabase/functions/adventure-player-map/mask.js';
import art from './exempelkarta.svg?url';

const canvas=document.querySelector('canvas'),svg=document.querySelector('svg'),track=document.querySelector('.track'),board=document.querySelector('.board');
const zoom=document.querySelector('#zoom'),reset=document.querySelector('#reset'),labels=document.querySelector('#labels');
const area=(status,points)=>({status,shape_type:'polygon',shape_data:{points}});
const areas=[
 area('explored',[[0,0],[449,0],[497,251],[378,428],[0,460]]),
 area('unexplored',[[449,0],[960,0],[960,254],[664,316],[497,251]]),
 area('unexplored',[[497,251],[664,316],[620,499],[378,428]]),
 area('unexplored',[[664,316],[960,254],[960,700],[622,700],[620,499]]),
 area('unexplored',[[0,460],[378,428],[620,499],[622,700],[0,700]]),
 area('unknown',[[750,0],[960,0],[960,204],[870,184]]),
 area('unknown',[[0,591],[187,638],[262,700],[0,700]]),
];
const positions=knownMarkers(areas,canvas.width,canvas.height);
let show=true;
function render(){
  const scale=track.clientWidth/canvas.width;if(!scale)return;
  const accepted=[];
  if(show)for(const p of positions){
    if(accepted.some(q=>Math.abs(p[0]-q[0])*scale<92&&Math.abs(p[1]-q[1])*scale<43))continue;
    accepted.push(p);
  }
  svg.innerHTML=accepted.map(([x,y])=>`<g transform="translate(${x} ${y}) scale(${1/scale})">
  <circle cy="-4" r="11.5" fill="#362516" fill-opacity=".92" stroke="#e6c691"/>
  <text y="1" text-anchor="middle" fill="#ffe5b1" font-family="Georgia,serif" font-size="16" font-weight="700">?</text>
  <rect x="-40" y="13" width="80" height="16" rx="4" fill="#362516" fill-opacity=".91"/>
  <text y="24.8" text-anchor="middle" fill="#ffe5b1" font-family="system-ui,sans-serif" font-size="9" font-weight="750" letter-spacing=".55">OUTFORSKAD</text></g>`).join('');
}
new ResizeObserver(render).observe(track);
zoom.onclick=()=>{track.style.width='165%';requestAnimationFrame(()=>{board.scrollLeft=(track.clientWidth-board.clientWidth)/2;render();});};
reset.onclick=()=>{track.style.width='100%';board.scrollTo(0,0);render();};
labels.onclick=()=>{show=!show;labels.textContent='Markörer: '+(show?'på':'av');labels.setAttribute('aria-pressed',String(show));render();};
const image=new Image();image.src=art;await image.decode();
const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
ctx.putImageData(redactRaster(ctx.getImageData(0,0,canvas.width,canvas.height),areas),0,0);
canvas.dataset.ready='true';render();
