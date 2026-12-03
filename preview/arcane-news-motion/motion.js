const requested=new URLSearchParams(location.search).get('fx');
const mode=requested==='pixi'||requested==='css'?requested:'hover';
const pixiMode=mode==='pixi',liftMode=mode==='hover';
document.body.dataset.motionMode=mode;
const current=document.getElementById({pixi:'pixiMode',css:'cssMode',hover:'hoverMode'}[mode]);
current.setAttribute('aria-current','page');
const stage=document.querySelector('.lead');
const motion=stage.querySelector('.motion');
if(liftMode){
 const art=stage.querySelector('.template').getAttribute('src');
 stage.querySelector('.lead-inner').style.setProperty('--lead-art','url('+JSON.stringify(art)+')');
}
const replay=document.getElementById('replay');
const status=document.getElementById('status');
const hint=document.getElementById('hint');
const budget=document.getElementById('budget');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const hover=matchMedia('(hover: hover)');
const PIXI='https://cdn.jsdelivr.net/npm/pixi.js@8.15.0/dist/pixi.min.mjs';
let engine,raf=0,sequence=0,loading=false,timer,failed=false;
const lifts=Array.from(document.querySelectorAll('.lead,.person,.medal'));
function setStatus(text){status.textContent=text;}
function setHints(){
 hint.textContent=reduced.matches?'Rörelse är avstängd enligt din enhets inställning.':liftMode?(hover.matches?'Hovra över Antimagi, Evalin eller Svavelvinter.':'Prova med Visa motivlyftet. Ett tryck på kortet öppnar artikeln.'):pixiMode?'Hovra över Antimagi eller spela upp för att se gnistorna.':'Hovra över korten eller spela upp Antimagi.';
 replay.textContent=liftMode?'Visa motivlyftet':'Spela upp Antimagi';
 replay.disabled=reduced.matches;
 budget.textContent=liftMode?'Motivlyft · 2,5 % på huvudmotivet, 5 % på Evalin och medaljen.':pixiMode?'PixiJS laddas först när effekten startar.':'CSS-pulsen laddar inget animationsbibliotek.';
}
setHints();
reduced.addEventListener('change',()=>{stop();setHints();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
function stop(){
 sequence++;clearTimeout(timer);cancelAnimationFrame(raf);raf=0;motion.classList.remove('is-playing');
 if(engine){engine.g.clear();engine.app.render();}
 for(const card of lifts)card.classList.remove('is-sampling');
}
function playCss(){
 stop();void motion.offsetWidth;motion.classList.add('is-playing');
 setStatus('Antimagi visas med CSS.');
 timer=setTimeout(()=>{motion.classList.remove('is-playing');setStatus('Effekten är klar.');},1130);
}
async function setupPixi(){
 const {Application,Graphics}=await import(PIXI);
 const app=new Application();
 await app.init({width:Math.max(1,motion.clientWidth),height:Math.max(1,motion.clientHeight),
  backgroundAlpha:0,antialias:true,autoStart:false,sharedTicker:false,preference:'webgl',
  resolution:Math.min(devicePixelRatio||1,1.5)});
 app.stop();
 app.canvas.setAttribute('aria-hidden','true');
 motion.append(app.canvas);
 const g=new Graphics();
 app.stage.addChild(g);
 return {app,g};
}
const clamp=v=>Math.min(1,Math.max(0,v));
const ease=t=>1-(1-clamp(t))**3;
async function playPixi(){
 if(loading)return;
 if(failed){playCss();return;}
 stop();const token=sequence;
 try{
  if(!engine){
   loading=true;replay.textContent='Laddar PixiJS …';setStatus('Laddar PixiJS.');
   engine=await setupPixi();
  }
 }catch(e){
  failed=true;
  budget.textContent='PixiJS kunde inte laddas här. CSS-reserven visas.';
  if(token===sequence&&!reduced.matches&&!document.hidden)playCss();
  return;
 }finally{loading=false;replay.textContent='Spela upp Antimagi';}
 if(token!==sequence||reduced.matches||document.hidden)return;
 const {app,g}=engine;
 const w=Math.max(1,motion.clientWidth),h=Math.max(1,motion.clientHeight);
 if(app.screen.width!==w||app.screen.height!==h)app.renderer.resize(w,h);
 const x=w*.38,y=h*.72,n=Math.min(w,h);
 const sparks=Array.from({length:34},(_,i)=>({angle:(i*2.39996323)%(Math.PI*2),speed:.055+((i*17)%37)*.0042,sz:1+(i%7)*.15+(i%3)*.33,life:.55+((i*13)%11)*.043,warm:i%5!==0}));
 const palette=[0xff567e,0xff916d,0xffb49a,0xffdfca,0x9ecbff];
 const start=performance.now();
 budget.textContent='PixiJS aktivt · 34 gnistor · ingen kontinuerlig animation.';
 setStatus('Antimagi visas med PixiJS.');
 function draw(now){
  if(token!==sequence)return;
  const elapsed=now-start,t=clamp(elapsed/1250);
  g.clear();
  if(t>=1){app.render();raf=0;setStatus('Effekten är klar.');return;}
  if(t<.68){
   const progress=ease(t/.27),opacity=clamp(t/.08)*(1-clamp((t-.27)/.41));
   for(let j=0;j<3;j++){
    const from=w-(w-x)*progress;
    g.moveTo(from,y);
    for(let i=1;i<=13;i++){
     const a=i/13,px=from+(w-from)*a,py=y+Math.sin(a*31-t*35+j*1.6)*Math.sin(Math.PI*a)*(n*(.008+j*.003));
     g.lineTo(px,py);
    }
    g.stroke({color:[0xb31f58,0xff5478,0xffd0a6][j],width:Math.max(1,(6-j*2)*n/530),alpha:opacity*(j===0?.37:.86)});
   }
  }
  if(t>.19){
   const p=clamp((t-.19)/.81),lum=(1-p)**2;
   for(let j=0;j<5;j++){
    const r=(.017+j*.013)*n*(.65+ease(p)*1.1);
    g.circle(x,y,r).fill({color:j<2?0xd4e8ff:0x858cff,alpha:lum*(j===0?.74:.13)});
   }
   for(let j=0;j<2;j++){
    const a=clamp(p-j*.12),r=n*(.012+a*.185);
    if(a>0)g.circle(x,y,r).stroke({color:j===0?0xabcdff:0xd9c4ff,width:1.55,alpha:lum*(1-a)*.52});
   }
   for(const [i,s] of sparks.entries()){
    if(p>=s.life)continue;
    const a=p/s.life,k=ease(a),direction=s.angle,dx=Math.cos(direction)*n*s.speed,dy=Math.sin(direction)*n*s.speed;
    const px=x+dx*k,py=y+dy*k+n*.012*a*a;
    g.circle(px,py,s.sz*(1-.5*a)).fill({color:palette[s.warm?i%4:4],alpha:(1-a)**1.4*.94});
    if(i%4===0)g.moveTo(px,py).lineTo(px-dx*.09,py-dy*.09).stroke({width:1,color:palette[i%5],alpha:(1-a)*.43});
   }
  }
  app.render();raf=requestAnimationFrame(draw);
 }
 raf=requestAnimationFrame(draw);
}
function play(){
 if(reduced.matches||document.hidden)return;
 if(liftMode){
  stop();
  for(const card of lifts)card.classList.add('is-sampling');
  setStatus('Visar motivlyftet.');
  timer=setTimeout(()=>{for(const card of lifts)card.classList.remove('is-sampling');setStatus('Motivlyftet är klart.');},1250);
 }else if(pixiMode)void playPixi();else playCss();
}
replay.addEventListener('click',play);
stage.addEventListener('pointerenter',event=>{if(!liftMode&&hover.matches&&event.pointerType!=='touch')play();});
const articles={
 spell:['Besvärjelser','Antimagi','Antimagi upphäver annan magi. Förbannelsen slocknade vid Serenya Eldslöjas hand. Den skickades inte tillbaka till den som hade kastat den.'],
 person:['Personer','Evalin Hugger från Caddo','Näbben gör Evalin lätt att känna igen. Det gjorde också det orädda sättet hon hälsade på folk i hamnar där hon aldrig hade satt sin fot förut.'],
 tracking:['Färdigheter','Spåra','Under bryggan hittade Caelion Dimmspår avtrycket av en lagad stövel. Tån pekade uppströms. Kuriren hade aldrig tagit färjan.'],
 medal:['Utmärkelser','Svavelvinter','Ett äventyr fick plats i handflatan. Var och en i sällskapet mindes något eget när medaljen hängdes upp i troférummet.'],
 weapon:['Vapen','Handyxa','Från vedbacken till äventyret. Marel Spånlock bar en handyxa vid sin första övervintring och ristade en fågel på skaftet för varje vår som följde.']
};
const dialog=document.getElementById('article');
for(const el of document.querySelectorAll('.story'))el.addEventListener('click',()=>{
 stop();const [kind,title,body]=articles[el.dataset.story];
 for(const [id,value] of [['article-kind',kind],['article-title',title],['article-text',body]])document.getElementById(id).textContent=value;
 dialog.showModal();
});
dialog.setAttribute('aria-labelledby','article-title');
dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
