// One set of transparent textures for every visible caster. Only the transforms
// and light levels change on the existing Pixi ticker, including during flight.
const tau=2*Math.PI;
const ease=n=>{const x=Math.min(1,Math.max(0,n));return x*x*(3-2*x)};
const glyphs=[
 'M-2 2L0-2 2 2M-1 0H1M0 0V2','M0 2V-2M-2-1L0 1 2-1M-1-2H1',
 'M-1.6 2V-2L1.5 0-1.6 1M1 0L2 2','M0-2L1.8 0 0 2-1.8 0ZM0 0V2',
 'M-2 2L1-2M-1-2L2 2M-2 0H2','M0-2V2M0-2L-2 0M0-2L2 0M-1 1L0 2 1 1',
 'M-2-2L0 0-2 2M2-2L0 0 2 2M0-2V2','M-1.6-2V2L1.5 0-1.6-2M1.5-2V2',
 'M-2 1L0-2 2 1M-2 1H2M0 0V2','M-2-1L0 1 2-1M-2 1L0-1 2 1M0-2V2',
 'M-2 2L0 0 2 2M0 0L-1.5-1 0-2 1.5-1Z','M-2-1L0-2 2-1 0 1-2-1M0 1V2'
];
const sheets=new Map(),urls=new Map();
export function sigilCanvas(name){
 const draw=textures();
 if(!Object.hasOwn(draw,name))return;
 if(!sheets.has(name))sheets.set(name,draw[name]());
 return sheets.get(name);
}
export function sigilImage(name){
 if(!urls.has(name))urls.set(name,sigilCanvas(name).toDataURL());
 return urls.get(name);
}
// Paint each layer at most once. Preparing a 3D ring must not synchronously
// generate six PNGs for the separate SVG presentation.
const texture=paint=>()=>{
 const c=document.createElement('canvas');
 c.width=c.height=512;
 const p=c.getContext('2d',{willReadFrequently:true});
 p.translate(256,256);p.scale(4,4);
 p.lineCap=p.lineJoin='round';
 function halo(x,y,r,color,intensity=1){
  const g=p.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(.36,color+'80');g.addColorStop(1,color+'00');
  p.save();p.globalAlpha=intensity;p.fillStyle=g;p.fillRect(x-r,y-r,2*r,2*r);p.restore();
 }
 function arc(r,ink,width,a=0,b=tau){
  p.beginPath();p.arc(0,0,r,a,b);p.strokeStyle=ink;p.lineWidth=width;p.stroke();
 }
 function path(d,ink,width,fill){
  const shape=new Path2D(d);
  if(fill){p.fillStyle=fill;p.fill(shape)}
  p.strokeStyle=ink;p.lineWidth=width;p.stroke(shape);
 }
 function repeat(n,f){
  p.save();for(let j=0;j<n;j++){f(j);p.rotate(tau/n)}p.restore();
 }
 paint({p,arc,path,repeat,halo});
 return c;
};
let atlas;
function textures(){
 return atlas??={
  center:texture(({arc,path,repeat,halo})=>{
   halo(0,0,60,'#075fa9',.84);
   arc(20,'#ffecbd',.46);
   repeat(6,()=>path('M-30-17.32L0-34.64 30-17.32M-30 17.32L0-34.64 30 17.32','#8be5ffd4',.52));
  }),
  wheel:texture(({p,arc,path,repeat})=>{
   arc(44,'#138eff52',17);arc(44,'#072951ce',10);
   arc(44,'#31c3ff95',7);arc(44,'#031a38ac',6.3);
   arc(48,'#b6f2ff',.51);arc(47,'#ffe7a4',.51);arc(40.9,'#ffeaba',.48);
   arc(39.8,'#89e2ff',.78);
   repeat(96,j=>{
    if(j%8)arc(49.55,'#b9eeffdc',j%2?.54:1.04,-.005,.005);
   });
   repeat(24,j=>{
    p.save();p.translate(0,-44);p.scale(1.05,1.08);
    path(glyphs[j%glyphs.length],'#ffedb9',.61);
    p.restore();p.rotate(tau/48);
    path('M0-45.4L.79-44 0-42.6-.79-44Z','#d9faff',.19,'#fff6ef');
    p.rotate(-tau/48);
   });
   repeat(6,()=>{
    path('M-3.5-48L0-55 3.5-48 0-43Z','#ffe8a5',.68,'#073669');
    path('M0-52.7L1.7-48 0-45.5-1.7-48Z','#f3ffff',.33,'#73dfff');
    arc(51,'#e6be87',.47,-1.47,-1.12);
   });
  }),
  web:texture(({arc,path,repeat,halo})=>{
   arc(34.8,'#b9f4ff',.49);arc(33.9,'#6bc5ff',.25);
   repeat(6,()=>{
    path('M-5-31L0-39 5-31 0-26Z','#fff2c7',.56,'#062c539e');
    halo(0,-34,6,'#029eff');
    path('M0-37.6L1-33 0-29.4-1-33Z','#fff4bd',.36,'#fff4d5');
    arc(37.8,'#ffdb98',1,-1.39,-1.11);
   });
  }),
  light:texture(({p,arc,path,repeat,halo})=>{
   repeat(3,()=>{
    for(let i=0;i<36;i++){
     p.globalAlpha=(1-i/36)**1.5;
     const a=-i*.028;
     arc(47,'#22b1ff95',6,a-.032,a);
     arc(47,'#fff3c9',1.8-i*.04,a-.031,a);
    }
    p.globalAlpha=1;
    halo(47,0,16,'#19aeff');halo(47,0,7,'#ffb576');
    path('M47-9L48.2-1.5 54 0 48.2 1.4 47 9 45.7 1.4 40 0 45.7-1.5Z','#fff9ec',.45,'#ffffee');
   });
  }),
  crown:texture(({arc,path,repeat,halo})=>{
   arc(44,'#ec932a36',9);arc(47.7,'#ffb34e88',4);
   arc(47.7,'#fff5b4',1.18);arc(40.9,'#ffdb77',.86);
   repeat(6,()=>{
    halo(0,-49,12,'#fc8a1b',.76);
    path('M-7-47L0-56 7-47 0-42Z','#ffdc79',.66,'#6a3308be');
    path('M0-54L2.4-48 0-43.4-2.4-48Z','#fffad4',.65,'#ffc237');
    path('M0-52L.8-48 0-44-.8-48Z','#ffffea',.35,'#ffffea');
    arc(51,'#ffd57c',.84,-1.34,-.75);
   });
  }),
  sparks:texture(({p,halo,path})=>{
   for(let j=0;j<20;j++){
    const x=(j%2?1:-1)*(20+25*((j*.618)%1)),y=31-68*((j*.374)%1);
    p.save();p.translate(x,y);const r=j%3===0?1.1:.58;p.scale(r,r);
    halo(0,0,5,'#269eff');halo(0,0,2.1,'#bcefff');
    path('M0-2.8L.59-.57 1.36 0 .59 .57 0 2.8-.59 .57-1.36 0-.59-.57Z','#f2fdff',.22,'#f2fdff');
    p.restore();
   }
  })
 };
}

export function sigilFrame(age,readyAge,still,releaseAge=0){
 const t=still?0:age,form=still?1:ease(age/.52);
 const ready=readyAge==null?0:still?1:ease(readyAge/.55);
 const release=still?0:ease(releaseAge/.32);
 const beat=still ? .78 : (.5-.5*Math.cos(t*tau/2.24))**1.55;
 return {
  size:(still?1:.4+.6*form+.042*Math.sin(Math.PI*form)+.012*beat)*(1-.96*release),
  visibility:(.45+.55*form)*(1-release**3),
  rotation:22*t+40*form+20*ready+66*release,
  pulse:Math.min(1,.24+.69*beat+.07*ready+1.5*release)*(1-release**6),
  ready,
  gold:.25+.23*beat+.51*ready,
  rise:t/2.8
 };
}

export function createSigil(art,fx,origin,make){
 const base=make('g',art,{transform:origin,'data-casting-rune':'','pointer-events':'none','aria-hidden':'true'});
 art.prepend(base);
 const disk=make('g',base,{});
 const stamp=(name,parent=disk)=>make('image',parent,{href:sigilImage(name),x:-64,y:-64,width:128,height:128});
 const center=stamp('center');
 center.setAttribute('data-casting-center','');
 const wheel=stamp('wheel'),web=stamp('web'),crown=stamp('crown'),light=stamp('light');
 const sparks=[stamp('sparks',fx),stamp('sparks',fx)];
 return frame=>{
  if(!frame){
   base.remove();
   for(const trail of sparks)trail.remove();
   return;
  }
  disk.setAttribute('transform','scale('+frame.size+' '+.79*frame.size+')');
  disk.style.opacity=frame.visibility;
  wheel.setAttribute('transform','rotate('+frame.rotation+')');
  crown.setAttribute('transform',wheel.getAttribute('transform'));
  crown.style.opacity=frame.ready;
  web.setAttribute('transform','rotate('+(-frame.rotation*.82)+')');
  center.setAttribute('transform',web.getAttribute('transform'));
  light.setAttribute('transform','rotate('+(frame.rotation*2.15)+')');
  light.style.opacity=frame.gold;
  for(let i=0;i<sparks.length;i++){
   const h=(frame.rise+i/2)%1;
   const drift=4*Math.sin(h*tau+i*Math.PI);
   sparks[i].setAttribute('transform','translate('+drift+' '+(-72*h)+') scale('+(i?-1:1)+' 1)');
   sparks[i].style.opacity=Math.sin(h*Math.PI)**1.6*frame.visibility;
  }
 };
}
