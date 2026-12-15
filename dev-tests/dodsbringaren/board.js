import * as T from 'three';
import {actor,span} from './figures.js';
import {sat,ease,score,ground,drop,stamp,contact} from './score.js';
const {PI,cos,sin,sqrt}=Math, rad=PI/180, V=(...a)=>new T.Vector3(...a);
const width=sqrt(3), pitch=1.5, tilt=80*rad, half=width/2;
const wrap=a=>(a%6+6)%6;
const cp=(n,a,b)=>a+(b-a)*n;
export async function makeBoard(canvas,images,res=1080){
  const [stone,coin]=await Promise.all(images.map(async path=>{
    const im=new Image();im.src=path;await im.decode();return im;
  }));
  const c=canvas.getContext('2d',{alpha:false}), scene=new T.Scene();
  const gl=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
  gl.setClearColor(0,0);gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap;
  const cam=new T.OrthographicCamera(-3,3,3,-3,.12,35);
  cam.up.set(0,0,1);cam.position.set(0,-12*cos(tilt),12*sin(tilt));cam.lookAt(0,0,0);
  const pivot=new T.Group();scene.add(pivot);
  const hero=actor(pivot,true),guard=actor(pivot,false);
  hero.root.position.x=-half;guard.root.position.x=half;guard.root.rotation.z=PI;
  const hemis=new T.HemisphereLight(0xfff0e2,0x899fce,.382);
  scene.add(hemis);
  const lamp=(rgb,intensity,p)=>{
    const l=new T.DirectionalLight(rgb,intensity);l.position.set(...p);scene.add(l);return l;
  };
  const key=lamp(0xffd69a,1.26,[-4,3.8,6]);
  const rim=lamp(0x9ecfff,.641,[3,1.8,2.1]);lamp(0xffdeb7,.184,[-1,-3,3]);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-3,right:3,bottom:-3,top:3,near:1,far:16});
  key.shadow.camera.updateProjectionMatrix();key.shadow.mapSize.set(1024,1024);
  key.shadow.bias=-.00036;key.shadow.normalBias=.007;
  const floor=new T.Mesh(new T.PlaneGeometry(10,10),new T.ShadowMaterial({opacity:.424}));
  floor.receiveShadow=true;scene.add(floor);
  const spark=new T.PointLight(0xffb95a,0,2.1);scene.add(spark);
  let dir=0,px,view=9,N=0,pp,center,extent,cache=document.createElement('canvas'),edges=[],target,source;
  const vec=(x,y,z=0)=>[center+px*x,center-px*(y+z*cos(tilt)/sin(tilt))];
  function local(x,y,z=0){
    const u=dir*PI/3;return vec(x*cos(u)-y*sin(u),y*cos(u)+x*sin(u),z);
  }
  function polygon(g,pts,close=true){
    g.beginPath();for(let i=0;i<pts.length;i++)g[i?'lineTo':'moveTo'](...pts[i]);if(close)g.closePath();
  }
  function glow(g,[x,y],r,col,outer='rgba(0,0,0,0)',yScale=1){
    g.save();g.translate(x,y);g.scale(1,yScale);
    const b=g.createRadialGradient(0,0,0,0,0,r);b.addColorStop(0,col);b.addColorStop(1,outer);
    g.fillStyle=b;g.fillRect(-r,-r,r*2,r*2);g.restore();
  }
  function prepare(direction=0,zoom=9,size=res){
    if(dir===wrap(direction)&&view===zoom&&size===N)return;
    dir=wrap(direction);view=zoom;N=size;px=N/(view*width);center=N/2;pp=N/1080;
    canvas.width=canvas.height=cache.width=cache.height=N;
    const g=cache.getContext('2d');
    g.drawImage(stone,0,0,stone.width,stone.height,center-N*4.5/view,center-N*4.5/view,N*9/view,N*9/view);
    g.fillStyle='rgba(13,17,28,.26)';g.fillRect(0,0,N,N);
    glow(g,[center,center],px*3.86,'rgba(24,18,16,.45)');
    const vignette=g.createRadialGradient(center,center,N*.189,center,center,N*.68);
    vignette.addColorStop(0,'rgba(5,9,16,0)');vignette.addColorStop(.64,'rgba(5,9,14,.2)');vignette.addColorStop(1,'rgba(4,6,9,.84)');
    g.fillStyle=vignette;g.fillRect(0,0,N,N);
    pivot.rotation.z=dir*PI/3;
    const ax=half*cos(pivot.rotation.z),ay=half*sin(pivot.rotation.z);
    const points=(x,y,r=1)=>Array.from({length:6},(_,i)=>vec(x+r*sin(i*PI/3),y+r*cos(i*PI/3)));
    edges=[];target=vec(ax,ay);source=vec(-ax,-ay);
    const used=new Set();
    for(let q=-9;q<=9;q++)for(let r=-7;r<=7;r++){
      const x=ax+width*(q+r/2),y=ay+pitch*r,ps=points(x,y);
      const n=Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));
      for(let j=0;j<6;j++){
        const a=ps[j],b=ps[(j+1)%6],id=[(a[0]+b[0]).toFixed(2),(a[1]+b[1]).toFixed(2)].join(',');
        if(used.has(id))continue;
        used.add(id);
        const dd=Math.hypot((a[0]+b[0])/2-target[0],(a[1]+b[1])/2-target[1])/px;
        edges.push({a,b,d:dd,n});
        polygon(g,[a,b],false);g.lineWidth=Math.max(.56,pp*1.14);
        g.strokeStyle='rgba(227,210,177,.29)';g.stroke();
      }
    }
    for(const d of [-1,1]){
      const col=d<0?'109,222,165':'242,105,68';
      const pts=points(d*ax,d*ay,.973);
      polygon(g,pts);g.fillStyle='rgba('+col+',.081)';g.fill();
      g.strokeStyle='rgba('+col+',.91)';g.lineWidth=pp*1.88;g.shadowColor='rgb('+col+')';g.shadowBlur=pp*7;g.stroke();g.shadowBlur=0;
      for(let j=0;j<6;j++){
        const x=pts[j],u=pts[(j+1)%6],v=pts[(j+5)%6];
        polygon(g,[[cp(.135,x[0],u[0]),cp(.135,x[1],u[1])],x,[cp(.135,x[0],v[0]),cp(.135,x[1],v[1])]],false);
        g.lineWidth=pp*3;g.stroke();
      }
    }
    extent=5.96;
    const scale=Math.min(1.52,1296/(extent*px));
    gl.setSize(Math.ceil(extent*px*scale),Math.ceil(extent*px*scale),false);
    cam.left=-extent/2;cam.right=extent/2;cam.top=extent*sin(tilt)/2;cam.bottom=-cam.top;cam.updateProjectionMatrix();
  }
  function impact(t,pos,hard){
    const dt=t/(hard?.31:.237);
    if(dt<0||dt>1)return;
    c.save();c.globalCompositeOperation='lighter';
    glow(c,pos,px*(.34+dt*.19),'rgba(255,154,54,'+.69*(1-dt)**4+')');
    for(let i=0;i<(hard?13:7);i++){
      const theta=(i*2.39+dir*PI/3),life=.52+.48*sin(i*43)**2,u=dt/life;
      if(u>1)continue;
      const len=(.22+.465*cos(i*61)**2);
      const point=w=>[pos[0]+cos(theta)*len*px*w,pos[1]-sin(theta)*.87*len*px*w+px*w*w*.12];
      polygon(c,[point(1-(1-u)**2),point(1-(1-Math.max(0,u-.12))**2)],false);
      c.strokeStyle=hard?'#ffcd79':'#ff9640';c.lineWidth=(1-u)*px*.032;c.globalAlpha=1-u;c.stroke();
    }
    c.restore();
  }
  function scuff(time,x,y,dx,dy){
    if(time<0||time>.47)return;
    for(let j=0;j<12;j++){
      const v=time*2.08,d=Math.sin(j*157)*.186,step=(1-(1-v)**3)*(.57+.36*sin(j*77));
      const p=local(x+dx*step+d*v,y+dy*step+v*.214*cos(j*20));
      glow(c,p,px*(.062+.144*v),'rgba(193,153,100,'+.31*(1-v)+')');
    }
  }
  function seal(t,edgesOnly=false){
    if(t<drop)return;
    const u=sat((t-drop)/(stamp-drop)),dt=t-stamp;
    const kick=dt>=0?Math.abs(sin(dt*32))*Math.exp(-dt*17):0;
    const z=1-u*u;
    const w=px*(1.185+z*.87+kick*.069);
    const x=target[0],y=target[1]-px*(z*.67+kick*.16);
    if(!edgesOnly)glow(c,target,px*(.891+z*.32),'rgba(0,0,0,'+(.87-.46*z)+')');
    if(edgesOnly&&dt>=0&&dt<.59){
      c.save();c.lineCap='round';c.globalCompositeOperation='lighter';
      for(const {a,b,d} of edges){
        if(d>3.32)continue;
        const u=(dt-.112*(d-.866))/.245;
        if(u<0||u>1)continue;
        const strength=(1-u)**1.42*(1-.169*d);
        const end=sat(u*6+.08);
        c.strokeStyle='rgba(255,178,81,'+strength+')';c.lineWidth=px*.04*strength+pp;
        c.shadowBlur=8*pp;c.shadowColor='#ea8c3d';
        const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        polygon(c,[a.map((n,i)=>cp(end,mid[i],n)),b.map((n,i)=>cp(end,mid[i],n))],false);c.stroke();
      }
      c.restore();
    }
    if(edgesOnly)return;
    c.save();c.translate(x,y);c.rotate(-.43*z+kick*.07);c.globalAlpha=sat(u*4);
    c.scale(1,1-z*.25);c.shadowBlur=pp*11;c.shadowOffsetY=px*.069;c.shadowColor='#0c0604';
    c.drawImage(coin,-w/2,-w/2,w,w);c.restore();
  }
  function bladeAt(t,k,take){
    const v=score(t,k,take).g,[x,y,z,a,e]=v;
    return h=>local(x-half+cos(a)*cos(e)*span*h,y+sin(a)*cos(e)*span*h,z+sin(e)*span*h);
  }
  function streak(t,k,take){
    const end=k==='block'||k==='bind'?contact:1.134,at=Math.min(t,end);
    if(t<.645||t>end+.094)return;
    c.save();c.globalCompositeOperation='lighter';
    let prev=bladeAt(at-.094,k,take);
    for(let i=1;i<=9;i++){
      const now=bladeAt(at-.094+i*.094/9,k,take);
      const l=.82-.38*i/9;
      polygon(c,[prev(l),prev(1),now(1),now(l)]);
      c.fillStyle='rgba(255,190,101,'+(.202*(i/9)**1.44*(1-(t-at)/.094))+')';c.fill();
      polygon(c,[prev(.985),now(.985)],false);
      c.strokeStyle='rgba(255,222,162,'+(.42*(i/9)*(1-(t-at)/.094))+')';c.lineWidth=.016*px;c.stroke();
      prev=now;
    }
    c.restore();
  }
  function draw(t,k,take='B'){
    const {a,g,ag,af,b,bg,bs,bf}=score(t,k,take);
    hero.pose(a,g,ag,af);guard.pose(b,bg,bs,bf);
    const block=k==='block'||k==='bind',dt=t-(block?contact:.961),down=k==='down';
    const contactP=block?[.293,.158,1.385]:[.783,-.019,1.286];
    spark.position.set(...contactP).applyAxisAngle(V(0,0,1),dir*PI/3);
    spark.intensity=dt<0||k==='miss'?0:1.65*Math.exp(-dt*27);
    key.intensity=.67+.03*sin(t*13);
    gl.render(scene,cam);
    c.drawImage(cache,0,0);
    for(const d of [-1,1]){
      const p=d<0?a:b;
      glow(c,local(d*(half-p[0]),-d*p[1]),px*.748,'rgba(0,0,0,.8)','rgba(0,0,0,0)',.77);
      for(const foot of (d<0?af:bf))glow(c,local(d*(half-foot[0]),-d*foot[1]),px*.27,'rgba(0,0,0,.89)');
    }
    scuff(t-.635,-.292,.19,-.371,.077);
    if(down){scuff(t-1.11,.6,-.19,-.461,-.163);scuff(t-ground,1.371,.18,.4,.295)}
    streak(t,k,take);
    if(down)seal(t,true);
    const w=px*extent;c.drawImage(gl.domElement,center-w/2,center-w/2,w,w);
    if(k!=='miss')impact(dt,local(...contactP),block);
    if(down)seal(t);
  }
  prepare();draw(0,'block');
  return {draw,prepare,hero,guard,cam,gl,pivot};
}
