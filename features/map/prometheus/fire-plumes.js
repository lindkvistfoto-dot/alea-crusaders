// World-space emitters. Ribbons use a curved centre line with a camera-facing cross section.
// Each path is evaluated in seconds so still frames and scrubbing remain reproducible.
export function plumes(r){
 const {sin,cos,min,max,sqrt,hypot,exp,PI}=Math,tau=2*PI;
 let seed=684792;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const vertices=new Float32Array(12*78000);
 const ranges=r.spec.ranges,group=s=>ranges.filter(x=>x[0].startsWith(s));
 const base=group('Column')[0][1],hair=group('lock').filter(x=>!x[0].includes('.strand'));
 const emitters=[];
 function emit(at,kind,width,length,heat,lean=0){
   emitters.push({at,kind,width,length,heat,lean,phase:rand()*tau,speed:rand()*.28+.64,noise:rand()*4.21})
 }
 for(let i=0;i<62;i++){
   let at=base+Math.floor(i*60/62)+60*(1+(rand()*5|0));
   emit(at,0,.063+rand()*.083,.213+rand()*.324,.62+rand()*.33,(i/62)*tau);
 }
 for(let i=0;i<60;i++){
   let at=base+60*Math.floor(5+rand()*49)+Math.floor(rand()*60);
   emit(at,1,.038+rand()*.054,.18+rand()*.257,.55+rand()*.57,(at-base)%60*tau/60);
 }
 for(let [name,s,n] of hair){
   for(let j=0;j<7;j++){
     let u=11+Math.floor(rand()*36);emit(s+18*u+Math.floor(rand()*18),2,.024+rand()*.055,.09+rand()*.176,.64+rand()*.46,u/47)
   }
 }
 for(let i=0;i<34;i++){
   const crown=group('Crown')[0];emit(crown[1]+(2+Math.floor(10*rand()))*92+Math.floor(92*rand()),3,.056+rand()*.058,.147+rand()*.239,.67+rand()*.38);
 }
 let arms=[],hands=[];
 for(let i=0;i<r.spec.skin;i++){
   let x=Math.abs(r.V[17*i]),z=r.V[17*i+2];
   if(x>.145&&z>1.012&&z<1.53)arms.push(i);
   if(z<.986)hands.push(i);
 }
 for(let i=0;i<66;i++)emit(arms[Math.floor(rand()*arms.length)],4,.03+rand()*.022,.088+rand()*.14,.49+rand()*.29);
 for(let i=0;i<48;i++)emit(hands[Math.floor(rand()*hands.length)],5,.011+rand()*.028,.052+rand()*.12,.59+rand()*.38);
 const motes=Array.from({length:1050},(_,i)=>({e:emitters[Math.floor(rand()*emitters.length)],a:rand()*tau,x:rand(),y:rand(),z:rand(),s:rand(),h:rand(),t:rand(),i}));
 // Samples of previous joint positions give rising flames and sparks measurable inertia.
 const curves=new Map();
 function sample(id,t){
    const len=r.clips[id].len;
    if(id===6||id===7)t=max(0,min(len,t));else t=(t+2*len)%len;
    const u=t*20,f=Math.floor(u);
    function frame(j){
       const key=1000*id+j;
       if(!curves.has(key))curves.set(key,new Float32Array(r.pose(id,j/20).world.flat()));
       return curves.get(key)
    }
    return {a:frame(f),b:frame(f+1),t:u-f}
 }
 for(let e of emitters)e.bone=3*(r.V[17*e.at+9]|0);
 let ptr=0;
 function vertex(x,y,z,lr,h,power,gold,sd,id,scroll){
    let j=ptr;vertices[j]=x;vertices[j+1]=y;vertices[j+2]=z;
    vertices[j+3]=lr;vertices[j+4]=h;vertices[j+5]=0;
    vertices[j+6]=power;vertices[j+7]=gold;vertices[j+8]=0;
    vertices[j+9]=sd;vertices[j+10]=id;vertices[j+11]=scroll;ptr+=12;
 }
 function quad(x,y,z,lx,ly,lz,X,Y,Z,LX,LY,LZ,u,U,power,gold,seed,tag,speed){
   vertex(x-lx,y-ly,z-lz,-1,u,power,gold,seed,tag,speed);
   vertex(x+lx,y+ly,z+lz,1,u,power,gold,seed,tag,speed);
   vertex(X-LX,Y-LY,Z-LZ,-1,U,power,gold,seed,tag,speed);
   vertices.copyWithin(ptr,ptr-12,ptr);ptr+=12;
   vertices.copyWithin(ptr,ptr-36,ptr-24);ptr+=12;
   vertex(X+LX,Y+LY,Z+LZ,1,U,power,gold,seed,tag,speed);
 }
 function populate(p,v,t,st,az,el){
   ptr=0;
   if(st[10]||!st[11])return 0;
   const a=az*PI/180,b=el*PI/180,rx=-cos(a),ry=sin(a),vx=ry*cos(b),vy=-rx*cos(b),vz=sin(b);
   const ux=-ry*vz,uy=rx*vz,uz=cos(b);
   const root=p.world[0][0],life=p.scale,sz=st[2],pulse=st[4],shock=st[5],shield=st[6],birth=st[7],present=max(0,min(1,(life-.002)*5));
   const now=sample(p.id,p.t),past=[];
   for(let j=0;j<=16;j++)past.push(sample(p.id,p.t-j*.05));
   const previous=(j,k)=>{let b=past[j];return b.a[k]+(b.b[k]-b.a[k])*b.t-now.a[k]-(now.b[k]-now.a[k])*now.t};
   const dragAt=(lag,k)=>{const a=min(15,lag|0);return previous(a,k)+(previous(a+1,k)-previous(a,k))*(lag-a)};
   const fromAbove=1-.5*max(0,(vz-.63)/.37);
   const phase=2*PI*p.t/r.clips[p.id].len,drag=p.id===2?sin(phase):0;
   for(let iEmitter=0;iEmitter<emitters.length;iEmitter+=st[9]<.6?3:st[9]<.9?2:1){
      const e=emitters[iEmitter];
      let j=e.at*9,x=v[j],y=v[j+1],z=v[j+2],ang=e.lean;
      const k=e.kind,c=e.phase,stream=e.speed;
      let speed=stream*t,flow=sin(c+speed*8.83),vel=cos(c*1.49-speed*5.14);
      let length=e.length*(1+.18*flow+.18*vel)*life*sz;
      let w=e.width*life*(.77+.22*sz)*(.92+.146*cos(8.*speed+c));
      let dx=0,dy=0,dz=1,spin=.016;
      let power=e.heat*present*min(1.2,sz+.06);
      if(k<2){
         let h=k?.33:.14;
         dx=sin(ang)*.395+cos(ang)*h;dy=-cos(ang)*.395+sin(ang)*h;
         spin=k?.032:.044;power*=k?.83:.79;
         if(k===0){length*=1+.51*birth;power*=1+.28*birth}
      }else if(k===2){
         let dir=(x-p.q.h.v[0])/(.11*life);
         dx=Math.sign(dir)*(.47+ang*.23);dy=-.47;dz=.88;
         spin=.023;
      }else if(k===3){
         dx=.38*cos(c)+.21*vel;dy=.48*sin(c)-.33;dz=.99;spin=.035;
      }else{
         dx=.27*v[j+3];dy=.295*v[j+4];dz=.88;
         let boost=(x>root?pulse:.31*pulse)+.64*shield;
         dy+=1.36*boost;length*=1+boost*.68;
         if(k===5)power*=1+.37*boost;
      }
      dx+=drag*.64+.17*flow;dy+=.21*vel;
      if(k===0){power*=.54;length*=.898;z=max(.001*life,z-.044*life);dx*=.75;dy*=.75}
      if(k===1){power*=.74;dx*=.84;dy*=.84}
      if(k===2){power*=.614;length*=.84;dy*=.66}
      if(k===3){power*=.214;length*=.87;w*=.87;dx*=1.24}
      if(k===4||k===5){power*=k===5?.61:.646;length*=.84}
      power*=fromAbove*(1-.26*pulse);
      if(life<.84){let s=(life*3.11-r.V[e.at*17+2]-.1);power*=min(1,max(0,s*4.4))}
      let m=10,px=x,py=y,pz=z,wx=rx*w*.69,wy=ry*w*.69,wz=0;
      const inertia=(k<2?.82:.4)*min(1,life*1.6);
      const bend=(k===2?.106:k===1?.066:.035)*life;
      const spinSide=sin(c*7.9);
      let force=(k===4||k===5)?.106:.22;
      const motion=force*(.88+.21*vel);
      for(let i=1;i<=m;i++){
         let u=i/m,phi=u*6.92-speed*9.94+c,amp=spin*life*(.3+.85*u)*sz;
         let X=x+dx*u*length+amp*sin(phi)+.02*life*u*sin(.8*t+z*2);
         let Y=y+dy*u*length+amp*cos(phi*.82+.31*c);
         let Z=z+length*u*dz;
         X+=bend*u*u*sin(c+speed*2.7)*spinSide;
         Y+=bend*u*u*cos(c-speed*3.13)*spinSide;
         let lag=motion*u*20;
         X+=inertia*dragAt(lag,e.bone);Y+=inertia*dragAt(lag,e.bone+1);Z+=inertia*dragAt(lag,e.bone+2);
         Z=max(.001*life,Z);
         let l=w*(.54+.42*sin(PI*u)+.146*cos(phi*1.81))*(1-.53*u*u);
         let xx=rx*l,yy=ry*l,zz=0;
         if(vz>.42){
            let h=(X-px)*rx+(Y-py)*ry, j=(X-px)*ux+(Y-py)*uy+(Z-pz)*uz;
            let turn=-Math.atan2(h,j);
            xx=l*(rx*cos(turn)+ux*sin(turn));yy=l*(ry*cos(turn)+uy*sin(turn));zz=l*uz*sin(turn)
         }
         quad(px,py,pz,wx,wy,wz,X,Y,Z,xx,yy,zz,(i-1)/m,u,power,.35,e.noise,0,.54*stream);
         px=X;py=Y;pz=Z;wx=xx;wy=yy;wz=zz;
      }
   }
   // Helical currents emerge from the hem, wrap the taper and merge into the waist.
   for(let i=0;i<16;i++){
      let m=54,px,py,pz,wx,wy,wz;
      const c=i*2.399963,span=.66+.47*(1+sin(c*3))*.5,s0=.58+.23*cos(i*4.29),height=sz*span;
      for(let a=0;a<=m;a++){
        let f=a/m,phi=c+3.46*f-t*s0+.178*sin(9.4*f-t*4.17+c);
        let z=.013+f*height,j=Math.min(68.99,z*70/1.621);
        let slot=(phi*tau**-1*60%60+60)%60;
        let s=Math.floor(slot),h=Math.floor(j),b=(base+s+h*60)*9;
        let n=s===59?b-59*9:b+9,u=slot-s,k=j-h;
        let extra=life*(.045+.032*Math.sin(6*f+c)+.018*Math.cos(phi*3+t*2))*Math.sin(PI*f);
        let x=(1-k)*((1-u)*v[b]+u*v[n])+k*((1-u)*v[b+540]+u*v[n+540])+extra*cos(phi);
        let y=(1-k)*((1-u)*v[b+1]+u*v[n+1])+k*((1-u)*v[b+541]+u*v[n+541])+extra*sin(phi);
        let Z=(1-k)*v[b+2]+k*v[b+542]+life*.026*sin(phi*1.91+t*2+c);
        let w=life*(.016+.026*(.5+.5*cos(c*3)))*(.62+.37*sin(PI*f)+.18*sin(14*f+c-t*4.31));
        let xx=w*rx,yy=w*ry,zz=0;
        if(a>0){
           let dx=x-px,dy=y-py,dz=Z-pz,s=vz*dy-vy*dz,d=vx*dz-vz*dx,e=vy*dx-vx*dy,l=w/max(.004,hypot(s,d,e));
           xx=s*l;yy=d*l;zz=e*l;
           quad(px,py,pz,wx,wy,wz,x,y,Z,xx,yy,zz,(a-1)/m,f,(.48+.23*cos(c))*fromAbove*present*min(1,sz),.76,c,1,.273)
        }
        px=x;py=y;pz=Z;wx=xx;wy=yy;wz=zz
      }
   }
   if(st[8]>0)for(let im=0;im<motes.length;im+=st[9]<.6?5:st[9]<.9?3:1){
      const q=motes[im];
      let {a,x,y,z,s,h,i}=q;
      let age=(q.t+t*(.493+.995*q.h))%1,k=q.e.at*9;
      let X=v[k],Y=v[k+1],Z=v[k+2];
      let d=age*(.075+.49*x),spin=a+age*1.43+.146*sin(q.t*21.+age*13);
      let l=life;
      let lag=age*(11.7-5*q.h);
      const pos=q.e.bone;
      X+=dragAt(lag,pos);Y+=dragAt(lag,pos+1);Z+=dragAt(lag,pos+2);
      let light=present*st[8]*(.37+1.48*q.s);
      if(i<234){
         l=1;X=root+dragAt(lag,0);Y=0;Z=.009;d=.24+.67*x*x+age*.094;light*=.65;
      }
      if(i>=234&&i<306){
         X=p.q.D033.v[0]+dragAt(lag,3*r.names.D033);Y=p.q.D033.v[1]+dragAt(lag,3*r.names.D033+1);Z=p.q.D033.v[2]+dragAt(lag,3*r.names.D033+2);
         Y+=.44*age*pulse;d*=.77;light*=1+pulse*.36;
      }
      X+=l*(cos(spin)*d+drag*age*.47+age*age*.147*shock);
      Y+=l*(sin(spin)*d-.125*age);Z+=l*(age*(.24+.417*z)+age*age*.312);
      if(p.id===6||p.id===7){
         let birth=p.id===6,progress=birth?p.t:3-p.t;
         let wave=max(0,min(1,progress*.834)),k=min(1,wave*8.6)*(1-wave*wave);
         let spin=a+4.4*progress+(y-.5)*.8,distance=.113+.53*x;
         let up=(.055+z**2*1.45)*(1-wave*.82);
         X+=(cos(spin)*distance-X)*k;Y+=(sin(spin)*distance-Y)*k;
         Z+=(up-Z)*k;l=max(k,l);light=max(light,st[8]*k*(.6+x));
      }
      let w=(.00165+.0061*s*s)*l;
      if(i%11===0)w*=1.96;
      const a1=w*(.86+1.73*q.y),cross=w*.47*cos(a+5*age);
      let dx=ux*a1+rx*cross,dy=uy*a1+ry*cross,dz=uz*a1;
      light*=min(1,age*7)*(1-age*age)*(.788+.297*sin(t*16+z*12+i));
      quad(X-dx,Y-dy,Z-dz,rx*w,ry*w,0,X+dx,Y+dy,Z+dz,rx*w,ry*w,0,0,1,light,y,q.a,2,0);
      if(i%5===0){
        let size=w*4.87;
        quad(X-ux*size,Y-uy*size,Z-uz*size,rx*size,ry*size,0,X+ux*size,Y+uy*size,Z+uz*size,rx*size,ry*size,0,0,1,light*.24,y,q.a,3,0);
      }
   }
   // A pool of embers, independent of the shrinking mesh, precedes the silhouette.
   if((p.id===6||p.id===7)&&life<.845){
      let progress=p.id===6?p.t:3-p.t;
      let envelope=min(1,progress*3.3)*min(1,max(0,(.845-life)*2.6));
      for(let i=0;i<57;i++){
         let h=i*2.399963,phi=h-2.8*t,length=(.32+.37*life)*(.834+.448*sin(h*3.5+5.88*t))*sz;
         let rad=(.179+.098*sin(i*.578))*(.46+envelope*.63),X=rad*cos(phi),Y=rad*sin(phi),Z=.005;
         let m=9,w=sz*.063;
         for(let j=1;j<=m;j++){
            let u=j/m,angle=phi+1.53*u+.183*sin(u*8.-t*9.+h);
            let d=rad*(1.-.63*u)+.033*sin(u*5.7+h-t*5.36);
            let x=d*cos(angle),y=d*sin(angle),z=.005+length*u;
            let g=.088*sz*(1.-.51*u);
            quad(X,Y,Z,rx*w,ry*w,0,x,y,z,rx*g,ry*g,0,(j-1)/m,u,.385*envelope*fromAbove,.05,h,0,.373);
            X=x;Y=y;Z=z;w=g;
         }
      }
   }
   // Impulse at the forward hand. The hot fan has a finite reach and no game logic.
   if(p.id===3&&p.t>1.085&&p.t<1.967){
      let f=(p.t-1.085)/.882,h=Math.sin(PI*f),launch=Math.min(1,f*3.72);
      let k=r.names.D033*3,q=sample(3,min(p.t,1.387));
      let origin=[0,1,2].map(j=>q.a[k+j]+(q.b[k+j]-q.a[k+j])*q.t);
      for(let i=0;i<29;i++){
         let c=i*2.4,radius=.146+.073*sin(i*19),m=18;
         let width=(.043+.027*sin(c))*h*sz;
         let X=origin[0],Y=origin[1]-.096,Z=origin[2],w=width;
         for(let j=1;j<=m;j++){
            let u=j/m,phi=c+6.6*u-13*f+.44*sin(22*u-23*f+c),l=(.766+.231*sin(c*8.15)+.09*cos(c+24*f))*launch*min(sz,1.17);
            let x=origin[0]+radius*sin(phi)*u-.22*u*l;
            let y=origin[1]-.083+u*l*.94;
            let z=origin[2]+.03*u+.121*u*u+radius*cos(phi)*u;
            let g=width*(.43+.87*sin(PI*u)+.2*sin(c+12*u-18*f));
            let part=min(1,max(0,(u-.78*f*f+.11)*6));
            quad(X,Y,Z,ux*w,uy*w,uz*w,x,y,z,ux*g,uy*g,uz*g,(j-1)/m,u,.352*h*part,.27,c,1,.83);
            X=x;Y=y;Z=z;w=g
         }
      }
   }
   if(ptr>vertices.length)throw Error('Effect buffer capacity');
   return ptr/12
 }
 return {vertices,populate}
}
