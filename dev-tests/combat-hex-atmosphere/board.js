const board=document.querySelector('#board');
const cellsHost=board.querySelector('.cells');
const tokensHost=board.querySelector('.tokens');
const status=document.querySelector('#fx-status');
const feedback=document.querySelector('#feedback');
const fxHost=board.querySelector('.fx');
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const flatQuery=new URLSearchParams(location.search);
const W=104,H=106,COLS=7,ROWS=6;
const cells=[];
const cellById=new Map();
const obstacles=new Set(['0:0','1:0','0:1','6:0','6:1','6:5','5:5','0:5','4:4']);
const actors=[
 {id:'astrid',name:'Astrid',team:'hero',start:'2:3',path:'M32 13v24m-9-9h18m-9 10v11 M20 41l12 8 12-8'},
 {id:'lyra',name:'Lyra',team:'friend',start:'1:4',path:'M24 49l16-34m-6 7 11 2m-11-2 2-9m-17 20 4 2m-1-8-2 5m27 6-5 4m5-4 3 6'},
 {id:'sentinel',name:'Sotväktare',team:'enemy',start:'4:2',path:'M22 30a10 10 0 0 1 20 0l-2 7-5 2v5h-6v-5l-5-2zm5 3h1m8 0h1'},
 {id:'scout',name:'Askspanare',team:'enemy',start:'5:4',path:'M23 41l9-21 9 21m-16-5h14m-7-13v19'}
];
let pos=new Map(actors.map(a=>[a.id,a.start]));
let mode='move',style='live',selected='',focusIndex=0,fx=null,fxLoading=false,fxFailed=false,onScreen=true,destroyed=false;
const actorAt=id=>actors.find(a=>pos.get(a.id)===id);
const toAx=c=>({q:c.col-(c.row-(c.row&1))/2,r:c.row});
const dist=(a,b)=>{const x=toAx(a),y=toAx(b);return Math.max(Math.abs(x.q-y.q),Math.abs(x.r-y.r),Math.abs(x.q+x.r-y.q-y.r));};
for(let row=0;row<ROWS;row++)for(let col=0;col<COLS;col++){
 const id=col+':'+row;
 const x=(9.75+col*13+(row&1)*6.5)/W;
 const y=(14+row*14.5)/H;
 const el=document.createElement('button');
 el.type='button';el.className='cell';el.dataset.cell=id;
 el.style.cssText='--x:'+x*100+'%;--y:'+y*100+'%;--w:'+13.1/W*100+'%;--h:'+19.35/H*100+'%';
 el.tabIndex=-1;
 const mark=document.createElement('span');mark.className='mark';mark.setAttribute('aria-hidden','true');el.append(mark);
 const c={id,row,col,x,y,el,mark,index:cells.length};
 cells.push(c);cellById.set(id,c);cellsHost.append(el);
 el.addEventListener('focus',()=>setFocus(c.index,false));
 el.addEventListener('click',()=>act(c));
 el.addEventListener('keydown',e=>onKey(e,c));
}
function setFocus(index,shouldFocus){
 if(cells[focusIndex])cells[focusIndex].el.tabIndex=-1;
 focusIndex=index; const el=cells[index].el;el.tabIndex=0;if(shouldFocus)el.focus();
}
setFocus(cellById.get(pos.get('astrid')).index,false);
function onKey(e,c){
 const dir={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];if(!dir)return;
 e.preventDefault();
 const axis=dir[0]?0:1;
 const candidates=cells.filter(k=>axis===0?k.row===c.row&&(k.col-c.col)*dir[0]>0:(k.row-c.row)===dir[1]);
 candidates.sort((a,b)=>axis===0?Math.abs(a.col-c.col)-Math.abs(b.col-c.col):Math.abs(a.x-c.x)-Math.abs(b.x-c.x)||a.index-b.index);
 if(candidates.length)setFocus(candidates[0].index,true);
}
function reachable(){
 // Neighbor traversal cannot pass through a wall or an occupied tile.
 const start=cellById.get(pos.get('astrid'));
 const visits=new Map([[start.id,0]]),queue=[start];
 for(let i=0;i<queue.length;i++){
  const c=queue[i],n=visits.get(c.id);
  if(n>=2)continue;
  for(const near of cells)if(!visits.has(near.id)&&dist(c,near)===1&&!obstacles.has(near.id)&&!actorAt(near.id)){
   visits.set(near.id,n+1);queue.push(near);
  }
 }
 visits.delete(start.id);return visits;
}
const names={active:'aktiv',walk:'gångbar',target:'giltigt mål',invalid:'spärrad',occupied:'upptagen',neutral:'utanför räckvidd'};
const marks={active:'✦',walk:'·',target:'◎',invalid:'×',occupied:'',neutral:''};
function classify(c,reach){
 if(pos.get('astrid')===c.id)return 'active';
 if(obstacles.has(c.id))return 'invalid';
 const actor=actorAt(c.id);
 if(mode==='aim'&&actor)return actor.team==='enemy'&&dist(cellById.get(pos.get('astrid')),c)<=2?'target':'invalid';
 if(actor)return 'occupied';
 return mode==='move'&&reach.has(c.id)?'walk':'neutral';
}
function paint(){
 const reach=reachable();
 for(const c of cells){
  const s=classify(c,reach), a=actorAt(c.id);
  c.el.className='cell is-'+s+(c.id===selected?' is-chosen':'');
  if(a)c.el.dataset.token='';else delete c.el.dataset.token;
  c.el.dataset.state=s;c.mark.textContent=marks[s];
  c.el.setAttribute('aria-label',(a?a.name+', ':'')+'ruta '+(c.col+1)+', '+(c.row+1)+': '+names[s]);
  c.el.setAttribute('aria-pressed',String(c.id===selected));
 }
 tokensHost.replaceChildren();
 for(const a of actors){
  const c=cellById.get(pos.get(a.id));
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 64 64');svg.setAttribute('class','token');
  svg.dataset.team=a.team;svg.style.cssText='--x:'+c.x*100+'%;--y:'+c.y*100+'%;--w:'+8.4/W*100+'%';
  svg.innerHTML='<circle cx="32" cy="32" r="26"/><path d="'+a.path+'"/>';
  tokensHost.append(svg);
 }
}
function act(c){
 const what=classify(c,reachable());
 if(what==='walk'){
  pos.set('astrid',c.id);selected=c.id;
  feedback.textContent='Astrid flyttar till ruta '+(c.col+1)+', '+(c.row+1)+'.';
  paint();ripple(c,'move');
 }else if(what==='target'){
  selected=c.id;feedback.textContent=actorAt(c.id).name+' är markerad. Inget anfall körs i labbet.';
  paint();ripple(c,'aim');
 }else{
  feedback.textContent=what==='active'?'Astrid är aktiv här.':'Den rutan kan inte väljas för '+(mode==='move'?'förflyttning.':'målval.');
 }
}
function reset(){
 pos=new Map(actors.map(a=>[a.id,a.start]));selected='';
 setFocus(cellById.get(pos.get('astrid')).index,false);
 feedback.textContent='Astrid är aktiv. Välj '+(mode==='move'?'en markerad ruta.':'ett giltigt mål.');paint();
}
function toggles(attr,key){
 document.querySelectorAll('[data-'+attr+']').forEach(el=>{
  if(el.tagName==='BUTTON')el.setAttribute('aria-pressed',String(el.dataset[attr]===key));
 });
}
for(const button of document.querySelectorAll('button[data-mode]'))button.addEventListener('click',()=>{
 mode=button.dataset.mode;selected='';board.dataset.mode=mode;toggles('mode',mode);paint();
 feedback.textContent=mode==='aim'?'Välj fienden med ◎. × visar spärrad ruta eller ogiltigt mål.':'Välj en grön ruta med · för att flytta Astrid.';
});
for(const button of document.querySelectorAll('button[data-style]'))button.addEventListener('click',()=>{
 style=button.dataset.style;board.dataset.style=style;toggles('style',style);void syncFX();
});
document.querySelector('#reset').addEventListener('click',reset);
function ripple(c,kind){if(style==='live')fx?.ripple(c,kind);}
function canAnimate(){return !destroyed&&style==='live'&&!motion.matches&&!flatQuery.has('still')&&!document.hidden&&onScreen;}
async function syncFX(){
 if(destroyed)return;
 const should=canAnimate();
 if(!should){
  fx?.pause();status.textContent=style==='flat'?'Statiskt rutnät':'Stilla ljus';return;
 }
 if(fx){fx.resume();status.textContent=fx.label;return;}
 if(fxFailed){status.textContent='Stilla ljus · grafikreserv';return;}
 if(fxLoading)return;
 fxLoading=true;
 try{
  const {createEffects}=await import('./effects.js');
  if(destroyed)return;
  fx=await createEffects(fxHost,()=>cellById.get(pos.get('astrid')));
  if(destroyed){fx.destroy();fx=null;return;}
  if(!canAnimate()){fx.pause();return;}
  fx.resume();status.textContent=fx.label;
 }catch(error){fxFailed=true;status.textContent='Stilla ljus · grafikreserv';console.warn('Hexatmosfär inaktiv:',error);}
 finally{fxLoading=false;}
}
const observe=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 onScreen=Boolean(entries[0]?.isIntersecting);void syncFX();
 },{threshold:0.01}):null;
observe?.observe(board);
document.addEventListener('visibilitychange',syncFX);
motion.addEventListener('change',syncFX);
window.addEventListener('pagehide',e=>{
 if(e.persisted){fx?.pause();return;}
 destroyed=true;observe?.disconnect();fx?.destroy();
 document.removeEventListener('visibilitychange',syncFX);motion.removeEventListener('change',syncFX);
});
window.addEventListener('pageshow',syncFX);
paint();void syncFX();
