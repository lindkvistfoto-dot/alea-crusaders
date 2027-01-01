import {CanvasSource, Texture} from 'pixi.js';
import {Container3D, Geometry3D, Mesh3D, PhongMaterial, Vector3, srgbToLinear} from '@pixi/3d';

const { sin, cos, PI } = Math;
const V = (x=0, y=0, z=0) => new Vector3(x,y,z);
const UP = V(0,1,0), DOWN = V(0,-1,0);
const ink = 0x101b30, gold = 0xf4b642, white = 0xfff8e6, black = 0x141820;

export function interpolate(a,b,u,out=V()) {
  return out.set(a.x+(b.x-a.x)*u, a.y+(b.y-a.y)*u, a.z+(b.z-a.z)*u);
}
function smoothstep(t,start,end) {
  const x=Math.min(1,Math.max(0,(t-start)/(end-start)));
  return x*x*(3-2*x);
}

// The authored rotations are yaw, pitch, roll (YXZ). Pixi's Euler setter
// uses XYZ and defers the update, but IK reads this rotation immediately.
function orient(node,pitch,yaw,roll=0) {
  const sx=sin(pitch/2), sy=sin(yaw/2), sz=sin(roll/2);
  const cx=cos(pitch/2), cy=cos(yaw/2), cz=cos(roll/2);
  node.quaternion.set(sx*cy*cz+cx*sy*sz, cx*sy*cz-sx*cy*sz,
                      cx*cy*sz-sx*sy*cz, cx*cy*cz+sx*sy*sz);
}

// Scope shared geometries and materials to one play so another view can be
// constructed or destroyed independently.
export function createKit(){
  return {
    meshCache:new Map(), prints:new Map(),
    cloth:new PhongMaterial({vertexColors:true,shininess:21,specularColor:0x101010}),
  };
}

// Consecutive elliptical rings, batched into one indexed mesh per rigid segment.
// Sizes are in metres, with Y up. A row is [height,width,depth,forward,side].
function form({cloth,meshCache}, parent, key, build) {
  if (!meshCache.has(key)) {
    const positions=[], normals=[], colors=[], indices=[];
    function bands(color, rows, n=10) {
      const red=srgbToLinear((color>>16&255)/255);
      const green=srgbToLinear((color>>8&255)/255);
      const blue=srgbToLinear((color&255)/255);
      rows.forEach(([y,w,d=w,z=0,x=0], j)=>{
        const start=positions.length/3;
        const [y0,w0,d0=w0,z0=0,x0=0]=rows[Math.max(0,j-1)];
        const [y1,w1,d1=w1,z1=0,x1=0]=rows[Math.min(rows.length-1,j+1)];
        for(let i=0;i<n;++i) {
          const a=2*PI*i/n, s=sin(a), c=cos(a);
          positions.push(x+w*s,y,z+d*c);
          colors.push(red,green,blue,1);
          // Cross the tangent around the ellipse with the longitudinal
          // tangent. All coincident vertices at a pole share one normal.
          const dx=x1-x0+(w1-w0)*s, dz=z1-z0+(d1-d0)*c;
          const nx=d*s*(y1-y0), ny=-d*s*dx-w*c*dz, nz=w*c*(y1-y0);
          const length=Math.hypot(nx,ny,nz);
          if(length) normals.push(nx/length,ny/length,nz/length);
          else normals.push(0,j?1:-1,0);
          if(j) {
            const h=start+i, k=start+(i+1)%n;
            // End caps collapse to a point and need just one triangle.
            if(w0||d0) indices.push(h-n,k-n,h);
            if(w||d) indices.push(k-n,k,h);
          }
        }
      });
    }
    function oval(color,x,y,z,w,h,d,n=8){
      bands(color,[-1,-.78,-.435,0,.435,.78,1].map(t=>{
        const f=Math.sqrt(1-t*t);
        return [y+h*t,f*w,f*d,z,x];
      }),n);
    }
    build(bands,oval);
    meshCache.set(key,new Geometry3D({
      positions:new Float32Array(positions), normals:new Float32Array(normals),
      colors:new Float32Array(colors), indices:new Uint16Array(indices),
    }));
  }
  return parent.addChild(new Mesh3D({geometry:meshCache.get(key),material:cloth}));
}

// Pack team names and numbers into a shared texture page so an entire
// lineup can use the same material and texture binding.
function insignia(kit,torso,back,team,number){
  if(typeof document==='undefined') return;
  const bats=team==='bats';
  const text=back?String(number ?? ''):bats?'Bats':'Falcons';
  const key=team+'-'+text;
  if(!kit.prints.has(key)){
    const slot=kit.prints.size%16;
    if(!slot){
      const canvas=document.createElement('canvas');
      canvas.width=1024; canvas.height=768;
      const g=canvas.getContext('2d');
      if(!g) return;
      const source=new CanvasSource({resource:canvas,autoGenerateMipmaps:true});
      const material=new PhongMaterial({baseColorTexture:new Texture({source}),
        alphaMode:'mask',alphaCutoff:.3,specularStrength:0});
      kit.page={g,source,material};
    }
    const {g,source,material}=kit.page;
    const col=slot%4, row=slot>>2;
    g.save();
    g.translate(col*256+128,row*192+96);
    g.textAlign='center'; g.textBaseline='middle';
    g.font=back?'900 165px Arial, sans-serif':'italic bold 102px Georgia, serif';
    g.rotate(back?0:-.12);
    g.strokeStyle=bats?'#dfa531':'#360f21';
    g.fillStyle=bats?'#101b30':'#fff6dc';
    g.lineWidth=7;
    g.strokeText(text,0,6,231); g.fillText(text,0,6,231);
    g.restore();
    source.update();

    const positions=[], normals=[], uvs=[], indices=[];
    for(let j=0;j<=4;j++) for(let i=0;i<=14;i++){
      const u=i/14, v=j/4, x=.326*(u-.5), y=.248*(v-.5);
      const w=.226+.12*y, d=.143+.068*y;
      const z=d*Math.sqrt(1-x*x/(w*w));
      positions.push(x,y,z);
      const nx=x/(w*w), nz=z/(d*d);
      const ny=-(nx*x*.12/w+nz*z*.068/d);
      const length=Math.hypot(nx,ny,nz);
      normals.push(nx/length,ny/length,nz/length);
      uvs.push((col+u)/4,(row+1-v)/4);
      const k=j*15+i;
      if(j&&i) indices.push(k-16,k-15,k-1,k-15,k,k-1);
    }
    const geometry=new Geometry3D({positions:new Float32Array(positions),
      normals:new Float32Array(normals),uvs:new Float32Array(uvs),indices:new Uint16Array(indices)});
    kit.prints.set(key,{geometry,material});
  }
  const badge=torso.addChild(new Mesh3D({...kit.prints.get(key),castShadow:false}));
  badge.position.y=.36;
  if(back) badge.rotation.y=PI;
}

// Aim a segment's local down axis from joint a to joint b.
function bone(mesh,a,b,length) {
  const d=b.clone().subtract(a);
  mesh.position.copyFrom(a);
  mesh.scale.y=d.magnitude()/length;
  mesh.quaternion.setFromUnitVectors(DOWN,d.normalize());
}

// Elbow or knee in the plane selected by the pole. Only compress the reach
// near extension, preserving a small bend and avoiding singularities.
function joint(a,b,pole,len) {
  const axis=b.clone().subtract(a), reach=axis.magnitude();
  axis.normalize();
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  return interpolate(a,b,.5).addScaledVector(pole,Math.sqrt(Math.max(.00025,len*len-reach*reach*.25)));
}

function key(t, rows){
  let i=1;
  while(i<rows.length-1 && t>rows[i][0]) i++;
  const [a,...from]=rows[i-1], [b,...to]=rows[i];
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  // Monotone cubic interpolation rounds off the delivery without overshooting
  // a planted foot or changing an authored contact time.
  const prev=rows[i-2], next=rows[i+1];
  function slope(x,y) { return x*y<=0?0:2*x*y/(x+y); }
  return from.map((v,k)=>{
    const d=(to[k]-v)/(b-a);
    const m=prev?slope(d,(v-prev[k+1])/(a-prev[0])):0;
    const n=next?slope(d,(next[k+1]-to[k])/(next[0]-b)):0;
    return v+(to[k]-v)*u*u*(3-2*u)+(b-a)*u*(1-u)*((1-u)*m-u*n);
  });
}

export function athlete({team,role,number,skin=0xc68860},kit=createKit()) {
  const root=new Container3D({label:role+'-'+number});
  const ump=role==='umpire', gear=ump||role==='catcher', batter=role==='batter';
  const helmet=batter||role==='runner', bats=team==='bats';
  const shirt=ump?black:bats?white:0x85283b;
  const cap=ump?black:bats?ink:0x681b2e;
  const pants=ump?0x56606d:bats?white:0xcdd1d6;
  const trim=bats?gold:white;
  const headKey=[cap,skin,helmet,gear].join('-');
  const torso=form(kit,root,'top'+shirt+gear+skin,(r,o)=>{
    r(shirt,[[-.04,.13,.098],[.045,.158,.115],[.066,.165,.118],[.15,.167,.118],[.21,.174,.122],
      [.35,.214,.136],[.476,.22,.134],[.525,.172,.103],[.55,.085,.081]],16);
    r(cap,[[.492,.115,.096],[.55,.095,.086],[.56,.082,.08]],12);
    r(skin,[[.505,.071],[.65,.066]]);
    if(gear) {
      r(ink,[[.09,.16,.13,.017],[.43,.234,.15,.025],[.52,.198,.107,.021]]);
      for(let y=.175;y<.475;y+=.074) o(0x29354a,0,y,.153,.17,.043,.036);
    }
  });
  if(!gear) {
    insignia(kit,torso,true,team,number);
    insignia(kit,torso,false,team,number);
  }
  const hips=form(kit,root,'hips'+pants,(r,o)=>{
    o(pants,0,-.038,-.012,.182,.123,.144,12);
    r(ink,[[0,.173,.139],[.011,.185,.146],[.061,.184,.146],[.062,.152,.113]],14);
    o(0xb7af97,0,.033,.146,.032,.019,.005);
  });
  const head=form(kit,root,'head'+headKey,(r,o)=>{
    r(skin,[[-.008,.029,.035,.045],[0,.045,.037,.044],[.025,.07,.078,.024],[.072,.083,.093,.011],
      [.132,.087,.103],[.2,.087,.096],[.237,.06,.062]],14);
    o(0x35231d,0,.135,-.045,.093,.111,.075);
    o(skin,0,.091,.101,.017,.031,.023,6);
    o(0x713b33,0,.049,.103,.03,.004,.004,6);
    for(const s of [-1,1]){
      o(skin,s*.086,.092,-.008,.016,.03,.019,6);
      o(white,s*.036,.117,.097,.016,.005,.003,6);
      o(black,s*.035,.118,.099,.009,.006,.004,6);
      o(0x482b22,s*.036,.137,.094,.026,.006,.006,6);
      if(helmet||gear) o(cap,s*.088,.108,-.013,.018,.062,.047,6);
    }
    r(cap,[[.142,.1,.116,-.008],[.2,.101,.117,-.008],[.237,.089,.098,-.01],
      [.263,.055,.064,-.015],[.269,0,0,-.012]],14);
    o(cap,0,.146,.119,.113,.011,.078,12);
    o(trim,0,.204,.107,.014,.019,.004);
    o(cap,0,.27,-.015,.013,.008,.013);
    if(gear) {
      for(let i=0;i<5;i++) o(0x697482,0,.004+.033*i,.135,.117,.005,.012);
      for(const s of [-1,1]) {
        o(black,s*.09,.077,.084,.013,.112,.069);
        o(0x637386,s*.039,.068,.142,.006,.095,.006);
      }
    }
  });
  const legs=[], arms=[];
  for(const s of [-1,1]){
    const thigh=form(kit,root,'thigh'+pants,(r)=>{
      r(pants,[[-.515,0],[-.495,.044],[-.46,.07],[-.424,.076],[-.32,.088],[-.16,.103],[-.06,.102],[-.014,.092],[.02,.08],[.041,.058],[.047,.015]]);
    });
    const calf=form(kit,root,'calf'+pants+gear,(r,o)=>{
      r(pants,[[-.469,.045],[-.439,.056],[-.418,.062],[-.408,.056],[-.386,.053],[-.31,.052],[-.19,.066],[-.11,.074],[.006,.072],[.041,.055],[.064,.041],[.076,0]]);
      if(gear&&!ump) {
        o(ink,0,-.155,.044,.08,.23,.061);
        o(0x29354a,0,0,.046,.089,.096,.073);
        for(const y of [-.132,-.273]) r(ink,[[y-.022,.078],[y+.022,.078]]);
      }
    });
    const shoe=form(kit,root,'shoe'+cap,(r,o)=>{
      r(black,[[-.081,.058,.137,.043],[-.055,.061,.14,.042],[-.006,.06,.121,.023],[.045,.049,.069,-.01],[.059,0,0]],10);
      r(trim,[[-.077,.06,.141,.04],[-.067,.062,.143,.04]]);
      o(0xadaaa3,0,-.004,.072,.041,.012,.034);
    });
    const upper=form(kit,root,'arm'+shirt,(r)=>{
      r(ink,[[-.371,0],[-.359,.036],[-.34,.05],[-.303,.054],[-.135,.061]]);
      r(shirt,[[-.233,.073],[-.12,.078],[-.032,.084],[.034,.073],[.067,.048],[.078,.008]]);
      r(trim,[[-.225,.074],[-.212,.076]]);
    });
    const fore=form(kit,root,'fore'+skin,(r)=>{
      r(skin,[[-.327,.032],[-.251,.037],[-.121,.056],[-.085,.057],[-.073,.052]]);
      r(ink,[[-.102,.058],[-.040,.060],[.01,.058],[.041,.039],[.058,0]]);
      r(ink,[[-.296,.038],[-.24,.04]]);
    });
    const glove=s===1&&!ump&&!helmet;
    const hand=form(kit,root,glove?'glove':'hand'+skin+helmet+s,(r,o)=>{
      if(glove) {
        o(0x783c21,0,0,0,.117,.141,.079);
        o(0x4c2711,0,.018,.057,.089,.114,.036);
        for(let i=0;i<4;i++) o(0xa36938,(i-1.6)*.044,.065,-.034,.028,.086,.057,8);
        o(0x8d4a19,-.09,.005,.053,.035,.093,.037);
        o(0x773b1c,.094,.035,.046,.026,.097,.038);
        o(0xba7c45,0,.11,.027,.107,.041,.045);
      } else {
        const color=helmet?white:skin;
        o(color,0,0,0,.045,.053,.05);
        o(color,-s*.031,.018,.017,.021,.036,.021);
      }
    });
    legs.push({s,thigh,calf,shoe});
    arms.push({s,upper,fore,hand});
  }
  const bat=batter?form(kit,root,'bat',(r)=>{
    r(0xd69c59,[[-.117,.021],[-.095,.021],[-.089,.013],[.12,.014],[.26,.017],[.52,.032],[.722,.033],[.734,.029],[.735,0]],12);
    r(ink,[[-.089,.014],[.129,.015]]);
    r(0x482b22,[[.4,.026],[.435,.029]]);
  }):null;

  // Local frame looks down +Z, therefore the throwing arm is on -X.
  // Targets, including ball sockets, are reconstructed from absolute time.
  // 'idle' defaults to the role's ready pose, 'stand' always has empty hands.
  function pose(kind='idle',phase=0,time=0){
    const t=Math.max(0,Math.min(1,phase));
    const breath=.009*sin(time*2.7+(Number(number)||0));
    const hitting=batter&&(kind==='idle'||kind==='swing');
    const set=role==='pitcher'&&kind==='idle';
    let hip=V(0,.923+breath,0), yaw=0, lean=.15, tilt=0;
    let foot=[V(-.22,.081,0),V(.22,.081,0)];
    let feetYaw=[-.12,.12], elbow=[V(-1,-1,-1),V(1,-1,-1)];
    let palm=[V(-.32,.88+breath,.25),V(.25,.91+breath,.35)];
    if(bat) bat.visible=hitting;

    if(hitting) {
      // Stride, rotation through contact at 60%, then finish over the left shoulder.
      const [a,y,z,xg,yg,zg,dx,dy,dz]=key(kind==='idle'?0:t,[
        [0,-1.47,.90,-.025,-.18,1.43,-.30,.49,.86,-.29],
        [.26,-1.78,.864,-.1,-.13,1.41,-.39,.24,.89,-.42],
        [.41,-1.52,.83,.03,-.21,1.37,-.31,.53,.42,-.75],
        [.50,-.92,.84,.065,-.34,1.27,-.11,-.03,.03,-1],
        [.56,-.56,.86,.077,-.41,1.19,.13,-.75,-.10,-.62],
        [.60,-.18,.88,.08,-.26,1.1,.32,-.6,-.1,0],
        [.665,.27,.895,.09,-.09,1.23,.57,-.28,.01,.95],
        [.75,.72,.90,.09,.29,1.48,.49,.8,.39,.45],
        [.90,1.21,.91,.08,.38,1.54,.21,.18,.52,-.9],
        [1,1.1,.91,.079,.32,1.53,.21,.1,.61,-.87],
      ]);
      yaw=a; hip.set(0,y+breath*(kind==='idle'?1:0),z);
      lean=.12; tilt=-.03;
      foot=[V(-.018,.081,-.30),V(.013,.081+Math.max(0,1-Math.abs(t-.264)/.132)*.117,.29+Math.min(t/.4,1)*.14)];
      feetYaw=[Math.min(-.16,-1.5+Math.max(0,t-.405)*3),-1.11];
      const grip=V(xg,yg,zg), axis=V(dx,dy,dz).normalize();
      bat.position.copyFrom(grip); bat.quaternion.setFromUnitVectors(UP,axis);
      palm=[grip.clone().addScaledVector(axis,.044),grip.clone().addScaledVector(axis,-.044)];
      elbow=[V(.18,-.46,-1),V(-.67,-.51,1)];
    } else if(kind==='pitch'||kind==='throw'||set){
      const pitching=kind==='pitch'||set;
      const p=set?0:pitching?t:t<=.7?t*(.72/.70):.72+(t-.70)*(.28/.30);
      // Hands break from the set. Reach back, cock, release and decelerate.
      const [a,h,z,forward,fx,fy,fz,rx,ry,rz,gx,gy,gz]=key(p,[
        [0,-.55,.95,0,.03,.16,.081,.075,-.12,1.34,.295,-.062,1.34,.354],
        [.28,-1.4,.99,-.076,.01,-.163,.686,.227,-.265,1.4,.028,-.26,1.4,.112],
        [.4,-1.48,.95,-.027,.1,.005,.426,.388,-.35,1.13,-.269,-.36,1.24,.354],
        [.55,-1.24,.842,.127,.10,.045,.112,.742,-.49,1.23,-.594,-.197,1.429,.86],
        [.63,-.83,.819,.211,.123,.062,.081,.85,-.596,1.725,-.316,-.148,1.372,.835],
        [.682,-.34,.864,.284,.221,.062,.081,.85,-.518,1.905,.199,-.05,1.235,.657],
        [.72,.09,.884,.318,.355,.062,.081,.85,-.337,1.83,.787,.154,1.159,.688],
        [.79,.581,.852,.478,.745,.062,.081,.85,-.178,1.04,1.267,.359,1.099,.689],
        [.88,.912,.807,.61,.981,.062,.081,.85,.247,.584,1.034,.497,1.002,.644],
        [1,.734,.845,.711,.556,.062,.081,.85,.211,.759,.95,.486,1.169,.858],
      ]);
      yaw=a; hip.set(0,h+breath*(set?1:0),z); lean=forward;
      tilt=.17*Math.exp(-Math.pow((p-.738)/.09,2));
      const kick=Math.min(1,Math.max(0,(p-.684)/.20));
      foot=[V(-.061,.081+.565*kick,-.103-.033*kick),V(fx,fy,fz)];
      if(!pitching) {
        // Quick infield transfer, keeping the stride lower than on the mound.
        foot[1].y=.081+(fy-.081)*.21;
        hip.y-=Math.max(0,.92-p)*.052;
      }
      feetYaw=[-1.15,-1.31+1.35*Math.min(1,Math.max(0,(p-.3)/.31))];
      palm=[V(rx,ry,rz),V(gx,gy,gz)];
      elbow=[V(-1.1,-.86+.92*smoothstep(p,.44,.60),
        .51-1.05*smoothstep(p,.62,.75)),V(.69,-.8,-1)];
      // Decelerate after the release, returning the drive foot to the ground.
      const recover=smoothstep(t,.87,1);
      lean+=recover*(.18-lean);
      yaw+=recover*(.18-yaw);
      interpolate(hip,V(0,.935,.75),recover,hip);
      interpolate(foot[0],V(-.2,.081,.63),recover,foot[0]);
      feetYaw[0]+=recover*1.14;
      interpolate(palm[0],V(-.25,.84,.99),recover,palm[0]);
      interpolate(palm[1],V(.28,.92,1.04),recover,palm[1]);
    } else if(kind==='run') {
      const cycle=t*2*PI;
      hip.set(0,.895-.043*cos(2*cycle),0);
      lean=.33; yaw=.235*cos(cycle);
      for(let i=0;i<2;++i){
        const s=i*2-1;
        const drive=s*cos(cycle), lift=Math.max(0,s*sin(cycle));
        foot[i]=V(.115*s,.081+.395*lift+.093*drive*drive,.458*drive-.22*lift-.063);
        feetYaw[i]=.02*s;
        palm[i]=V(.224*s,1.22-.235*drive,.339-.321*drive);
        elbow[i]=V(.28*s,-.5,-1);
      }
    } else if(kind==='crouch'||(kind==='idle'&&gear)) {
      hip.set(0,(ump ? .656:.425)+breath,-.177);
      lean=ump ? .67:.29;
      foot=[V(-.266,.081,.023),V(.266,.081,.023)];
      feetYaw=[-.56,.56];
      palm=ump?[V(-.298,.653,.23),V(.298,.653,.23)]:[V(-.164,.415,-.33),V(.018,.697+breath,.418)];
    } else if(kind==='field'||kind==='catch'){
      const u=sin(t*PI), low=kind==='field';
      hip.y-=(low ? .415:.074)*u;
      lean+=u*(low ? .737:.048);
      foot[0].x-=.11*u; foot[1].x+=.11*u;
      // In this play both receiving fielders plant their right foot on the bag.
      if(!low) foot[0].y+=.092*Math.min(1,3*u);
      interpolate(palm[0],low?V(-.081,.294,.666):V(-.128,1.117,.315),u,palm[0]);
      interpolate(palm[1],low?V(.006,.11,.709):V(.122,1.30,.69),u,palm[1]);
      if(t>.5) {
        const f=(t-.5)*2;
        interpolate(palm[0],V(-.12,1.34,.295),f,palm[0]); interpolate(palm[1],V(-.062,1.34,.354),f,palm[1]);
        yaw=-.55*f;
      }
    }
    torso.position.copyFrom(hip);
    orient(torso,lean,yaw,tilt);
    hips.position.copyFrom(hip); hips.quaternion.setFromAxisAngle(UP,yaw*.78);
    head.position.copyFrom(V(0,.555,.025).applyQuaternion(torso.quaternion).add(hip));
    orient(head,lean*.24,hitting?yaw*.145:yaw*.194,tilt*.5);
    legs.forEach(({s,thigh,calf,shoe},i)=>{
      const hipJoint=V(.096*s,0,0).applyQuaternion(hips.quaternion).add(hip);
      const c=cos(feetYaw[i]), sn=sin(feetYaw[i]);
      const knee=joint(hipJoint,foot[i],V(.32*s*c+sn,0,c-.32*s*sn),.446);
      bone(thigh,hipJoint,knee,.446); bone(calf,knee,foot[i],.446);
      shoe.position.copyFrom(foot[i]);
      orient(shoe,Math.min(.94,Math.max(0,(foot[i].y-.085)*2.1)),feetYaw[i]);
    });
    arms.forEach(({s,upper,fore,hand},i)=>{
      const shoulder=V(.196*s,.467,0).applyQuaternion(torso.quaternion).add(hip);
      const end=palm[i];
      if(!hitting && shoulder.distanceTo(end)>.719) {
        end.subtract(shoulder).setLength(.719).add(shoulder);
      }
      const bend=joint(shoulder,end,elbow[i],.338);
      bone(upper,shoulder,bend,.321); bone(fore,bend,end,.325);
      hand.position.copyFrom(end);
      const scoop=kind==='field' && s===1 && !helmet ? sin(PI*t) : 0;
      hand.rotation.set(.07-.35*scoop,0,PI*scoop);
    });
  }
  function point(which) {
    if(which==='bat'&&bat) {
      return bat.toGlobal(V(0,Math.sqrt(.37),0));
    }
    const hand=arms[which==='glove'?1:0].hand;
    return hand.toGlobal(which==='glove'?V(0,.014,.078):V(0,.02,.046));
  }
  pose('idle',0,0);
  return {root,pose,point};
}
