// Low plants and litter share a double-sided leaf material. All dimensions
// are in metres. Sample a field in map space before clipping to a hex so a
// patch continues around a wall and through the cracks of the next tile.
const tau=Math.PI*2;
const rgb=value=>[16,8,0].map(shift=>((value>>shift&255)/255)**2.2);
const herbs=[0x47692d,0x657635,0x57742b,0x7d8f3d,0x4b6523,0x395b24,0x52682e].map(rgb);
const fresh=[0x709b3f,0x628038,0x719240,0x859e40,0x91a951,0x769039].map(rgb);
const dry=[0xb49951,0xb8a460,0x9b803d,0xaa904c,0x968143].map(rgb);
const litter=[0x82421a,0x8c572d,0x653521,0xa36520,0x8c7535,0xa2762e,0x593523,0x76511f].map(rgb);
const bark=[0x392215,0x684934,0x67452b,0x6a4830].map(rgb);
const pale=rgb(0xd0a250),ink=rgb(0x291e18),copper=rgb(0xd76921);
const clamp=x=>Math.min(1,Math.max(0,x));

export function verge({cell,face,point,frame,dew,stem,lane,stone,floor,pick,rand,range,reach,flowering,cushion},tier='max'){
  const full=tier==='max',basic=tier==='base';
  const open=cell.kind==='open';
  const X=cell.x,Z=cell.z;
  const wheel=cell.q===2&&cell.r===2;
  const rootable=(x,z)=>reach(x,z)<.861&&(!open||x*x+z*z>.539**2)&&!stone(x,z);

  // The stalks fan out from scattered roots and all lean subtly downwind.
  // Pairs of edges share vertices along each curved, tapered ribbon.
  function grass(x,z,h,wind,green,density){
    const lime=pick(fresh),dark=pick(herbs),straw=pick(dry);
    const count=Math.floor((6+rand()*5+7*density)*(full?1:basic?.46:.76));
    for(let i=0;i<count;i++){
      const angle=wind+i*2.39996+rand()*.65;
      const f=range(.035,.57)*Math.min(.123,h);
      const rx=x+Math.cos(angle)*f,rz=z+Math.sin(angle)*f;
      if(reach(rx,rz)>.865||open&&rx*rx+rz*rz<.531**2)continue;
      const at=frame(rx,floor(rx,rz),rz,angle),s=Math.sin(wind-angle),c=Math.cos(wind-angle);
      const bend=h*range(.26,1.07),rise=h*range(.54,1.15),w=range(.0023,.0059)*(full?1:basic?1.85:1.26);
      const drift=h*range(.09,.37);
      const a=at(0,-.014,-w,.13),b=at(0,-.014,w,.14);
      const tip=at(bend+c*drift,rise-.35*bend,s*drift,1.44);
      const tint=rand()>green?straw:rand()<.28?lime:dark;
      if(basic){
        face([a,b,tip],tint,range(.54,1.22));
        continue;
      }
      const u=bend*.23+c*drift*.29,v=s*drift*.29;
      const d=at(u,rise*.55,v-w*.71,.71),e=at(u,rise*.55,v+w*.71,.92);
      const ribbon=[a,b,d,e];
      if(full&&(rise>.083||bend>rise*.88)){
        const m=bend*.66+c*drift*.71,n=s*drift*.71;
        ribbon.push(at(m,.92*rise-.18*bend,n-w*.4,1.06),at(m,.92*rise-.18*bend,n+w*.4,1.24));
      }
      ribbon.push(tip);
      face(ribbon,tint,range(.54,1.22),true);
      if(rand()<.013)dew(tip);
    }
    if(rand()<(1-green)*.18){
      const at=frame(x,floor(x,z),z,wind+rand()-.5),u=h*.31;
      stem(at(0,-.013,0),at(u,h*1.16,0),.0014,herbs[2]);
      for(let i=0;i<8;i++){
        const ax=u+i*.002,ay=h*1.15+.005*i,s=i%2===0?1:-1;
        face([at(ax,ay,0,.49),at(ax+.007,ay+.012,s*.007),at(ax+.004,ay+.017,s*.002,1.17)],straw);
      }
    }
  }

  // A low rosette can spread over a sunken stone while its roots stay
  // between the flags. The raised centre vein catches light from one side.
  function weed(x,y,z,h){
    const color=pick(herbs);
    for(let i=0;i<9;i++){
      const at=frame(x,y,z,i*2.39996+rand()*.42),l=h*range(.43,.92),w=.22*l;
      const u=l*(.3+.067*i),v=h*range(.24,.57);
      const base=at(0,-.004,0,.26),mid=at(u*.63,v,0,1.25),tip=at(u,v*(1.12-.09*i),0,.81);
      for(const sign of [-1,1]){
        const a=at(u*.41,v*.77,w*.83*sign,.56),b=at(u*.79,v*.9,w*sign,.89);
        face([mid,base,a,b,tip],color,.96);
      }
      if(i===2)dew(tip);
    }
  }

  // Small tortoiseshell resting on a flower head. A rare detail for the
  // ground-level camera, with wings that fold up on either side of the body.
  function butterfly(at){
    stem(at(-.011,0,0),at(.012,.002,0),.0019,ink);
    for(const s of [-1,1]){
      const root=at(0,.001,0),front=at(.019,.019,s*.021),back=at(-.014,.011,s*.016);
      const shoulder=at(.002,.016,s*.022),hinge=at(-.006,.002,0);
      face([root,at(.008,.003,0),front,shoulder,back,hinge],ink);
      face([root,at(.008,.005,s*.001),at(.016,.018,s*.017),at(.002,.015,s*.018)],copper);
      face([root,at(.001,.014,s*.016),at(-.01,.011,s*.013),hinge],copper);
      face([at(.009,.015,s*.013),at(.013,.015,s*.013),at(.011,.013,s*.01)],pale);
    }
  }

  // A folded blade with a petiole and irregular lobes. On a bank the leaf
  // follows the gradient from its stem to its tip, even over shallow ruts.
  function fallen(x,z){
    const yaw=rand()*tau,c=Math.cos(yaw),s=Math.sin(yaw),length=range(.057,.126);
    const hue=pick(litter),roll=range(-.17,.17),curl=range(.02,.18);
    const w=length*range(.19,.35);
    const at=(u,v,lift,gain)=>{
      const a=x+c*u-s*v,b=z+s*u+c*v;
      return point(a,floor(a,b)+.003+lift+v*roll,b,gain);
    };
    const base=at(-length*.38,0,0,.54),middle=at(0,0,.004,.96),tip=at(length*.5,0,length*curl,1.22);
    face([base,at(-length*.69,0,.003,1),at(-length*.37,.002,.001,.89)],pale,.48);
    for(const sign of [-1,1]){
      const a=at(-length*.29,w*sign*.74,.003,.71),b=at(-length*.07,w*sign,.006,.93);
      const d=at(length*.18,w*sign*.72,.004,1.16);
      face([middle,base,a,b,d,tip],hue,range(.67,1.04));
    }
  }
  function twig(x,z){
    const angle=rand()*tau,length=range(.105,.235),width=range(.004,.008);
    const c=Math.cos(angle),s=Math.sin(angle),hue=pick(bark);
    const at=(u,v,h=0)=>{
      const a=x+c*u-s*v,b=z+s*u+c*v;
      return point(a,floor(a,b)+width*.72+h,b);
    };
    const r=at(-length*.5,0),a=at(-length*.12,.008,.004),b=at(length*.23,0,.002);
    stem(r,a,width,hue,.63);
    stem(a,b,width*.75,hue);
    stem(b,at(length*.5,.014),width*.56,hue,.76);
    stem(a,at(.026,.068,.011),width*.43,hue);
    stem(b,at(.044,-.035,.004),.002,pale,.61);
  }

  let wings=rand()<(open?.13:.04);
  const attempts=(open?860:490)*(full?1:basic?.23:.59);
  for(let i=0;i<attempts;i++){
    const x=range(-.865,.865),z=range(-1,1);
    if(!rootable(x,z))continue;
    const a=X+x,b=Z+z,distance=lane(x,z);
    const bank=clamp((distance-.61)*.52);
    const wave=Math.sin(3.21*a-2.33*b+1.4*Math.cos(a*2.5+b));
    const cloud=.43+.28*wave+.19*Math.cos(b*5.7+a*3.1)+.14*Math.sin(a*13.9-b*6.4);
    const density=clamp(cloud*1.72+.38*bank-.43);
    const weather=clamp(.65+.27*Math.cos(2.23*a+2.81*b)+.16*wave);
    const wind=.47+.48*Math.sin(a*2.68-b*1.54);
    const rim=reach(x,z);
    const room=rim<.76&&(!open||x*x+z*z>.65**2);
    if(!basic&&room&&rand()<.094){
      if(rand()<.16)twig(x,z);
      else fallen(x,z);
    }
    // Wear at the foot of a walker fades into the seedbank. Warp this
    // transition along the slope so high grass never outlines the grid.
    const worn=open?clamp((Math.hypot(x,z)-.48-.08*Math.cos(8*a-3*b)-.052*wave)/.36):1;
    if(rand()>((.12+.86*bank)*density+.032)*(.22+.78*worn))continue;
    const y=floor(x,z),front=wheel&&z>-.35;
    const scale=(open?.119:front?.075:.22)*(.5+.71*density)*(.52+.48*bank);
    const h=range(.57,1.04)*scale*(.29+.71*worn);
    grass(x,z,h,wind,.63+.35*weather,density);
    if(!room||basic)continue;
    if(rand()<.072)cushion(x,y,z,range(.031,.076));
    if(rand()<.098)weed(x,y,z,Math.min(.11,h*1.09));
    if(bank>.38&&h>.052&&rand()<.033){
      const head=flowering(x,y,z,h);
      if(wings){butterfly(head);wings=false;}
    }
  }
}
