// Feed the original 36.2 poses into the same depth and shadow buffers as
// Astrid. Only the mesh changes between quality levels. Metres, Z up.
import {graveRig} from './grave-rig.js';
import {widths} from './quality.js';
const {min,max,sin,cos}=Math;
const unit=x=>min(1,max(0,x));
const smooth=x=>(x=unit(x),x*x*(3-2*x));
export const palette=[
 [185,170,146],[230,216,179],[88,82,80],[255,166,67],[80,67,61],
 [24,19,21],[59,63,70],[153,131,102],[158,112,61]
];

export async function loadGrave(ceiling){
  const res=await fetch(new URL('./gravgast-39.bin',import.meta.url));
  if(!res.ok)throw Error('Missing Gravgast');
  return graveModel(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),ceiling);
}

function readModel(bytes,ceiling,gpu){
  const data=new DataView(bytes);
  let cursor=0;
  function word(){const n=data.getUint32(cursor,true);cursor+=4;return n;}
  if(word()!==0x3902||!widths.includes(ceiling))throw Error('Gravgast format');
  const length=word(),spec=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,cursor,length)));
  cursor+=length;
  if(spec.bones.length!==144||spec.chains.length!==4)throw Error('Gravgast joints');
  const models=[];
  for(const width of widths){
    const count=word(),total=word();
    if(count>65535||!count||total%3||cursor+15*count+2*total>bytes.byteLength)throw Error('Gravgast geometry');
    if(width>ceiling||gpu&&width!==ceiling){cursor+=15*count+2*total;continue;}
    const v=new Float32Array(count*12),faces=new Uint16Array(total),points=gpu?null:new Float32Array(count*6);
    for(let d=0;d<12;d++)for(let i=0;i<count;i++){
      let x;
      if(d<3){x=data.getInt16(cursor,true)/12000;cursor+=2;}
      else if(d<6)x=data.getInt8(cursor++)/127;
      else x=data.getUint8(cursor++)/([7,8,11].includes(d)?255:1);
      if((d===9||d===10)&&x>=144||d===6&&x>=palette.length)throw Error('Gravgast vertex');
      v[i*12+d]=x;
    }
    for(let i=0,p=0;i<total;i++){
      p=(p+data.getUint16(cursor,true))&65535;cursor+=2;
      if(p>=count)throw Error('Gravgast face');
      faces[i]=p;
    }
    models.push({v,faces,points});
  }
  if(cursor!==bytes.byteLength)throw Error('Gravgast size');
  return {spec,models};
}

// The board and lens both use the same full mesh. Do not construct the
// smaller software meshes or any projection scratch buffers in this path.
export function gravePacket(bytes){
  const {spec,models}=readModel(bytes,560,true);
  const {v,faces}=models.at(-1),n=v.length/12;
  const positions=new Float32Array(3*n),normals=new Float32Array(3*n);
  const colors=new Float32Array(4*n),joints=new Uint8Array(4*n),weights=new Float32Array(4*n);
  for(let i=0,k=0;i<n;i++,k+=12){
    const tag=v[k+6],shade=v[k+7]*(.81+v[k+8]*.32);
    for(let d=0;d<3;d++){
      positions[3*i+d]=v[k+d];normals[3*i+d]=v[k+3+d];
      colors[4*i+d]=(palette[tag][d]/255)**2.2*(tag===3?4.7:shade);
    }
    colors[4*i+3]=1;
    joints[4*i]=v[k+9];joints[4*i+1]=v[k+10];
    weights[4*i]=v[k+11];weights[4*i+1]=1-v[k+11];
  }
  return {spec,geometry:{positions,normals,colors,joints,weights,indices:faces}};
}

export function graveModel(bytes,ceiling=560){
  const {spec,models}=readModel(bytes,ceiling,false);
  const rig=graveRig(spec);
  const transforms=new Float32Array(144*12);
  function project(model,p,sign,y,ca,sa,n,span,shade,cover,D,flash){
    const {v,points:pt}=model,scale=n/span,T=transforms;
    const glow=p.id===15?1-smooth((p.t-2.6)/1.2):.89+.11*sin(5*p.t);
    for(let j=0;j<144;j++){
      const a=p.axes[j],o=rig.bones[j].origin;
      T.set(a,12*j);
      for(let d=0;d<3;d++)T[j*12+9+d]=p.world[j][d]-p.scale*(a[d*3]*o[0]+a[d*3+1]*o[1]+a[d*3+2]*o[2]);
    }
    const half=n/2;
    for(let i=0,k=0;i<v.length;i+=12,k+=6){
      const x=v[i],b=v[i+1],z=v[i+2],h=v[i+3],m=v[i+4],l=v[i+5];
      const u=v[i+9]*12,w=v[i+10]*12,f=v[i+11],g=1-f;
      for(let d=0;d<3;d++){
        const s=u+3*d,t=w+3*d;
        const A=f*T[s]+g*T[t],B=f*T[s+1]+g*T[t+1],C=f*T[s+2]+g*T[t+2];
        pt[k+d]=p.scale*(A*x+B*b+C*z)+f*T[u+9+d]+g*T[w+9+d];
        pt[k+3+d]=A*h+B*m+C*l;
      }
      const a=sign*pt[k],q=y-pt[k+1],height=pt[k+2];
      const X=ca*a-sa*q,Y=sa*a+ca*q;
      pt[k]=half+scale*X;pt[k+1]=half-scale*(Y+height*.17632698);
      if(height>0){
        const sx=(D*(.5+(X+.55*height)/span))|0,sy=(D*(.5-(Y-.49*height)/span))|0;
        if(sx>0&&sy>0&&sx<D-1&&sy<D-1){
          const c=sy*D+sx;
          shade[c]=max(shade[c],height);
          cover[c]=max(cover[c],.49);cover[c-1]=max(cover[c-1],.32);
        }
      }
      const nx=sign*pt[k+3],ny=-pt[k+4],nz=pt[k+5];
      const U=ca*nx-sa*ny,V=sa*nx+ca*ny;
      const tag=v[i+6],color=palette[tag],ao=v[i+7],grain=.81+v[i+8]*.32;
      const light=max(0,-.496*U+.471*V+.73*nz),rim=max(0,.84*U+.43*V+.28*nz);
      const warm=max(0,-.79*U-.57*V+.22*nz);
      const shine=max(0,-.274*U+.167*V+.947*nz)**20*([2,7,8].includes(tag)?149:40);
      const power=(.23+.82*light+.11*nz)*ao*grain;
      const eye=tag===3?glow*1.72:tag===0?glow*max(0,1-7*(Math.abs(Math.abs(x)-.096)+Math.abs(b-.554)+Math.abs(z-2.015))):0;
      const spark=flash*max(0,1-2*(a*a+(q-.28)**2));
      pt[k+3]=color[0]*(power+.4*warm)+shine+rim*31+eye*285+spark*100;
      pt[k+4]=color[1]*(power+.23*warm)+shine+rim*53+eye*125+spark*62;
      pt[k+5]=color[2]*(power+.15*warm)+shine+rim*82+eye*24+spark*35;
    }
    return model;
  }
  return {rig,models,project};
}

// Local time only. Every melee clip reaches its authored contact when the
// existing Astrid clip reaches hers. A shield never changes the game result.
export function gravePose(rig,kind,t,incoming,defense,life,solo,weak){
  if(kind==='rise')return rig.pose(6,8.8*unit(t/3.14));
  if(solo||t===0||incoming&&kind==='down'&&t>=3.14){
    const id=weak?14:0;
    return rig.pose(id,(life?.time??0)%rig.clips[id].len);
  }
  const id=incoming?(kind==='miss'?11:defense==='shield'?8:defense==='weapon'||kind==='down'?10:9):
    kind==='down'?15:kind==='miss'||kind==='parry'?0:weak?13:12;
  if(!id)return rig.pose(0,t);
  const mark=[.9,1,1.2,1,1,1.1,0,1.1][id-8],beat=incoming||id===15?1.30:1.343;
  const stop=id===15?5.39:rig.clips[id].len;
  const clock=t<beat?mark*t/beat:mark+(stop-mark)*unit((t-beat)/(3.14-beat));
  return rig.pose(id,clock);
}
