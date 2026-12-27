// Trailing juvenile common ivy. Blades have a raised midrib, three main
// lobes and two basal lobes. Positions are local to the same wall frame
// as its courses, so lowering a ruin also moves every leaf and stem.
const linear=rgb=>[16,8,0].map(shift=>((rgb>>shift&255)/255)**2.2);
const leaves=[0x273b1c,0x324924,0x425828,0x445731,0x285039,0x405e39,0x536932].map(linear);
const young=[0x637c3f,0x718639,0x7d913e,0x627b31,0x648345,0x8c843a].map(linear);
const stem=linear(0x584728),rib=linear(0x94a768);

export function ivy({at,courses,leaf,rand,dense=false,tier='max'}){
  const full=tier==='max',simple=tier==='base';
  const n=courses.length,{left,right}=courses[0];
  const pick=list=>list[Math.floor(rand()*list.length)];
  // The longest strands cling close to the joints. Wind and gravity pull
  // the newer growth away from the face and turn each pair of leaves.
  function strand(row,sign,span,offset,depth,fan=0){
    const course=courses[row];
    // Anchor inside the broken upper course before letting the stem
    // swing over the wider courses below it.
    const inset=Math.min(.071,(course.right-course.left)*.32);
    const start=course.left+inset+(course.right-course.left-2*inset)*offset;
    const origin=course.y+(row===n-1?.21:.63)*course.dy;
    const length=Math.min(origin-.07,span),twist=rand()*6.28;
    if(length<.1)return;
    const swing=(rand()-.5)*Math.min(.55,right-left)+fan;
    const spacing=full?(dense?.037:.049):simple?.095:.059;
    const count=Math.ceil(length/spacing);
    const clamp=u=>Math.max(left+.017,Math.min(right-.017,u));
    const stemX=t=>clamp(start+swing*(1-(1-t)**(1.7+.91*Math.cos(twist)))+Math.min(1,t*5)*
      (.074*Math.sin(t*6+twist)+.028*Math.sin(t*16+twist)));
    const stemV=t=>.244+.016*Math.sin(t*16+twist)+.033*Math.sin(t*Math.PI)+depth;
    let last;
    for(let i=-1;i<=count;i++){
      const t=Math.max(0,i/count),u=stemX(t),y=origin-length*t;
      const v=i<0?.035:stemV(t),thickness=.0058*(1-.68*t);
      const section=[];
      for(let j=0;j<3;j++){
        const a=j*Math.PI*2/3;
        section.push(at(u+thickness*Math.cos(a),y,sign*v+thickness*Math.sin(a)));
      }
      if(last)leaf.belt(section,last,stem,.66);
      last=section;
      if(i<0)continue;
      const dir=i%2?1:-1;
      const k=(.075+.065*rand())*(1-.46*t);
      const lengthwise=rand()*1.23+.07;
      const skew=dir*Math.sin(lengthwise),dy=Math.cos(lengthwise);
      const zBend=.34+rand()*.62,roll=rand()*.79-.395;
      const originU=u+dir*k*.22;
      const bow=(rand()-.5)*.24;
      const surface=(a,b,c,gain=1)=>{
        const x=a+bow*4*b*(1-b);
        return at(originU+(x*dy+b*skew)*k,
          y+(x*skew-b*dy)*k,
          sign*(v+k*(.20+roll*x+zBend*b-.51*b*b+c)),gain);
      };
      // The folded lamina grows out of a petiole. Three points along the
      // vein keep its curved spine raised between the two drooping margins.
      const root=surface(0,0,0,.67),hip=surface(0,.27,.078,1.14);
      const knee=surface(0,.63,.054,1.12),tip=surface(0,1,-.027,1.07);
      leaf.face([section[0],section[2],hip],stem,.9);
      const fresh=t>.76||rand()<.13,tint=pick(fresh?young:leaves);
      const gain=.62+rand()*.52+depth*2.9,lobe=rand()*(fresh?.6:1),width=.73+.43*rand();
      if(!full){
        // A folded blade with fewer points keeps both faces legible from
        // a low camera, without the separate rib and seven edge segments.
        for(const side of [-1,1]){
          const margin=surface(side*width*.43,.29,-.04,.84);
          const face=(a,b,c)=>leaf.face(side===sign?[a,b,c]:[a,c,b],tint,gain);
          face(root,hip,margin);
          if(simple)face(margin,hip,tip);
          else{
            face(margin,hip,knee);
            face(margin,knee,tip);
          }
        }
        continue;
      }
      for(const side of [-1,1]){
        // Vary the shallow sinuses independently. Young, less divided
        // leaves approach a heart shape with a short tapered point.
        const w=side*width*(.94+.14*rand()),depth=lobe*(.66+.34*rand());
        const curl=(rand()-.45)*.13;
        const edge=(x,b)=>surface(w*x,b,curl*x-.089*x,.57+.48*b+.18*rand());
        const margin=[
          edge(.17,-.115),edge(.33,-.105),edge(.411,.025),
          edge(.415-.086*depth,.161),edge(.43+.07*depth,.295),
          edge(.35-.096*depth,.483),edge(.173+.033*depth,.73)
        ];
        const face=(a,b,c,light=1)=>leaf.face(side===sign?[a,b,c]:[a,c,b],tint,gain*light);
        face(root,hip,margin[0]);
        for(let j=1;j<=4;j++)face(margin[j-1],hip,margin[j],.91+.13*rand());
        face(margin[4],hip,knee,1.03);
        face(margin[4],knee,margin[5]);
        face(margin[5],knee,margin[6],.97);
        face(margin[6],knee,tip);
      }
      // A tapering pale rib follows the bend of the blade in relief.
      const a=surface(-sign*.018,0,.009),b=surface(sign*.018,0,.009);
      const c=surface(sign*.015,.27,.088),d=surface(-sign*.015,.27,.088);
      leaf.face([a,d,c,b],rib,.53*gain);
      leaf.face([d,surface(0,.63,.062),c],rib,.68*gain);
    }
  }
  let anchored=false;
  for(const sign of [-1,1]){
    if(n<2)continue;
    if(dense&&n>4){
      // Repeated forks in the same upper joints form a loose curtain with
      // a few long pendant shoots. Let an occasional base runner turn out
      // towards the adjacent sheltered corner.
      const base=.23+rand()*.54,span=1.2+rand()*.86;
      const row=n-1-Math.floor(rand()*n*.22);
      const wind=.16*Math.sin(base*25+sign*3);
      const forks=simple?1:2;
      for(let j=-forks;j<=forks;j++){
        const k=Math.abs(j-wind*4);
        const r=Math.max(1,row-Math.floor(k*rand()*1.58));
        strand(r,sign,span*(1-.21*k)*(.61+.64*rand()),base+j*.09,
          .007+.026*rand(),.102*j+wind);
      }
      if(rand()<.74)strand(Math.floor(n*.49),sign,.8,1-base,.032,base>.5?-.32:.32);
      continue;
    }
    if(rand()<(n<=2?.83:n<=4?.69:.36)&&(n<6||sign<0||anchored))continue;
    anchored=true;
    const row=n-1-Math.floor(rand()*n*.31);
    const oblique=rand(),thick=n>3&&right-left>.89;
    const span=.33+rand()*.81;
    strand(row,sign,span,oblique,.004);
    if(thick||rand()<.24){
      strand(Math.max(0,row-1),sign,span*.65,oblique>.52?oblique-.23:oblique+.23,.017);
      if(thick&&rand()<.5)strand(row,sign,.19+rand()*.41,.16+.71*rand(),.032);
    }
    if(n>=6&&rand()>.42)strand(Math.floor(n*.43),sign,.59,1-oblique,.009);
  }
}
