import { CanvasSource, Sprite, Texture } from 'pixi.js';

const gold='#ffbf40', white='#f8faff', ink='#09111e';
const font='Inter, "Segoe UI", Arial, sans-serif';

// The two small sprites sit above View3D on the same captured canvas. Keep
// their backing stores between frames, even when the score changes on a cut.
function layer(stage, label) {
  const source=new CanvasSource({width:1,height:1,resolution:1,transparent:true});
  const texture=new Texture({source,dynamic:true});
  const sprite=new Sprite({texture,label,eventMode:'none'});
  stage.addChild(sprite);
  return (x,y,w,h,density,paint)=>{
    source.resize(Math.ceil(w*density),Math.ceil(h*density),1);
    sprite.scale.set(1/density);
    sprite.position.set(x,y);
    const c=source.context2D;
    c.clearRect(0,0,source.pixelWidth,source.pixelHeight);
    c.save();
    c.scale(density,density);
    c.textBaseline='middle';
    paint(c);
    c.restore();
    source.update();
  };
}

function text(c,value,x,y,size,align='left',color=white,tracking=0,maxWidth=Infinity) {
  c.font='800 '+size+'px '+font;
  c.letterSpacing=tracking*size+'px';
  c.textAlign=align;
  c.fillStyle=color;
  const width=c.measureText(value).width;
  c.fillText(value,x,y+.055*size,Math.min(width+1,maxWidth));
  return width;
}

// Reuse the artwork in the page header without loading any external images.
function emblem(id) {
  const symbol=document.getElementById(id);
  const {width,height}=symbol.viewBox.baseVal;
  const paths=Array.from(symbol.querySelectorAll('path'),path=>({
    shape:new Path2D(path.getAttribute('d')),
    fill:path.getAttribute('fill'),stroke:Number(path.getAttribute('stroke-width')),
  }));
  return (c,x,y,w,color)=>{
    c.save();
    c.translate(x-w/2,y-w*height/(2*width));
    c.scale(w/width,w/width);
    for(const {shape,fill,stroke} of paths) {
      if(stroke) {
        c.strokeStyle=color;
        c.lineWidth=stroke;
        c.stroke(shape);
      }
      if(fill!=='none'){
        c.fillStyle=fill==='currentColor'?color:fill;
        c.fill(shape);
      }
    }
    c.restore();
  };
}

function scoreboard(c,em,density,icons,state) {
  const {home,away,inning,outs,occupied,count,label,pitcher,batter}=state;
  const row=2.05*em, bar=1.635*em, left=11.35*em, w=left+1+5.95*em;
  const tab=2.8*em, score=2.37*em, h=2*row+bar;
  c.translate(em,em);
  c.beginPath();
  c.roundRect(0,0,w,h,.3*em);
  c.save();
  c.shadowColor='#020d203f';
  c.shadowBlur=.55*em*density;
  c.shadowOffsetY=.26*em*density;
  c.fillStyle='#0b1528f7';
  c.fill();
  c.restore();
  c.clip();
  c.fillStyle='#92203e';
  c.fillRect(0,0,tab,row);
  c.fillStyle=gold;
  c.fillRect(0,row,tab,row);
  c.fillStyle='#ffffff0b';
  c.fillRect(left-score,0,score,2*row);
  c.fillStyle='#ffffff24';
  c.fillRect(left,0,1,2*row);
  c.fillRect(0,row-1,w,1);
  for(const [i,name,value] of [[0,'FALCONS',away],[1,'BATS',home]]) {
    const y=row*(i+.5);
    icons[i](c,tab/2,y,1.88*em,i?'#0e1b31':white);
    text(c,name,3.38*em,y,em,'left',white,.04);
    text(c,String(value),left-score/2,y,1.38*em,'center',white,0,score-.18*em);
  }

  const x=left+1+.72*em, bx=w-1.72*em;
  c.fillStyle=gold;
  c.beginPath();
  c.moveTo(x,.72*em);
  c.lineTo(x+.82*em,.72*em);
  c.lineTo(x+.41*em,1.37*em);
  c.fill();
  text(c,String(inning),x+1.07*em,row/2,1.09*em);
  text(c,count,x,1.5*row,em);
  c.shadowColor='#ffc34655';
  for(let i=0;i<3;i++) {
    c.save();
    c.translate(bx+(i-1)*.63*em,(i===1 ? .59 : 1.23)*em);
    c.rotate(Math.PI/4);
    if(i===2 && occupied) c.shadowBlur=.4*em*density;
    c.fillStyle=i===2 && occupied?gold:'#52637b';
    c.fillRect(-.305*em,-.305*em,.61*em,.61*em);
    c.restore();
  }
  for(let i=0;i<2;i++) {
    c.shadowBlur=i<outs ? .4*em*density : 0;
    c.fillStyle=i<outs?gold:'#51627a';
    c.beginPath();
    c.arc(bx+(i-.5)*.865*em,1.5*row,.2875*em,0,2*Math.PI);
    c.fill();
  }
  c.shadowBlur=0;
  c.fillStyle=label?gold:'#16253b';
  c.fillRect(0,2*row,w,bar);
  const y=2*row+bar/2, size=.69*em, pad=1.05*size;
  if(label) {
    text(c,label,w/2,y,size,'center',ink,.13,w-2*pad);
  } else {
    const half=w/2-pad-size*.4;
    const prefix=text(c,'P',pad,y,size,'left',gold,.04)+size*.55;
    text(c,pitcher.toUpperCase(),pad+prefix,y,size,'left',white,.04,half-prefix);
    const role='SLAG', name=batter.toUpperCase();
    const tag=c.measureText(role).width+size*.55;
    const length=Math.min(half-tag,c.measureText(name).width);
    text(c,role,w-pad-length-tag,y,size,'left',gold,.04);
    text(c,name,w-pad,y,size,'right',white,.04,length);
  }
}

const scoreKeys=['home','away','inning','outs','occupied','count','label','pitcher','batter'];
export function broadcast(stage) {
  const score=layer(stage,'Score'), mark=layer(stage,'DiamondView');
  const icons=[emblem('falcon'),emblem('bat')], brand=emblem('brand');
  let previous;
  return state=>{
    const {width,height,resolution=1,fullscreen}=state;
    const small=window.innerWidth<=600;
    const wide=window.innerHeight<=540 && window.innerWidth>window.innerHeight;
    const density=Math.max(2,resolution);
    const em=wide?9:small?10:Math.max(12,Math.min(20,.0115*width));
    const layout=!previous || previous.width!==width || previous.height!==height ||
      previous.fullscreen!==fullscreen || previous.density!==density ||
      previous.small!==small || previous.wide!==wide;
    if(!layout && scoreKeys.every(key=>previous[key]===state[key])) return;
    previous={...state,density,small,wide};

    const y=height*(wide ? .04 : small ? .03 : .05);
    score(width*(small ? .03 : .024)-em,y-em,19.3*em+1,7.9*em,density,
      c=>scoreboard(c,em,density,icons,state));
    if(!layout) return;
    const size=fullscreen?10:wide?9:small?8:11;
    const name=fullscreen || wide || small?'SIMULERING':'KARLSKOGA';
    const logo=(small || wide?9:11)*2.55;
    const w=logo+9*size+22;
    mark(width*(small ? .97 : .975)-w+8,height*(small ? .03 : .05)-8,w,logo+16,density,c=>{
      c.shadowColor='#0008';
      c.shadowBlur=4*density;
      c.shadowOffsetY=density;
      const length=text(c,name,w-8,8+logo/2,size,'right','#fffc',.13);
      if(width*.94-17.3*em>length+logo+10) {
        brand(c,w-8-length-logo*.755,8+logo/2,logo,'#fffc');
      }
    });
  };
}
