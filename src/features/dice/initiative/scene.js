import {observePixels,openingSide} from './quality.js';
import plate from '../../../../dev-tests/campaign-book/art/arcane-plakett.webp?url';
import lineArt from '../../../../dev-tests/campaign-book/art/arcane-avdelare.webp?url';
import gem from '../../../../features/material/arcane-morphing-assets/v01/center_blue_gem.webp?url';
import sigil from '../../../../features/character/assets/alea-arcane-sigil.svg?url';

const pic={},TAU=2*Math.PI;
let gpu,loading,warmed;
function release(){
  gpu?.dispose();
  gpu=loading=warmed=null;
}
export function prepareReplay(){
  if(!loading){
    loading=import('./dice.js').then(m=>m.makeDice()).then(renderer=>{gpu=renderer;})
      .catch(()=>{/* Public rolls keep a readable result without WebGL. */});
    window.addEventListener('pagehide',release,{once:true});
  }
  return loading?.then(()=>{
    // Compile the actual replay material before the first public roll.
    // Never take a canvas away from another active replay.
    if(!gpu||gpu===warmed||gpu.canvas.parentElement||gpu.lost())return;
    warmed=gpu;
    const host=document.createElement('div');
    const sample=[{type:'d20',value:1,base:'#24543d'}];
    try{
      gpu.attach(host,sample,160,160);
      gpu.replay(sample,245,false);
    }catch{ /* The real roll still gets its own attempt. */ }
    finally{if(gpu.canvas.parentElement===host)gpu.canvas.remove();}
  });
}
let artReady;
function prepareArt(){
  const art=Object.entries({plate,line:lineArt,gem,sigil}).map(([key,src])=>{
    const image=new Image();
    image.src=src;
    return image.decode().then(()=>{pic[key]=image;}).catch(()=>{});
  });
  const font=document.fonts?.load('700 36px ArcaneRound').catch(()=>{});
  return Promise.all([...art,font]);
}
export function prepare(still,roles){
  // Art survives a suspended encounter. Only the GPU layer is released.
  artReady??=prepareArt();
  const task=!still&&initiativeLayer();
  const warm=task&&roles?.length&&task.then(layer=>{
    if(!layer||prepared!==task||layer.canvas.parentElement||layer.lost())return;
    const side=openingSide(document.querySelector('#combatPage .combat-board'));
    if(side)layer.warm(roles,side);
  });
  return Promise.all([artReady,task,warm]).then(()=>{});
}

// One board per encounter frame. Keep the compiled programs between rounds
// without a running ticker, and free the context on suspend or page exit.
let prepared;
function initiativeLayer(){
  if(!prepared){
    window.addEventListener('pagehide',releaseInitiative,{once:true});
    const task=import('./jewel-dice.js').then(m=>prepared===task?m.makeJewelDice():null).then(layer=>{
      if(!layer||prepared!==task)return layer;
      try{layer.warm();return layer;}
      catch(error){layer.dispose();throw error;}
    }).catch(()=>null);
    prepared=task;
  }
  return prepared;
}
export function releaseInitiative(){
  const old=prepared;
  prepared=null;
  old?.then(layer=>layer?.dispose());
}

// Positions are in square 1080-unit coordinates over the real encounter map.
export function grid(count,i){
  const cols=count===4?2:Math.min(count,Math.ceil(Math.sqrt(count*1.35)));
  const rows=Math.ceil(count/cols);
  const row=Math.floor(i/cols);
  const inRow=Math.min(cols,count-row*cols);
  const width=1080/cols, height=670/rows;
  const scale=Math.min(1.09,width/326,height/335);
  return {x:540+(i%cols-(inRow-1)/2)*width,y:330+(row+.5)*height-65*scale,scale};
}

const ease=x=>1-Math.pow(1-limit(x),3),limit=x=>Math.min(1,Math.max(0,x)),mix=(a,b,t)=>a+(b-a)*t;
export const startRoll=1.05,land=startRoll+.78;
const orderStart=2.52;
// Spend up to 440 ms of the stationary face hold on the throw if a frame
// stalls. Keep at least 250 ms of hold at normal cadence. The order and
// reveal use the original deadlines, even after a tab-sized gap.
export function throwClock(){
  let time=0;
  return elapsed=>{
    if(time>=land||elapsed>=orderStart)return time=elapsed;
    const next=Math.max(time,startRoll)+.05;
    time=Math.max(elapsed-.44,Math.min(next,elapsed));
    return time;
  };
}
const ss=x=>{x=limit(x);return x*x*(3-2*x)};
let seed=33455;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const specks=Array.from({length:80},()=>[rand(),rand(),rand(),rand(),rand()]);

export function createScene(canvas,round,entries,still){
  const c=canvas.getContext('2d');
  let pixels,lastTime;
  const stage=canvas.parentElement;
  const count=entries.length;
  const positions=entries.map((_,i)=>grid(count,i));
  const order=entries.map((_,i)=>i).sort((a,b)=>entries[a].rank-entries[b].rank);
  let dice,closed=false,pending=!still&&count>0&&count<=20;
  stage.dataset.renderer='fallback';
  function stopDice(){
    closed=true;
    pending=false;
    const layer=dice;
    dice=null;
    layer?.detach();
  }
  function fallback(error){
    if(error&&!closed)console.warn('T10 · PixiJS 3D kunde inte rita initiativet',error);
    stage.dataset.renderer='fallback';
    if(dice)releaseInitiative();
    stopDice();
  }
  // Keep the board clock independent of GPU setup. Late work belongs to
  // this stage only, never to the next round or to an attack replay.
  const task=pending&&initiativeLayer();
  if(task)task.then(layer=>{
    if(closed||!stage.isConnected||prepared!==task)return;
    if(!layer){releaseInitiative();fallback();return;}
    dice=layer;
    dice.attach(stage,entries,pixels.motion);
    pending=false;
  }).catch(fallback);

  function die(i,t,x,y,size,opacity){
    const actor=entries[i];
    if(pending)return;
    let pos;
    try{if(updateDice)pos=dice?.pose(i,actor.die,t,x,y,size,opacity);}
    catch(error){fallback(error);}
    pos??={x,y};
    c.save();
    c.globalAlpha*=opacity;
    const r=size*1.54;
    circ(pos.x+4,pos.y+6,r,radial(pos.x+4,pos.y+6,r,'#010204ff','#000b','#0000'));
    if(!dice){
      c.translate(x,y);
      const points=[[0,-.8],[.9,-.35],[1,.29],[0,.85],[-1,.29],[-.9,-.35]];
      path(points.map(([a,b])=>[a*size,b*size]),actor.base,actor.shine,2);
      label(t<.78?'T10':String(actor.die),0,size*.24,size*.85,'#ffefcc',0,0);
    }
    c.restore();
  }
  function grad(g,arr){arr.forEach((v,i)=>Array.isArray(v)?g.addColorStop(v[0],v[1]):g.addColorStop(i/(arr.length-1),v));return g;}
  const vertical=(y,h,...colors)=>grad(c.createLinearGradient(0,y,0,y+h),colors);
  const radial=(x,y,r,...stops)=>grad(c.createRadialGradient(x,y,0,x,y,r),stops);
  function line(x1,y1,x2,y2,stroke,w=1){c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
  function circ(x,y,r,fill,stroke,w=1){c.beginPath();c.arc(x,y,r,0,TAU);fillPath(fill,stroke,w)}
  function fillPath(fill,stroke,w=1){if(fill){c.fillStyle=fill;c.fill()}if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke()}}
  function path(points,fill,stroke,w=1){c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();fillPath(fill,stroke,w)}
  function shape(p,fill,stroke,w=1){let s=new Path2D(p);if(fill){c.fillStyle=fill;c.fill(s)}if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(s)}}
  function img(id,x,y,w,h=w){if(pic[id])c.drawImage(pic[id],x-w/2,y-h/2,w,h)}
  function halo(x,y,r,color,intensity=1,ry=r){if(intensity<=.001)return;c.save();c.translate(x,y);c.scale(1,ry/r);c.globalCompositeOperation='lighter';c.globalAlpha*=Math.min(1,intensity);circ(0,0,r,radial(0,0,r,color+'ea',[.22,color+'6b'],[.56,color+'1e'],color+'00'));c.restore()}
  function flare(x,y,size,power=1,cold=false){
   const clr=cold?'#45cfff':'#ffaf49';if(power<=0)return;
   halo(x,y,size*.48,clr,power);halo(x,y,size,clr,power*.9,size*.034);
   halo(x,y,size*.18,'#fffada',power,size*.15);halo(x,y,size*.22,'#fffadb',power,size*.013);
   halo(x,y,size*.014,'#ffe7ba',power,size*.3);
  }
  function label(t,x,y,size,fill,space=0,edge=1.6,maxWidth=1020){
   c.save();c.font='700 '+size+'px ArcaneRound, Georgia, serif';c.textAlign='center';c.textBaseline='alphabetic';
   c.letterSpacing=space+'px';c.lineJoin='round';
   if(edge){c.lineWidth=edge;c.strokeStyle='#160b04';c.shadowColor='#080401';c.shadowBlur=4;c.shadowOffsetY=3;c.strokeText(t,x+space*.5,y,maxWidth);c.shadowBlur=0;c.shadowOffsetY=0}
   c.fillStyle=fill;c.fillText(t,x+space*.5,y,maxWidth);c.restore();
  }
  const ivory=(y,h)=>vertical(y,h,'#fffef1','#ffedc5','#f6cc83','#bd8244');
  const gold=(y,h)=>vertical(y,h,'#965124','#ffe9a7','#b67835','#73401e','#c48940','#fff3b4','#b56b2c');
  function ribbon(s){
   const m=gold(-45,94);
   c.save();c.scale(s,1);
   c.fillStyle=m;
   shape('M250 -11 L317 -11 L331 -4 L454 0 L331 4 L317 11 L250 11Z',m,'#281309',2);
   shape('M259 -8 L318 -8 L330 -2 L415 0 L330 2 L318 8 L259 8Z','#322019');
   const tip=grad(c.createLinearGradient(255,0,467,0),['#99531d','#fce39b','#bd853e','#f3c57400']);
   shape('M259 -30 Q296 -29 320 -17 Q336 -10 360 -11 L396 -12 Q357 -6 333 -10 C306 -12 286 -26 259 -23Z',tip);
   shape('M259 30 Q296 29 320 17 Q336 10 360 11 L396 12 Q357 6 333 10 C306 12 286 26 259 23Z',tip);
   for(let j of [-1,1]){
    c.save();c.scale(1,j);
    shape('M258 39 Q279 36 309 25 Q288 38 270 41 L261 46Z',m,'#29140a',1);
    shape('M243 30 Q267 27 284 13 Q275 12 270 2 Q267 16 243 30Z',m,'#29140a',1);
    c.restore()
   }
   path([[295,0],[314,-14],[333,0],[314,14]],m,'#34200c',2);
   path([[302,0],[314,-9],[326,0],[314,9]],'#211510','#ffdf94',1);
   path([[307,0],[314,-5],[321,0],[314,5]],'#d79338');
   c.restore();
  }
  function sign(t){
   const end=1-ss((t-1.24)/.36);
   if(t<-.18||end<=0)return;
   const open=ease((t+.03)/.40);
   const letter=ss((t-.03)/.22);
   const landing=1+.09*Math.sin(limit(t/.48)*Math.PI*2)*(1-limit(t/.48));
   const full=open;
   c.save();c.translate(540,167+(1-full)*8-(1-end)*18);
   c.globalAlpha=end;let alpha=c.globalAlpha;
   {
    let shine=ss((t+.18)/.12)*(1-ss((t-.04)/.28));
    halo(0,0,360,'#bd682b',shine*.58,96);
    flare(0,0,285,shine);
   }
   if(full===0){c.restore();return}
   c.save();c.globalAlpha*=full;
   halo(0,8,425,'#ce831d',.25,144);
   c.save();c.scale(1,.70);circ(0,20,525,radial(0,20,525,'#070405fa','#0a0503c0','#130e0900'));c.restore();
   c.restore();
   // The rotating seal is independent of the title lettering.
   const seal=ease((t+.01)/.36);
   c.save();c.globalAlpha*=seal*.79;c.translate(0,3);c.rotate(.06*t-.69*(1-seal));img('sigil',0,0,308*seal);c.restore();
   c.save();c.scale(1,landing);
   c.beginPath();c.rect(-465*full,-95,930*full,195);c.clip();
   c.save();c.shadowColor='#080504';c.shadowBlur=15;c.shadowOffsetY=6;ribbon(-1);ribbon(1);img('plate',0,0,603,113);c.restore();
   for(const d of [-1,1]){
    c.save();c.scale(d,1);
    path([[241,0],[255,-13],[269,0],[255,13]],gold(-12,23),'#30170c',2);
    path([[247,0],[255,-7],[263,0],[255,7]],'#542c13','#ffdc90',1.2);
    circ(255,0,3,'#ffecb6');
    c.restore();
   }
   c.save();c.globalAlpha*=.9;img('line',0,-43,466,28);img('line',0,42,464,27);c.restore();
   c.save();c.globalAlpha*=letter;
   const gap=4.8+5*(1-letter);
   label('STRIDSRUNDA',0,18,56,ivory(-20,48),gap,2.3,445);
   c.restore();
   c.restore();
   const medal=ease((t-.045)/.29);
   if(medal>0){
     c.save();c.globalAlpha*=medal;
     c.translate(0,95-(1-medal)*49);
     const k=medal*(1+.04*Math.sin(limit((t-.15)/.41)*Math.PI*2));
     c.scale(k,k);
     c.shadowColor='#0c0605';c.shadowBlur=16;c.shadowOffsetY=6;
     circ(0,0,61,'#271606',gold(-62,124),2.5);
     c.shadowBlur=0;c.shadowOffsetY=0;
     circ(0,0,57,radial(-11,-25,92,'#463523','#1a1412','#0c1519'),gold(-56,115),4);
     c.save();c.rotate(.5*(1-medal)+t*.13);img('sigil',0,0,125);c.restore();
     circ(0,0,44,radial(4,-24,83,'#2d4346','#102128','#080e13'),gold(-43,92),1.8);
     for(let j=0;j<4;j++){c.save();c.rotate(j*Math.PI/2);path([[0,51],[6,59],[0,69],[-6,59]],gold(51,18),'#522708',1.2);c.restore()}
     label(''+round,0,24,round<10?84:round<100?65:46,ivory(-31,61),0,2.5);
     c.restore();
   }
   c.save();c.globalAlpha*=seal;
   img('gem',0,-55,63,67.2);
   halo(0,-55,49,'#1986f9',.26);
   c.restore();
   {
     const br=Math.sin(Math.PI*limit(t/.41));
     for(const d of [-1,1]){
       flare(d*435*full,0,117,br*.92);
       halo(d*260*full,-43,155,'#fcab48',br*.62,5);
     }
     flare(0,-55,112,Math.exp(-(((t-.4)/.15)**2)),true);
     flare(0,154,85,Math.exp(-(((t-.38)/.145)**2))*.92);
     const sig=ss((t-.14)/.26)*(1-ss((t-.55)/.2));
     if(sig>0){
      c.save();c.globalCompositeOperation='lighter';c.globalAlpha*=sig*.84;
      const px=-280+560*(t-.14)/.61;
      const f=grad(c.createLinearGradient(px-46,-6,px+46,6),['#ffd67400','#fff5c3a0','#fff3c100']);
      label('STRIDSRUNDA',0,18,56,f,gap,0,445);
      c.restore()
     }
     for(let j=0;j<specks.length;j++){
      const [a,b,d,e,v]=specks[j],age=(t+.025-a*.24)/(.37+.85*b);
      if(age<0||age>1)continue;
      const xx=(j%2?-1:1)*(395*ease(a*.64+.075)+age*(23+95*e)),yy=(v>.5?1:-1)*d*37+(-55+115*e)*age-41*age*age;
      const p=Math.sin(Math.PI*age)*(.66+.34*Math.cos(23*age+e));
      c.globalAlpha=alpha*p;
      if(j%5===0)flare(xx,yy,15+35*d,.7);
      else {halo(xx,yy,5+7*v,'#ff9434',.52);circ(xx,yy,.65+v*1.35,'#ffd891')}
     }
   }
   c.restore()
  }
  function strip(x,y,w,h,top,color,opacity,wide){
   const a=w/2,b=h/2,k=wide?23:19;
   c.save();c.globalAlpha*=opacity;c.translate(x,y);
   const outline=[[0-a,0],[-a+k,-b],[a-k,-b],[a,0],[a-k,b],[-a+k,b]];
   c.shadowColor='#080401';c.shadowBlur=14;c.shadowOffsetY=6;
   path(outline,top?vertical(-b,h,'#885927','#4c2b11','#261808'):vertical(-b,h,'#382920','#18130fee','#100d0ceb'),top?'#f8cb70':'#b38a52',top?3:2);
   c.shadowBlur=c.shadowOffsetY=0;c.scale((w-10)/w,(h-10)/h);
   path(outline,null,top?'#ffcd6d99':'#d7ad633b',1.2);
   if(wide){
    c.save();c.globalAlpha*=.9;
    for(let s of [-1,1])line(-a+24,s*b,a-24,s*b,top?'#ffe9a7':'#9e714195',1.7);
    c.restore();
   }
   for(let s of [-1,1]){
    const tx=(a-21)*s;
    path([[tx-6,0],[tx,-9],[tx+6,0],[tx,9]],color,'#d3a869',1);
    halo(tx,0,26,color,.45);
   }
   c.restore()
  }
  function runes(x,y,r,time,color){
   c.save();c.translate(x,y);c.rotate(time*.13);
   c.globalAlpha*=.67;img('sigil',0,0,r*2.35);c.restore();
   halo(x,y,r*1.35,color,.13);
  }

  const orderTransition=.48,numberThreshold=.57;
  function row(i,t,index){
    const o=entries[i], {x,y,scale}=positions[i];
    const start=ss((t-.155-(i%3)*.035-Math.floor(i/3)*.035)/.235);
    if(start===0)return;
    const measure=ss((t-1.76)/.22);
    const progress=ss((t-orderStart-index*.15/count)/orderTransition);
    const fading=1-ss(progress/.4),fade=ss((progress-numberThreshold)/(1-numberThreshold));
    const winner=index===0&&t>land;
    const title=winner?'#fff0c1':'#fff0d4';
    const startY=y+30*(1-start);
    if(fading>0&&start>0){
      c.save();
      c.globalAlpha=start*fading;
      c.translate(x,startY);
      const k=scale*(.74+.26*ease(start));
      c.scale(k,k);
      runes(0,0,94,t,o.shine);
      if(winner)halo(0,0,175,'#cb7f32',measure*.44);
      strip(0,132,278,75,winner,o.shine,1,false);
      const thin=grad(c.createLinearGradient(-121,0,121,0),[o.accent+'00',o.accent,o.accent+'00']);
      line(-120,169,120,169,thin,3.8);
      label(o.name,0,147,47,title,.8,2.8,223);
      if(winner)flare(0,94,105,Math.exp(-((t-1.98)**2)/.03));
      if(measure<1){
        c.globalAlpha=start*fading*(1-measure);
        label('INITIATIV',0,219,36,'#ffe7b0',3,2.4,260);
      }
      if(measure>0){
        c.globalAlpha=start*fading*measure;
        label(o.smi+' + '+o.die+'  =  '+o.total,0,219,43,winner?'#ffdc8c':'#fff1c8',.8,3,273);
      }
      c.restore();
    }

    const compact=count>7;
    const rows=compact?Math.ceil(count/2):count;
    const gap=Math.min(121,796/rows);
    const finalX=compact?(index<rows?279:801):540;
    const finalY=221+Math.min(385,gap*rows*.5)+(index%rows-(rows-1)/2)*gap;
    const factor=Math.min(1,gap/117);
    const dieX=finalX-(compact?160:229);
    if(fade>0){
      c.save();
      c.globalAlpha=fade;
      c.translate(finalX,finalY);
      c.scale(1,factor);
      strip(0,0,compact?511:846,103,index===0,o.shine,1,true);
      label(String(index+1),compact?-215:-346,15,compact?35:48,index===0?'#ffe8ae':'#ccae79',.8,2);
      label(o.name,compact?12:-32,15,compact?41:47,title,.8,2.8,compact?246:291);
      if(!compact){
        line(-300,-29,-300,28,'#ddb2726a',2);
        line(254,-30,254,30,'#d49c507a',2);
        label(o.smi+' + '+o.die,161,14,38,'#ead2a9',.2,1.8,148);
      }
      label(String(o.total),compact?179:328,21,compact?54:67,ivory(-30,57),0,2.4,compact?73:104);
      c.restore();
    }
    const mid=Math.sin(Math.PI*progress);
    const px=mix(x,dieX,progress),py=mix(startY,finalY,progress);
    const size=mix(71*scale*(.78+.22*start),(compact?30:41)*factor,progress)*(1-mid*.52);
    die(i,t-startRoll,px,py,size,start*(1-.91*mid));
    if(mid>0)flare(px,py,47,mid*.8);
  }

  let heldPose,updateDice;
  function paint(t){
    lastTime=t;
    // Do not change from flat dice to 3D in the middle of a throw.
    if((pending&&t>=startRoll)||dice?.lost())fallback();
    const use3D=!!dice;
    // At rest every clip has zero displacement. Keep animating the 2D
    // glints without recomputing the poses or drawing another 3D frame.
    const hold=t>=orderStart+orderTransition+.15?'rank':t>=land&&t<orderStart?'face':null;
    updateDice=use3D&&t>=.15&&(!hold||heldPose!==hold);
    c.clearRect(0,0,1080,1080);
    const a=ss((t-1.36)/.235),listing=ss((t-2.4)/.48);
    c.save();
    if(a>0&&listing<1){
      c.globalAlpha=a*(1-ss(listing/.48));
      img('line',540,121,580,37);
      label('INITIATIV',540,186,63,ivory(144,65),6,2.6);
      label('SMI + T10',540,244,38,'#ffe7b0',3);
    }
    if(listing>0){
      c.globalAlpha=ss((listing-.46)/.54);
      img('line',540,69,600,42);
      label('TURORDNING',540,136,62,ivory(92,66),4.2,2.4);
      label('STRIDSRUNDA  '+round,540,186,33,'#f5cb92',3.3,1.6);
    }
    c.restore();
    sign(t*1.16);
    for(let n=count-1;n>=0;n--)row(order[n],t,n);
    if(!still&&t>3.14&&t<3.74&&count<=7){
      const u=(t-3.14)/.6;
      flare(170+740*ease(u),231,110,Math.sin(u*Math.PI)*.78);
    }
    if(dice&&updateDice)try{
      dice.render(pixels[hold||'motion'],!!hold);
      heldPose=hold;
      if(stage.dataset.renderer!=='pixi3d')stage.dataset.renderer='pixi3d';
    }catch(error){fallback(error);}
    // A failed pose/render must repaint *all* values on this same frame.
    if(use3D&&!dice)return paint(t);
    return ss((t-orderStart)/orderTransition)>numberThreshold;
  }
  const unwatch=observePixels(canvas,next=>{
    if(pixels&&pixels.face===next.face&&pixels.rank===next.rank&&
       pixels.motion===next.motion&&pixels.labels===next.labels)return;
    pixels=next;
    if(canvas.width!==pixels.labels)canvas.width=canvas.height=pixels.labels;
    const k=canvas.width/1080;
    c.setTransform(k,0,0,k,0,0);
    // Repaint even after the clock stopped. Never replay a sound, a roll
    // or the reveal callback just because the user pinched the screen.
    heldPose=null;
    if(lastTime!==undefined&&stage.isConnected)paint(lastTime);
  });
  paint.dispose=()=>{unwatch();stopDice()};
  return paint;
}


// Public attack and damage replays share their own renderer.
export function replayDice(host,entries,rolling,duration,landed){
  const renderer=gpu;
  if(!renderer||renderer.lost())return;
  const canvas=renderer.canvas;
  let frame,start;
  function stop(){
    cancelAnimationFrame(frame);
    if(canvas.parentElement===host)canvas.remove();
  }
  function draw(now){
    if(!host.isConnected||canvas.parentElement!==host||renderer!==gpu)return stop();
    start??=now;
    try{
      if(renderer.lost())return stop();
      const time=landed?245:duration?(now-start)*245/duration:now-start;
      renderer.replay(entries,time,rolling&&!duration);
      if(!landed&&((rolling&&!duration)||time<245))frame=requestAnimationFrame(draw);
    }catch{stop();}
  }
  try{
    renderer.attach(host,entries,160*entries.length,160);
    draw(performance.now());
    return stop;
  }catch{stop();}
}
