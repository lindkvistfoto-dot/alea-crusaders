// Matte layers for the secondary lens. No map pixels, entity coordinates or
// campaign data leave the renderer. The same place always has the same skyline.
const W=3072,H=512,TAU=2*Math.PI;
function random(seed){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)>>>8)/16777216;
}
function surface(w,h){
  const c=typeof OffscreenCanvas==='function'?new OffscreenCanvas(w,h):document.createElement('canvas');
  c.width=w;c.height=h;
  return c.getContext('2d',{willReadFrequently:true});
}
function wash(g,y,h,colors){
  const grad=g.createLinearGradient(0,y,0,y+h);
  colors.forEach((v,i)=>grad.addColorStop(i/(colors.length-1),v));
  g.fillStyle=grad;g.fillRect(0,y,g.canvas.width,h);
}
function glow(g,x,y,w,h,tint){
  g.save();g.translate(x,y);g.scale(w,h);
  const grad=g.createRadialGradient(0,0,0,0,0,1);
  grad.addColorStop(0,tint);grad.addColorStop(1,tint.slice(0,7)+'00');
  g.fillStyle=grad;g.fillRect(-1,-1,2,2);
  g.restore();
}
function polygon(g,color,...p){
  g.beginPath();g.moveTo(p[0],p[1]);
  for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
  g.closePath();g.fillStyle=color;g.fill();
}
// Periodic, low frequency noise underneath the detailed strokes.
function mottling(g,rand,scale,opacity){
  const w=g.canvas.width,h=g.canvas.height;
  const tile=surface(w/scale,h/scale),data=tile.createImageData(w/scale,h/scale);
  for(let i=0;i<data.data.length;i+=4){
    const l=rand()*255;
    data.data.set([l,l,l,255],i);
  }
  tile.putImageData(data,0,0);
  g.save();g.globalCompositeOperation='overlay';g.globalAlpha=opacity;
  g.drawImage(tile.canvas,0,0,w,h);g.restore();
}
function pine(g,x,y,h,c,rand){
  const w=h*(.072+.102*rand());
  polygon(g,c,x-w*.09,y,x,y-h,x+w*.11,y);
  for(const sign of [-1,1]){
    for(let i=0;i<17;i++){
      const t=i/21,s=sign*w*(t+.12)*(.45+.8*rand()),b=y-h*(1-t);
      polygon(g,c,x,b,x+s*.54,b+h*.067,x+s,b+h*(.07+.082*rand()),x+s*.2,b+h*.11,x,b+h*.13);
    }
  }
}
function hills(g,rand,forest){
  wash(g,0,H,forest?['#243d50','#95a89e','#ffe5ac','#95a4a0','#617170']:
    ['#363d57','#979597','#ffd193','#dc9062','#534547']);
  for(let i=0;i<135;i++)glow(g,W*rand(),rand()*235,70+rand()*200,15+rand()*40,'#45374942');
  for(let j=0;j<3;j++){
    const c=['#838389','#556369','#31444b'][j];
    const y=x=>230+j*33+Math.sin(x*TAU*(j+5)/W+j)*27+Math.cos(x*TAU*13/W+j)*9;
    for(let x=0;x<W;x+=4){
      const row=y(x)+rand()*5;
      g.fillStyle=c;g.fillRect(x,row,4,350);
      if(j&&rand()<.52)pine(g,x,row+6,10+rand()*(j*17),c,rand);
    }
    wash(g,120,280,['#ffe0b200','#e9c39860','#ffca8650']);
  }
  for(const x of [180,1260,2170]){
    glow(g,x,179,340,185,'#ffb450b5');glow(g,x,179,165,116,'#ffedbdbe');
    glow(g,x,179,18,18,'#fff5cdff');
  }
  mottling(g,rand,64,.25);mottling(g,rand,8,.08);
}
function stone(g,x,y,width,height,rand){
  g.fillStyle='#242225';g.fillRect(x,y,width,height);
  for(let i=0;i<height-4;i+=9){
    for(let j=0;j<width-3;){
      const w=Math.min(width-j,11+rand()*15);
      const n=Math.floor(36+rand()*25);
      g.fillStyle='rgb('+n+','+(n-2)+','+(n-3)+')';
      g.fillRect(x+j,y+i,w-.9,8);
      g.fillStyle='#e7ae6a46';g.fillRect(x+j,y+i,w*.72,1);
      j+=w;
    }
  }
}
function fire(g,x,y,k,rand){
  glow(g,x,y,97*k,105*k,'#ff590481');
  for(let i=0;i<19;i++){
    const dx=x+(rand()-.5)*36*k,t=(8+rand()*rand()*60)*k;
    polygon(g,i%2?'#f68a249e':'#ffb11696',dx-4*k,y,dx-2*k,y-t*.3,dx+rand()*11*k,y-t,dx+6*k,y);
  }
  glow(g,x,y,54*k,49*k,'#ff7b08ed');glow(g,x,y,25*k,28*k,'#fff397f3');
  for(let i=0;i<29;i++){
    g.fillStyle=i%2?'#ffcd72':'#e97324';
    g.fillRect(x+(rand()-.42)*80*k,y-rand()*98*k,rand()*2.2,1.9);
  }
}
function village(g,rand){
  // A second ridge of trees beyond the damaged roofs.
  const detail=random(52);
  for(let x=0;x<W;x+=12+detail()*56){
    pine(g,x,298,66+detail()*182,detail()>.5?'#343842a8':'#30323bb4',detail);
  }
  wash(g,63,246,['#ffa86600','#eea17430','#b75d3242']);
  for(let x=55;x<W;x+=115+rand()*90){
    const y=317+rand()*25,w=40+rand()*39,h=60+rand()*85;
    g.save();g.translate(x,y);
    const tower=rand()<.21;
    const ruined=!tower&&detail()<.44;
    const a=tower?-h-91:-h;
    stone(g,-w,a,w*1.6,-a,rand);
    g.fillStyle='#1919209a';g.fillRect(-w,a,w*.7,-a);
    if(tower){
      for(let j=0;j<5;j++)stone(g,-w+j*w*.34,a-20,w*.23,21,rand);
    }else if(ruined){
      for(let j=0;j<5;j++){
        const k=x+j*13,m=-w+w*j*.32,t=12+detail()*63;
        if(j<2||j===4)stone(g,m,a-t,w*.33,t,rand);
        polygon(g,'#1f1b1b',m,a+4,m-9*Math.sin(k),a-t-18,m+5,a-t-4,m+6,a+9);
      }
      polygon(g,'#17171b',-w-19,a+35,w*.89,a-w*.88,w*.84,a-w*.74,-w-8,a+47);
      fire(g,-w*.22,a,.91,rand);
    }else{
      const peak=a-w*1.18;
      polygon(g,'#674b37',-w,a,-w*.16,peak,w*.65,a);
      polygon(g,'#211d22',-w*.16,peak,w*.57,peak+14,w+14,a+16,w*.64,a);
      for(let j=0;j<9;j++){
        const d=w*j*.09;
        polygon(g,'#392b27',-w*.16+d,peak+2*j,-w*.1+d,peak+3*j,w*.72+d*.62,a+1.6*j,w*.66+d*.65,a+2*j);
      }
      polygon(g,'#271d1a',-w-9,a+9,-w*.18,peak-8,w*.74,a+5,w*.56,a,-w*.16,peak+10,-w,a+13);
      polygon(g,'#a27146',-w-9,a+9,-w*.18,peak-8,-w*.16,peak-4);
      for(const u of [-w,-w*.15,w*.55]){
        g.fillStyle='#201a19';g.fillRect(u-4,u===-w*.15?peak:a,8,-peak);
      }
      g.fillRect(-w-4,a,w*1.63,9);g.fillRect(-w,a*.42,w*1.6,7);
      polygon(g,'#251d1c',-w,a+6,-w+9,a+5,-w*.08,a*.46,-w*.14,a*.4);
      stone(g,w*.5,peak-16,16,40,rand);
    }
    for(const u of [-.68,.17]){
      const left=w*u;
      g.fillStyle='#130f10';g.fillRect(left,a+18,16,35);
      if(rand()<.56){
        g.fillStyle='#ffb04e';g.fillRect(left+2,a+20,4,23);g.fillRect(left+9,a+20,4,23);
        glow(g,left+6,a+32,36,55,'#ff730874');
      }
    }
    if(rand()<.55){
      fire(g,w*.86,-32,.82+rand()*.45,rand);
      for(let j=0;j<13;j++){
        const radius=29+j*5;
        glow(g,w*.86+13*j+detail()*23,-88-j*17,radius*1.25,radius,'#23202949');
      }
    }
    g.restore();
  }
  for(let x=4;x<W;x+=137+rand()*94){
    const a=318+rand()*26;
    for(let i=0;i<5;i++){
      const h=14+rand()**3*108;
      stone(g,x+21*i,a-h,21,h,rand);
    }
    polygon(g,'#151616',x-11,a,x+65,a-55,x+68,a-47,x,a+7);
  }
}
function arches(g,rand,crypt){
  const span=256;
  for(let x=0;x<W;x+=span){
    stone(g,x,0,span,360,rand);
    const u=x+span/2;
    g.beginPath();g.moveTo(x+31,360);g.lineTo(x+31,204);
    g.quadraticCurveTo(x+31,144,u,crypt?119:44);
    g.quadraticCurveTo(x+225,144,x+225,204);
    g.lineTo(x+225,360);g.closePath();g.fillStyle=crypt?'#0c1016':'#182129';g.fill();
    g.lineWidth=15;g.strokeStyle='#524438';g.stroke();
    g.lineWidth=4;g.strokeStyle='#100c0a';g.stroke();
    if(!crypt){
      glow(g,u,181,135,173,'#679bd4af');
      for(const d of [-27,0,27]){
        const v=90+Math.abs(d)*1.6;
        polygon(g,'#99c8dc',u+d-9,225,u+d-9,v+18,u+d,v,u+d+9,v+18,u+d+9,225);
        g.fillStyle='#283544';g.fillRect(u+d-9,187,18,3);
      }
      polygon(g,'#b1cefd1e',u-35,135,u+25,118,u+190,332,u+82,346);
      glow(g,u,180,66,103,'#a8dcf392');
    }else{
      for(let j=0;j<3;j++)stone(g,x+54+j*12,285+j*24,137,19,rand);
      glow(g,u,303,116,181,'#6089bb48');
    }
    stone(g,x-18,6,36,340,rand);
    for(const j of [133,319,333])stone(g,x-26,j,52,15,rand);
    fire(g,x+29,227,.39,rand);
    glow(g,x+29,215,103,145,'#ff791482');
    g.fillStyle='#120f0b';g.fillRect(x+17,228,24,7);
  }
}
function woodland(g,rand,forest){
  for(let i=0;i<2;i++){
    for(let x=0;x<W;x+=forest?32+rand()*78:120+rand()*130){
      const h=forest?255+rand()*268:69+rand()*135;
      const y=301+rand()*37;
      pine(g,x,y,h,i?'#101e20':'#253c3a',rand);
      if(forest){
        for(let j=0;j<6;j++){
          g.fillStyle=j%3?'#1f2724':'#7a5830';
          g.fillRect(x-j*3,y-h,3,h);
        }
        for(let j=0;j<56;j++)glow(g,x-60+rand()*124,y-h+rand()*h*.56,34,32,
          rand()>.5?'#5c712a86':'#0e251bd6');
      }
    }
    if(!i)wash(g,64,274,['#57807611','#8da56e94','#7e905fb0']);
  }
  if(forest)for(let x=43;x<W;x+=rand()*352+103){
    polygon(g,'#ffe79228',x,0,x+rand()*91,0,x-159,326,x-244,337);
    glow(g,x-113,168,126,213,'#ffee9941');
  }
}
function skyline(theme,rand){
  const g=surface(W,H),indoor=theme==='chapel'||theme==='catacomb';
  if(indoor)arches(g,rand,theme==='catacomb');
  else{
    hills(g,rand,theme==='forest');
    if(theme==='village')village(g,rand);
    else woodland(g,rand,theme==='forest');
  }
  const shade=indoor?'#292328':theme==='forest'?'#21312b':'#342e2a';
  wash(g,269,138,[shade+'00',shade+'d0',shade,shade]);
  g.fillStyle=shade;g.fillRect(0,405,W,107);
  for(let i=0;i<350;i++)glow(g,rand()*W,rand()*80+278,20+rand()*110,9+rand()*24,
    i%2?'#a4937822':'#24202455');
  mottling(g,rand,16,.22);mottling(g,rand,4,.2);
  // Blur once instead of paying for a panorama pass on every camera frame.
  // Cross-fade a narrow overlap before wrapping the view through north.
  const seam=192,period=W-seam,join=surface(seam,H);
  join.drawImage(g.canvas,-period,0);
  const mask=join.createLinearGradient(0,0,seam,0);
  mask.addColorStop(0,'#fff');mask.addColorStop(1,'#ffffff00');
  join.globalCompositeOperation='destination-in';join.fillStyle=mask;join.fillRect(0,0,seam,H);
  g.drawImage(join.canvas,0,0);
  const out=surface(period,H);
  out.filter='blur(2.6px)';
  for(const x of [-period,0,period])out.drawImage(g.canvas,0,0,period,H,x,0,period,H);
  out.filter='none';
  out.globalCompositeOperation='destination-in';
  wash(out,0,H,['#fff','#fff','#fff','#fff','#fff','#ffffffc4','#ffffff00','#ffffff00']);
  return out.canvas;
}

// A repeatable patch of material, projected in world coordinates. Painted
// objects and walls are never baked into the ground under a player's feet.
function ground(theme,rand){
  const n=512,g=surface(n,n),forest=theme==='forest'||theme==='field';
  const floor=theme==='chapel'||theme==='catacomb';
  g.fillStyle=forest?'#504937':floor?'#282628':'#473b31';g.fillRect(0,0,n,n);
  if(!forest){
    const rows=floor?7:19,cols=floor?5:12,w=n/cols,h=n/rows;
    for(let i=0;i<rows;i++)for(let j=0;j<cols;j++){
      const left=w*(j+i%2*.5),y=h*i,cut=rand()*4+2,base=(floor?61:65)+rand()*36;
      const color=v=>'rgb('+v+','+(v-(floor?0:8))+','+(v-(floor?-2:16))+')';
      const brush=g.createLinearGradient(0,y,0,y+h);
      brush.addColorStop(0,color(base+29));brush.addColorStop(.15,color(base+7));
      brush.addColorStop(.83,color(base));brush.addColorStop(1,color(base-20));
      for(const x of left+w>n?[left,left-n]:[left]){
        polygon(g,brush,x+2,y+cut,x+cut,y+2,x+w-cut,y+1,x+w-1,y+cut,x+w-2,y+h-cut,x+w-cut,y+h-1,x+cut,y+h-2,x+1,y+h-cut);
        if(!floor)glow(g,x+w/2,y+h/2,w,h,'#7b664e62');
      }
    }
  }
  for(let i=0;i<(floor?80:420);i++){
    const x=rand()*n,y=rand()*n;
    glow(g,x,y,10+rand()*49,10+rand()*38,floor?'#19192126':rand()>.42?'#72634879':'#26281961');
    if(!floor&&rand()<(forest?.95:.33))for(let j=0;j<32;j++){
      const a=x+(rand()-.5)*53,b=y+(rand()-.5)*43,d=(rand()-.5)*12;
      polygon(g,j%4?(forest?'#555627ae':'#3e421f97'):'#ad9b4e8a',a,b,a+d,b-2-rand()*12,a+3,b);
    }
  }
  for(let i=0;i<(floor?950:6500);i++){
    const x=rand()*n,y=rand()*n,w=rand()**4*(floor?3:7)+.4;
    g.fillStyle='#160f08ac';g.fillRect(x,y,w,w*.65);
    g.fillStyle=rand()<.4?'#d8b27f89':'#877b69a1';g.fillRect(x,y-w*.22,w,w*.48);
  }
  for(const size of [64,16,4,2])mottling(g,rand,size,.43);
  return g.canvas;
}

export function landscape(theme){
  const rand=random(105);
  return {sky:skyline(theme,rand),floor:ground(theme,rand)};
}

// Lightweight first frame for a new camera or a browser without workers.
export function underpaint(theme){
  const sky=surface(16,64),floor=surface(8,8);
  const color=theme==='forest'?'#3c4d39':theme==='village'?'#86553e':'#41424a';
  wash(sky,0,64,['#474853',color,'#a49476','#493930','#45383500','#45383500']);
  wash(floor,0,8,['#413a35','#584939','#413a35']);
  return {sky:sky.canvas,floor:floor.canvas};
}
