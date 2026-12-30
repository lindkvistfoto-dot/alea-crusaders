// Common driver. Coordinates in metres, Z up. Matrices row major.
export function sharedRig(spec,V,F,gpuOnly=false){
 const {bones:B,skin,morph}=spec,{PI,sin,cos,min,max,hypot,sqrt,exp,abs}=Math;
 const tau=PI*2,clamp=x=>max(0,min(1,x)),S=(x,a,b)=>{let u=clamp((x-a)/(b-a));return u*u*(3-2*u)},arc=(x,a,b,c,d)=>S(x,a,b)*(1-S(x,c,d)),mix=(a,b,u)=>a+(b-a)*u;
 const names=Object.fromEntries(B.map((b,i)=>[b.key,i]));
 const sum=(a,b,k=1)=>a.map((v,i)=>v+k*b[i]),diff=(a,b)=>sum(a,b,-1),times=(v,k)=>v.map(x=>x*k);
 const norm=v=>times(v,1/max(1e-10,hypot(...v))),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
 const I=[1,0,0,0,1,0,0,0,1],X=[1,0,0],Y=[0,1,0],Z=[0,0,1];
 const mv=(r,[x,y,z])=>[r[0]*x+r[1]*y+r[2]*z,r[3]*x+r[4]*y+r[5]*z,r[6]*x+r[7]*y+r[8]*z];
 const transpose=r=>[r[0],r[3],r[6],r[1],r[4],r[7],r[2],r[5],r[8]];
 const mul=(a,b)=>{let r=[];for(let i=0;i<9;i+=3)for(let j=0;j<3;j++)r.push(a[i]*b[j]+a[i+1]*b[j+3]+a[i+2]*b[j+6]);return r};
 const rot=(z=0,x=0,y=0)=>{
    let a=cos(z),b=sin(z),c=cos(x),d=sin(x),e=cos(y),f=sin(y);
    return [a*e-b*d*f,-b*c,a*f+b*d*e,b*e+a*d*f,a*c,b*f-a*d*e,-c*f,d,c*e]
 };
 const orient=(dir,side)=>{const z=times(norm(dir),-1),y=norm(cross(z,side)),x=cross(y,z);return transpose([...x,...y,...z])};
 const mkeys=Object.keys(morph);
 const palette=new Float32Array(12*B.length),vertex=gpuOnly?null:new Float32Array(V.length/17*9),face=gpuOnly?null:new Float32Array(skin*3);
 const idle={id:0,name:'Vila',len:5};
 const clips=[idle,{id:1,name:'Blick och hand',len:4},{id:2,name:'Förflyttning',len:4},{id:3,name:'Anfall',len:3},{id:4,name:'Försvar',len:3},{id:5,name:'Träff',len:2.5},{id:6,name:'Frammaning',len:3},{id:7,name:'Upplösning',len:3}];
 if(vertex)for(let i=0,j=0;i<V.length;i+=17,j+=9){vertex[j+6]=V[i+6];vertex[j+7]=V[i+7];vertex[j+8]=V[i+8]}
 const local=B.map(({parent,origin})=>parent<0?origin:diff(origin,B[parent].origin));
 // The Pixi consumer copies the palette and weights synchronously. Keep
 // scratch space per actor. Bitmap/export callers retain independent poses.
 const scratch=gpuOnly?{world:B.map(()=>[0,0,0]),W:B.map(()=>new Array(9)),q:{}}:null;
 if(scratch)for(const [key,i] of Object.entries(names))scratch.q[key]={v:scratch.world[i],m:scratch.W[i]};
 function pose(id,t,params={}){
    const c=clips[id],f=clamp(t/c.len),phase=tau*f,limb=params.gesture??1;
    const g=(i,a,b,h,e)=>i===id?arc(t,a,b,h,e)*limb:0;
    const reach=g(1,.54,1.98,2.54,3.8),scan=g(1,.09,.75,1,2.011),palm=g(1,1.04,1.94,2.66,3.33);
    const turn=g(2,.13,.86,1.67,2.27)-g(2,2.26,2.71,3.37,3.98);
    const glide=g(2,.39,1.88,2.26,3.94);
    const wind=g(3,.09,.72,.93,1.329),strike=g(3,.948,1.354,1.526,2.691),snap=g(3,1.115,1.36,1.4,1.638),recover=g(3,1.47,1.92,2.01,2.946);
    // The palms start to cross, but open just before the blade arrives.
    // The existing impact then drives the face, spine and trailing sparks.
    const attempt=params.attemptedParry&&id===5;
    const shield=attempt?arc(t,0,.45,.54,.82):
      id===0&&params.brace>0?.47*params.brace:g(4,.25,.814,1.64,2.773);
    const brace=g(4,.756,.947,1.043,1.56);
    const impact=params.breach?0:params.armoredHit?.43:1;
    const hit=impact*g(5,.472,.714,.778,1.771),pain=impact*g(5,.468,.559,.731,1.29),guard=g(5,.781,1.105,1.285,2.294);
    const arrival=g(6,.42,1.67,1.819,2.93),fall=g(7,.138,.793,.895,2.72);
    const presence=id===6?S(t,.053,2.28):id===7?1-S(t,.756,2.896):1;
    const breath=sin(phase),wave=sin(phase*2),offset=cos(phase)-1;
    const scale=.003+.997*presence;
    const drift=.016*breath+.041*scan-.098*wind+.114*strike-.115*hit+.065*guard-.13*turn;
    const fold=-.027-.023*breath-.099*reach+.181*wind-.271*strike-.103*recover-.178*shield+.221*brace+.359*hit-.231*guard+.224*arrival-.552*fall;
    const twist=.086+.058*breath-.421*reach+.437*wind-.703*strike+.144*recover+.59*turn+.237*shield-.368*hit+.274*guard+.764*arrival-.803*fall;
    const {maps,world,W,q}=scratch??{maps:[],world:[],W:[],q:{}};
    const baseOff=[.013*breath+.052*turn-.052*hit+.031*strike,-.035*wind+.053*strike-.055*brace-.117*hit+.016*offset,-.023*(1-cos(phase))-.054*wind-.058*strike-.064*shield-.09*guard-.135*fall+.03*arrival];
    function put(key,r=I,delta,absolute=false){
       const i=names[key],parent=B[i].parent;
       let u=delta?sum(local[i],delta):local[i];
       if(scratch){
          const m=W[i],v=world[i];
          if(parent<0){
             for(let j=0;j<3;j++)v[j]=u[j];
             for(let j=0;j<9;j++)m[j]=r[j];
          }else{
             const a=W[parent],b=world[parent];
             if(absolute)r=mul(transpose(a),r);
             for(let j=0;j<3;j++){
                const k=3*j;
                v[j]=b[j]+scale*(a[k]*u[0]+a[k+1]*u[1]+a[k+2]*u[2]);
                for(let h=0;h<3;h++)m[k+h]=a[k]*r[h]+a[k+1]*r[h+3]+a[k+2]*r[h+6];
             }
          }
          return;
       }
       const v=parent<0?u:sum(world[parent],mv(W[parent],u),scale);
       if(absolute)r=mul(transpose(W[parent]),r);
       const m=parent<0?r:mul(W[parent],r);
       world[i]=v;W[i]=m;maps[i]={r,v:u};q[key]={v,m};
    }
    put('root',rot(-.56*(1-presence)),[-1.34*glide,0,0]);
    for(let i=0;i<6;i++){
       let s=(i+1)/6;
       let z=(.124*breath+.17*strike-.084*wind+.224*turn-.225*guard)*sin(s*PI*1.28);
       const lateral=(.042*wave-.079*turn+.078*hit)*cos(s*PI*1.2);
       put('base'+i,rot(z,fold*(.047+.017*s),lateral),times(baseOff,[0,.13,.23,.26,.23,.15][i]))
    }
    // Distribute the bend across waist and spine, preserving the world aim.
    put('p',rot(.31*twist,.31*fold,.38*drift),null,true);
    put('t2',rot(.13*twist,.13*fold,.09*drift));put('t4',rot(.19*twist,.18*fold,.21*drift));
    put('t9',rot(.27*twist,.268*fold,.21*drift));put('r',rot(.1*twist,.109*fold,.103*drift),[0,0,.0054*breath]);
    const look=.087*breath+.037*wave+.697*scan-.153*reach+.901*turn-.171*wind-.097*strike+.193*shield-.533*hit+.148*guard+.25*arrival-.54*fall+(params.yaw||0);
    const nod=-.043+.036*breath-.082*reach-.085*wind-.102*snap-.109*shield+.336*hit-.19*guard+.14*arrival-.472*fall+(params.nod||0);
    put('neck',rot(.59*look+.41*twist,.6*nod+.4*fold,.53*drift),null,true);
    put('h',rot(look,nod,.054*wave+.086*scan-.068*reach-.122*wind+.172*hit-.106*guard+.18*fall),null,true);
    for(let i=0;i<2;i++){
       const s=i?-1:1,lead=i===0,k=String(i);
       put(i?'eyeL':'eyeR',rot(s*.063+.067*wave+.229*(g(1,.02,.28,.61,.93)-g(1,.974,1.19,1.45,1.97))+.129*turn-.105*wind+.12*hit+(params.gaze||0),.011+.032*breath+.047*reach));
       let forward=lead?.26*reach+.226*strike-.146*wind:-.112*reach-.151*strike+.167*wind;
       put('s'+k,rot(s*(forward+.12*shield),0,-s*(.042*shield+.137*hit+.14*arrival)));
       // Analytic two-link arm IK. Targets in camera-independent character space.
       let dest=[s*((lead?.13:.247)+.033*breath),(lead?.325:.123)+.034*wave,(lead?-.299:-.421)+.034*breath];
       function blend(goal,w){dest=dest.map((a,j)=>mix(a,goal[j],w))}
       blend(lead?[.146,.546,-.044]:[-.365,.037,-.29],reach);
       blend([s*.379,.142,-.312],abs(turn));
       blend(lead?[.296,-.059,.075]:[-.316,.337,.042],wind);
       blend(lead?[-.064,.592,.072+.032*snap]:[-.387,-.117,-.208],strike);
       blend(lead?[-.139,.34,.197]:[.122,.324,-.014],shield);
       blend(lead?[-.043,.247,.25]:[.079,.268,.014],brace);
       blend([s*.465,.043,-.19+.126*s],hit);
       blend(lead?[-.112,.241,-.102]:[-.26,.105,-.392],guard);
       blend([s*.504,.103,.057+.123*s],arrival);
       blend([s*.087,.161,-.379],fall);
       if(params.arms!==undefined)blend([s*.561,.022,-.075],params.arms);
       const upper=-local[names['f'+k]][2],lower=-local[names['w'+k]][2];
       const D=norm(dest),dist=min(upper+lower-.001,max(.12,hypot(...dest)));
       const goal=times(D,dist),pole=norm([s*(.74+.21*reach),-.835,-.574-.38*strike]);
       const lateral=norm(sum(pole,D,-dot(pole,D)));
       const len=(dist*dist+upper*upper-lower*lower)/(2*dist);
       const elbow=sum(times(D,len),lateral,sqrt(max(0,upper*upper-len*len)));
       const dx=diff(goal,elbow);
       const guide=norm(cross(lateral,D));
       let upperM=orient(elbow,guide),foreM=orient(dx,guide);
       put('a'+k,upperM,null,true);
       put('e'+k,orient(sum(norm(elbow),norm(dx)),guide),null,true);
       put('f'+k,foreM,null,true);
       const finger=lead?max(.19,palm,snap,.79*strike,.66*shield,arrival):max(.56*reach,.65*wind,.88*shield,arrival);
       const pronate=(lead?-.36*(1-reach)*(1-strike)*(1-wind)*(1-shield)-.49*reach-.73*strike-.642*wind:-.62*reach-.42*strike)+.88*shield-.306*hit;
       put('w'+k,rot(-s*(.18+pronate),-.216+.11*wave+.105*reach+.243*shield-.176*arrival+.13*strike,-s*(.142+.28*finger-.084*hit-.64*strike-.123*reach)));
       const grip=params.grip??clamp((lead?.285:.203)+.068*breath+.669*wind-.19*finger+.44*pain+.369*guard+.36*fall);
       for(let n=1;n<=5;n++){
          const thumb=n===1,lag=.023*sin(phase*2+n*.78+i);
          for(let j=1;j<=3;j++){
             let a=0,b=0,c=0;
             if(thumb){
                a=s*(grip*.77-finger*.35)*(j===1?1:.21);
                b=(-.42*grip+.183*finger)*(j===1?1:.16);
                c=s*(.247*grip-.29*finger)
             }else{
                let fan=(3.45-n)*(.046+.143*finger)*(1-.88*grip);
                b=j===1?fan:0;
                c=s*([0,-.196,-.152,-.071][j]+[0,.82,1.09,.616][j]*grip+(j===1?-.243*finger:0)+lag+.023*(n-3));
             }
             put('D'+i+n+j,rot(a,b,c))
          }
       }
    }
    for(let h=0;h<14;h++){
      const s=h<7?1:-1,k=h%7;
      for(let j=0;j<4;j++){
         const lag=.061+.075*j+.012*k,a=phase-.61*j-.487*k-h*.51;
         const alive=sin(a)*.093+sin(2*a+.41)*.034;
         const damp=(u)=>u<0?0:sin(10.43*u)*exp(-4.37*u);
         const envelope=sin(PI*f)**2;
         const delayed=(id===3?damp(t-1.09-lag):id===5?damp(t-.461-lag):id===4?damp(t-.63-lag):0)*envelope;
         const pull=(.251*turn-.37*hit-.181*strike+.208*wind+.288*arrival-.204*fall);
         const flex=sin(phase-.65*j-.71*k+.38*h)*.065;
         put('lock'+(s===1?0:1)+'_'+k+'_'+j,rot(.092*breath+pull*.45+delayed*.188+s*.049*cos(a),
             flex-.073*recover+.114*delayed+.142*fall,-s*(alive+.139*arrival-.166*fall+.178*delayed)))
      }
    }
    const blink=[.213,.887].reduce((z,x)=>z+arc(f,x-.068/c.len,x,x+.019/c.len,x+.131/c.len),0);
    let blinkV=clamp(blink+.69*pain+.839*fall+.91*(1-presence));
    const expression=[blinkV,blinkV,.61*wind+.73*strike+.62*shield+.52*pain,.14+.32*scan+.34*hit,.14+.26*scan+.22*hit,.26*reach+.42*strike+.46*guard,.14+.45*wind+.38*shield,.063+.148*breath**2+.48*snap+.582*hit+.263*arrival,.37*pain+.16*guard,.133*scan+.178*hit];
    return {maps,world,W,scale,expression,q,id,t}
 }
 // Shared palette for the bitmap renderer and the 3D stage. The latter
 // applies the vertex weights and facial offsets on the GPU.
 function paletteAt({world,W,scale}){
   for(let i=0;i<B.length;i++){
     const M=W[i],o=B[i].origin;
     for(let j=0;j<3;j++){
       let a=i*12+j*4,p=world[i][j];
       for(let k=0;k<3;k++){let v=M[j*3+k]*scale;palette[a+k]=v;p-=v*o[k]}
       palette[a+3]=p
     }
   }
   return palette
 }
 function skinAt(state){
   const {expression,scale}=state;
   paletteAt(state);
   for(let i=0,j=0;i<skin;i++,j+=17){face[3*i]=V[j];face[3*i+1]=V[j+1];face[3*i+2]=V[j+2]}
   for(let a=0;a<mkeys.length;a++){
      const f=expression[a]*1e-6;if(!f)continue;
      let [ids,d]=morph[mkeys[a]];
      for(let n=0;n<ids.length;n++){let j=ids[n]*3,v=d[n];face[j]+=v[0]*f;face[j+1]+=v[1]*f;face[j+2]+=v[2]*f}
   }
   for(let i=0,j=0,a=0;i<V.length;i+=17,j+=9,a++){
     const x=a<skin?face[3*a]:V[i],y=a<skin?face[3*a+1]:V[i+1],z=a<skin?face[3*a+2]:V[i+2];
     const nx=V[i+3],ny=V[i+4],nz=V[i+5];
     for(let d=0;d<3;d++){
       let xx=0,yy=0,zz=0,b=0;
       for(let p=0;p<4;p++){
          const weight=V[i+13+p];if(!weight)continue;
          const idx=V[i+9+p]*12+d*4;
          xx+=palette[idx]*weight;yy+=palette[idx+1]*weight;zz+=palette[idx+2]*weight;b+=palette[idx+3]*weight
       }
       vertex[j+d]=x*xx+y*yy+z*zz+b;vertex[j+3+d]=(nx*xx+ny*yy+nz*zz)/scale
     }
   }
   return vertex
 }
 return {pose,paletteAt,skinAt,bones:B,local,clips,vertex,indices:F,mkeys,spec,V,names}
}
