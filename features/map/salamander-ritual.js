// All geometry lives inside the existing, authorised figure. Units are
// thousandths of its size, relative to the tip of the Standard pose's tail.
import {arrivalMs} from './salamander-arrival.js';

const {sin,cos,PI,round}=Math;
const tau=2*PI;
const clamp=t=>Math.max(0,Math.min(1,t));
function smooth(a,b,t){
  const u=clamp((t-a)/(b-a));
  return u*u*(3-2*u);
}
function random(n){
  const x=sin(n*131.379+32.878)*42509.76;
  return x-Math.floor(x);
}
let serial=0;
function element(parent,type,attrs){
  const node=document.createElementNS(parent.namespaceURI,type);
  for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
  parent.append(node);
  return node;
}
function radial(defs,id,colors){
  const g=element(defs,'radialGradient',{id});
  for(const [offset,color,opacity] of colors)
    element(g,'stop',{offset,'stop-color':color,'stop-opacity':opacity});
  return 'url(#'+id+')';
}
const opacity=(node,a)=>node.setAttribute('opacity',clamp(a).toFixed(3));
const point=(x,y)=>round(x)+' '+round(y)+' ';
const star=(x,y,r)=>'M'+point(x-r,y)+'l'+point(r*.79,-r*.23)+point(r*.21,-r*1.35)+point(r*.21,r*1.35)+point(r*.79,r*.23)+point(-r*.79,r*.23)+point(-r*.21,r*1.35)+point(-r*.21,-r*1.35)+'Z';

function seal(parent,hot){
  const disk=element(parent,'g',{transform:'scale(1 .52)'});
  const light=element(disk,'ellipse',{rx:665,ry:620,fill:hot});
  const ring=element(disk,'g',{fill:'none',stroke:'#ffb335','stroke-linejoin':'round'});
  const arcs=[];
  for(const [r,w,color] of [[404,26,'#ff440a99'],[404,8,'#ffef9a'],[368,4,'#ff8b18'],[294,6,'#ffd267']]){
    arcs.push(element(ring,'circle',{r,'stroke-width':w,stroke:color,transform:'rotate(-90)',pathLength:1}));
  }
  const glyphs=element(ring,'g',{'stroke-width':7,stroke:'#ffdb78'});
  let marks='';
  for(let i=0;i<24;i++){
    const a=i*tau/24;
    const p=(u,v)=>point(u*cos(a)-v*sin(a),u*sin(a)+v*cos(a));
    marks+=i%4===0?'M'+p(273,0)+'L'+p(333,-27)+p(386,0)+p(333,27)+'Z M'+p(317,0)+'L'+p(353,0):
      i%2?'M'+p(318,-12)+'L'+p(346,0)+p(318,12):'M'+p(308,0)+'L'+p(354,0);
  }
  element(glyphs,'path',{d:marks});
  element(glyphs,'path',{d:'M0 -292L253 146H-253Z M0 292L-253 -146H253Z',stroke:'#ff9a19'});
  const tip=element(ring,'g',{stroke:'none'});
  element(tip,'circle',{r:149,fill:hot});
  element(tip,'path',{d:star(0,0,45),fill:'#fffbd4'});
  const echo=element(disk,'circle',{fill:'none',stroke:'#ffda66','stroke-width':5});
  return t=>{
    const f=smooth(0,.41,t);
    const k=1-smooth(.86,1.52,t);
    opacity(light,smooth(0,.2,t)*k*(.42+.54*smooth(.28,.53,t)));
    opacity(ring,k);
    for(const a of arcs)a.setAttribute('stroke-dasharray',f+' 1');
    opacity(glyphs,smooth(.16,.42,t));
    glyphs.setAttribute('transform','rotate('+(52*f+32*t)+')');
    opacity(tip,1-smooth(.35,.47,t));
    tip.setAttribute('transform','rotate('+(360*f-90)+') translate(404 0)');
    echo.setAttribute('r',270+338*smooth(.4,1.13,t));
    opacity(echo,smooth(.4,.55,t)*(1-smooth(.55,1.05,t)));
  };
}

// A rising double helix. Split each turn at the depth plane so that flame
// wraps around the body. Cool outer sheets peel away from the core.
function vortex(back,front){
  const colors=['#ff350655','#ff5907a8','#ff9708ce','#ffed82','#fffac7a8','#ffca4ada'];
  const groups=[back,front].map(parent=>element(parent,'g',{}));
  const sheets=groups.map(group=>colors.map(fill=>element(group,'path',{fill})));
  const widths=[58,34,17,7];
  return t=>{
    const lift=smooth(.3,1.08,t),cool=smooth(.64,1.38,t);
    const heat=smooth(.3,.43,t)*(1-smooth(.77,1.24,t));
    for(const group of groups)opacity(group,heat);
    if(!heat)return;
    const paths=groups.map(()=>colors.map(()=>''));
    for(let arm=0;arm<2;arm++){
      for(let j=0;j<8;j++){
        const thread=j>=4;
        const side=arm*PI+(thread?(j-5.5)*.49:j*.076);
        const top=lift*(985-19*j+36*sin(j*3.4)),bottom=cool*1080;
        if(top<=bottom)continue;
        let outer='',inner='',plane=0;
        const flush=()=>{
          if(outer)paths[plane][thread?4+j%2:j]+='M'+outer+'L'+inner+'Z';
          outer='';inner='';
        };
        // At map scale the wisps need fewer segments than the core.
        const steps=thread?46:76;
        for(let i=0;i<=steps;i++){
          const u=i/steps,y=bottom+u*(top-bottom);
          const angle=side+11.7*t-y*.0108,dx=cos(angle),dy=sin(angle);
          const noise=sin(y*.049-t*37+side)+.39*sin(y*.106-t*60)+.24*sin(y*.163-t*110+side);
          const r=106+166*sin(PI*y/1080)+120*(1-lift)+14*noise+
            (thread?39*sin(y*.025+j*2+t*9):8*sin(j*1.6+y*.031-t*22));
          const x=r*dx+30*sin(y*.014-t*12),v=-y+r*.18*dy+9*noise;
          const width=(widths[j]??3.9)*sin(PI*u)*(.79+.33*noise+.15*sin(y*.1-t*30+j));
          const a=point(x+width*dx,v+width*dy),b=point(x-width*dx,v-width*dy);
          const next=dy>0?1:0;
          if(next!==plane){
            if(outer){outer+=a;inner=b+inner;flush();}
            plane=next;
          }
          outer+=a;inner=b+inner;
        }
        flush();
      }
    }
    sheets.forEach((plane,j)=>plane.forEach((s,i)=>s.setAttribute('d',paths[j][i])));
  };
}

function cinders(parent,seed){
  const paths=['#ff560d','#ffb737','#fff5af'].map(fill=>element(parent,'path',{fill}));
  return t=>{
    const d=['','',''];
    for(let i=0;i<78;i++){
      const n=i*7+seed,age=t-.16-random(n)*.65;
      const u=age/(.38+random(n+1)*.52);
      if(u<=0||u>=1)continue;
      const a=i*2.4+u*1.5,r=(65+310*random(n+2))*(1+.58*u);
      const h=(360+1090*random(n+3))*u*(1-.26*u);
      const x=r*cos(a)+32*sin(7*u+i),y=r*.4*sin(a)-h;
      const w=(2.8+7.5*random(n+4))*sin(PI*u)**.6;
      const dx=w*(cos(a)-sin(a)),dy=w*(1+3*random(n+5));
      d[u<.42?2:u<.74?1:0]+='M'+point(x+dx,y-dy)+'L'+point(x+w,y)+point(x-dx,y+dy)+point(x-w,y)+'Z';
    }
    paths.forEach((p,i)=>p.setAttribute('d',d[i]));
  };
}

export function ignite(pose,start,seed,strength){
  const root=pose.parentNode,size=Number(root.dataset.fireSize);
  const id='fire-arrival-'+(++serial);
  const transform='translate(0 '+(-.145*size)+') scale('+size/1000+')';
  const opts={transform,'pointer-events':'none','aria-hidden':'true',opacity:strength};
  const back=element(root,'g',{...opts,'data-summon-arrival':''});
  root.insertBefore(back,pose);
  const front=element(root,'g',opts);
  const defs=element(back,'defs',{});
  const hot=radial(defs,id+'-hot',[[0,'#ffffb3',1],[.18,'#ffbf35',.95],[.42,'#ff690b',.65],[.72,'#fa3307',.23],[1,'#ff2700',0]]);
  // A soft edge reveals the original silhouette from the tail up without
  // distorting it. Only the mask moves. The token stays clickable throughout.
  const fade=element(defs,'linearGradient',{id:id+'-edge',x1:0,y1:0,x2:0,y2:1});
  for(const [offset,alpha] of [[0,0],[.08,.46],[.16,1]])
    element(fade,'stop',{offset,'stop-color':'white','stop-opacity':alpha});
  const mask=element(defs,'mask',{id});
  const reveal=element(mask,'g',{transform});
  const cut=element(reveal,'rect',{x:-450,width:900,height:1320,fill:'url(#'+id+'-edge)'});
  const disk=seal(back,hot);
  const plume=element(back,'ellipse',{cy:-418,rx:316,ry:655,fill:hot});
  const spiral=vortex(back,front);
  const burst=element(front,'g',{});
  element(burst,'ellipse',{fill:hot,rx:325,ry:205});
  element(burst,'ellipse',{fill:hot,rx:505,ry:25});
  element(burst,'ellipse',{fill:'#fffede',rx:146,ry:4});
  const sparks=cinders(front,seed);
  pose.setAttribute('mask','url(#'+id+')');
  let living;
  function finish(){
    pose.removeAttribute('mask');
    living?.style.removeProperty('opacity');
    front.remove();back.remove();
  }
  function draw(now,layer){
    const t=(now-start)*.001;
    if(now-start>=arrivalMs){finish();return false;}
    // The atlas uses its own viewBox. Fade it in over the emerging body.
    living=layer;
    if(living)living.style.opacity=smooth(.75,1.04,t)*strength;
    const rise=smooth(.41,1.025,t);
    const y=115-1110*rise;
    cut.setAttribute('y',round(y-105));
    disk(t);spiral(t);sparks(t);
    plume.setAttribute('transform','scale(1 '+(.1+.9*smooth(.28,.92,t))+')');
    opacity(plume,.89*smooth(.28,.71,t)*(1-smooth(.75,1.26,t)));
    opacity(burst,smooth(.32,.48,t)*(1-smooth(.54,.96,t)));
    burst.setAttribute('transform','translate(0 '+round(Math.min(0,y))+')');
    return true;
  }
  return {draw,finish};
}
