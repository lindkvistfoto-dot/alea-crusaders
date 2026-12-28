import {duelDistance,swordDefences} from '../features/map/prometheus/sword-defence.js';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {afterAll,beforeAll,expect,it,vi} from 'vitest';
import {createAstrid86} from '../features/map/prometheus/pixi-motion.js';
import {guardFactory} from '../features/map/prometheus/pixi-guard.js';
import {readyForm,swordForms} from '../features/map/prometheus/sword-forms.js';

const data=gunzipSync(readFileSync('features/map/prometheus/astrid-86-film.bin'));
const hero=createAstrid86(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
let factory,guard;
beforeAll(async()=>{
  vi.stubGlobal('fetch',async url=>new Response(readFileSync(url)));
  try{
    factory=await guardFactory(undefined,{fps:30});
    guard=factory.create();
  }finally{vi.unstubAllGlobals();}
});
afterAll(()=>{hero.destroy();factory?.destroy();});

const point=(m,j,[x,y,z])=>[0,1,2].map(r=>{
  const i=16*j+r;
  return m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12];
});
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const params=(motion,motionTime,bound=false)=>({motion,motionTime,bound,kind:'miss',life:{time:2},t:0});
function guardPose(p){
  guard.pose({kit:'right-same-dual',...p});
  return guard.skeleton.inverseBindMatrices.slice();
}

// Use the two shipped rigs and their normal rendering entrypoints. These
// are bind-space landmarks on each mesh, independent of the motion code.
const rigs=[
  {name:'Astrid 86',feet:[50,54,63,64],boss:m=>point(m,72,[.515,.995,.163]),
    sample(id,t,bound){hero.react({kit:'right-dual',...params(id,t,bound)});return hero.palette.slice();},
    tip:m=>point(m,70,[-.422,2.348,.259]),grip:m=>point(m,70,[-.38076,1.45005,.43003]),
    seams:[[27,28,[-.16595,1.40206,-.01557]],[28,30,[-.27793,1.14803,-.03497]],
      [30,31,[-.38982,.9103,.01104]],[30,75,[-.34247,1.00860,-.00973],[-.41775,1.35770,.26125]],
      [10,72,[.35305,1.01312,-.01060],[.34445,.96050,.04499]]]},
  {name:'Skelettvakt 04',feet:[11,20],boss:m=>point(m,14,[.401,.952,.094]),
    sample:(id,t,bound)=>guardPose(params(id,t,bound)),
    tip:m=>point(m,25,[-.213,.777,.687]),grip:m=>point(m,25,[-.213,.777,0]),
    seams:[[4,22,[-.213,1.469,0]],[22,23,[-.213,1.131,0]],[23,25,[-.213,.853,0]]]}
];

for(const {name,sample,feet,tip,grip,seams} of rigs){
  it(name+' loads the sword arm, opens the elbow and carries the edge past contact',()=>{
    const flex=m=>{
      const [shoulder,elbow,wrist]=seams.slice(0,3).map(([,joint,p])=>point(m,joint,p));
      const upper=distance(shoulder,elbow),lower=distance(elbow,wrist);
      return Math.acos((distance(shoulder,wrist)**2-upper**2-lower**2)/(2*upper*lower));
    };
    for(const {id,kind,impact,x,y} of swordForms){
      if(kind!=='cut')continue;
      const load=sample(id,impact-.44),strike=sample(id,impact),finish=sample(id,impact+.21);
      const along=([a,b])=>a*x+b*y;
      // The point goes behind the actor. A fully extended arm pivoting
      // as one rigid lever, or a straight push, should fail these checks.
      expect(tip(load)[2],id).toBeLessThan(0);
      expect(flex(load),id).toBeGreaterThan(Math.PI/3);
      expect(flex(load)-flex(strike),id).toBeGreaterThan(.35);
      expect(finish[14]-load[14],id).toBeGreaterThan(.15);
      expect(along(grip(finish))-along(grip(load)),id).toBeGreaterThan(.7);
      expect(along(tip(finish))-along(tip(strike)),id).toBeGreaterThan(.75);
    }
  });

  it(name+' cuts through the target in eight directions and thrusts at three heights',()=>{
    const directions=new Set(),heights=[];
    for(const {id,kind,impact,x,y} of swordForms){
      const [side,height,depth]=tip(sample(id,impact));
      expect(Math.abs(side),id).toBeLessThan(.22);
      if(kind==='cut'){
        directions.add([x,y].join(','));
        expect(depth,id).toBeGreaterThan(1.3);
        const before=tip(sample(id,impact-.025)),after=tip(sample(id,impact+.025));
        const [dx,dy]=after.map((v,i)=>v-before[i]);
        // Sweep at least 40 cm across the target in the 50 ms around impact.
        expect(dx*x+dy*y,id).toBeGreaterThan(.4);
        expect(Math.abs(x*dy-y*dx),id).toBeLessThan(.12);
      }else{
        heights.push(height);
        expect(depth,id).toBeGreaterThan(1.57);
        expect(depth-tip(sample(id,impact-.25))[2],id).toBeGreaterThan(.38);
      }
    }
    expect(directions.size).toBe(8);
    expect(heights).toHaveLength(3);
    heights.sort((a,b)=>a-b);
    expect(heights[2]-heights[1]).toBeGreaterThan(.2);
    expect(heights[1]-heights[0]).toBeGreaterThan(.2);
  });

  it(name+' plants the boots and maintains arm, armour and blade alignment through every recovery',()=>{
    const rest=sample(readyForm.id,0),ready=sample(readyForm.id,readyForm.peak);
    const length=distance(tip(rest),grip(rest));
    expect(ready[13]).toBeLessThan(rest[13]-.04);
    for(const {id,duration} of [readyForm,...swordForms,...swordDefences]){
      if(id!==readyForm.id)expect(sample(id,0)).toEqual(ready);
      expect(sample(id,duration)).toEqual(ready);
      let error=0,clearance=3,jump=0;
      let previous=tip(sample(id,0));
      for(let f=1;f<=duration*60;f++){
        const m=sample(id,f/60),p=tip(m);
        clearance=Math.min(clearance,p[1]);
        jump=Math.max(jump,distance(p,previous));
        previous=p;
        error=Math.max(error,Math.abs(distance(p,grip(m))-length));
        for(const [a,b,u,v=u] of seams)error=Math.max(error,distance(point(m,a,u),point(m,b,v)));
        for(const j of feet)for(let k=j*16;k<j*16+16;k++)error=Math.max(error,Math.abs(m[k]-rest[k]));
      }
      expect(error,id).toBeLessThan(.001);
      expect(clearance,id).toBeGreaterThan(.1);
      expect(jump,id).toBeLessThan(.2);
    }
  });
}

it('mirrors the complete guard and gives combat precedence over sword rehearsal',()=>{
  const pose=params('cut-left',.96),{grip}=rigs[1];
  const [x,y,z]=grip(guardPose(pose));
  expect(grip(guardPose({...pose,kit:'left-same-dual'}))).toEqual([-x,y,z]);
  const parry={kind:'parry',defense:'shield',t:1.3,life:{time:2}};
  expect(guardPose({...pose,...parry})).toEqual(guardPose(parry));
  expect(guardPose({...pose,motionTime:NaN})).toEqual(guardPose(params()));
});

const diff=(a,b)=>a.map((v,i)=>v-b[i]);
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const at=(p,axis,t)=>p.map((v,i)=>v+axis[i]*t);
const face=([x,y,z])=>[-x,y,duelDistance-z];

for(const [i,defender] of rigs.entries()){
  const attacker=rigs[1-i];
  it(defender.name+' reaches out early against the rising cut from the left without locking the elbow',()=>{
    const parry=swordDefences.find(c=>c.id==='parry-up-right');
    const block=swordDefences.find(c=>c.id==='block-up-right');
    expect(block.impact-parry.impact).toBeCloseTo(.05,5);
    const atContact=defender.sample(parry.id,parry.impact);
    const bend=m=>{
      const [s,e,w]=defender.seams.slice(0,3).map(([,j,p])=>point(m,j,p));
      return Math.acos(dot(diff(e,s),diff(w,e))/(distance(s,e)*distance(e,w)));
    };
    expect(defender.grip(atContact)[2]).toBeGreaterThan(.73);
    expect(bend(atContact)).toBeGreaterThan(.26);
    expect(bend(atContact)).toBeLessThan(.7);
    expect(bend(defender.sample(parry.id,parry.impact+.09))).toBeGreaterThan(bend(atContact)+.05);
    const during=parry.impact+.025;
    const free=attacker.sample(parry.attack,during);
    expect(attacker.sample(parry.attack,during,block.kind)).toEqual(free);
    expect(attacker.sample(parry.attack,during,parry.kind)).not.toEqual(free);
  });

  it(defender.name+' meets every incoming edge at the boss or the strong of the blade',()=>{
    for(const {attack,id,impact,kind,duration} of swordDefences){
      const swing=t=>attacker.sample(attack,t,kind);
      expect(swing(impact-.05)).toEqual(attacker.sample(attack,impact-.05));
      expect(swing(duration)).toEqual(attacker.sample(attack,0));
      const hit=defender.sample(id,impact),yielded=defender.sample(id,impact+.155);
      expect(hit[14]-yielded[14],id).toBeGreaterThan(.1);
      expect(hit[13]-yielded[13],id).toBeGreaterThan(.03);
      // Sample the first few milliseconds too. Checking just the contact
      // frame would miss a weapon passing through during the recoil.
      let side;
      for(const dt of [0,.004,.012,.02,.033,.05]){
        const m=swing(impact+dt),p=defender.sample(id,impact+dt);
        const a=face(attacker.grip(m)),u=diff(face(attacker.tip(m)),a);
        const boss=defender.boss(p);
        if(kind==='block'){
          const t=dot(diff(boss,a),u)/dot(u,u);
          expect(t,id).toBeGreaterThan(0);
          expect(t,id).toBeLessThan(1);
          if(!dt)expect(distance(boss,at(a,u,t)),id).toBeLessThan(.035);
          continue;
        }
        const g=defender.grip(p),v=diff(defender.tip(p),g),n=cross(u,v);
        const gap=dot(diff(a,g),n)/Math.hypot(...n);
        if(!dt){
          const h=dot(cross(diff(g,a),u),n)/dot(n,n);
          const t=dot(cross(diff(g,a),v),n)/dot(n,n);
          expect(h,id).toBeGreaterThan(.22);
          expect(h,id).toBeLessThan(.55);
          expect(t,id).toBeGreaterThan(.35);
          expect(t,id).toBeLessThan(1);
          expect(Math.abs(gap),id).toBeLessThan(.035);
          side=Math.sign(gap);
        }
        expect(side*gap,id).toBeGreaterThan(.003);
      }
    }
  });
}
