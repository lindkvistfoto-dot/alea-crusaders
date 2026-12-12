// Offline only. Regenerate with node scripts/bake-initiative-motion.mjs.
// The animation uses these physical trajectories relative to their last
// orientation. No face numbers, results or encounter data are baked in.
import {writeFileSync} from 'node:fs';
import {Vec3 as V,World,Body,Plane,ConvexPolyhedron,Quaternion as Q} from 'cannon-es';
const a=Math.PI/5,h=.978,d=h*Math.tan(a/2)**2;
const v=Array.from({length:10},(_,i)=>new V(Math.cos(a*i),Math.sin(a*i),i%2?d:-d));
v.push(new V(0,0,h),new V(0,0,-h));
const faces=Array.from({length:10},(_,i)=>i%2?[11,(i+1)%10,i,(i+9)%10]:[10,(i+9)%10,i,(i+1)%10]);
const hull=new ConvexPolyhedron({vertices:v,faces});
const R=50,step=1/240;
function trajectory(seed,side){
 const world=new World({gravity:new V(0,0,-118),allowSleep:true});
 world.defaultContactMaterial.friction=.39;world.defaultContactMaterial.restitution=.38;
 world.solver.iterations=18;
 world.addBody(new Body({mass:0,shape:new Plane()}));
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const body=new Body({mass:1,shape:hull,position:new V(0,0,1.35+rand()*.45),quaternion:new Q().setFromEuler(-.34,.66,.48),velocity:new V((rand()-.5)*3,(rand()-.5)*2,rand()*5+8),angularVelocity:new V(16+rand()*20,side*(8+rand()*10),-11+22*rand()),angularDamping:.70,linearDamping:.41,sleepSpeedLimit:.09,sleepTimeLimit:.1});
 world.addBody(body);const out=[];
 for(let i=0;i<240*2.35;i++){
  if(i%4===0)out.push([body.position.x*R,body.position.y*R,body.position.z*R,...body.quaternion.toArray()]);
  world.step(step);
 }
 const [x,y,z,...q]=out.at(-1),qend=new Q(...q);
 const top=hull.faceNormals.map((n,i)=>[qend.vmult(n).z,i]).sort(([a],[b])=>b-a)[0];
 const [pole,,pt]=faces[top[1]];const vec=qend.vmult(v[pt].vsub(v[pole]));
 const angle=Math.atan2(vec.x,vec.y);const rest=out.findLastIndex(r=>Math.hypot(...r.map((v,i)=>(v-out.at(-1)[i])*(i<3?1:45)))>1.2);
 for(const l of out){l[0]-=x;l[1]-=y}
 for(let l of out){const rx=l[0],ry=l[1];l[0]=rx*Math.cos(angle)-ry*Math.sin(angle);l[1]=rx*Math.sin(angle)+ry*Math.cos(angle);const r=new Q().setFromAxisAngle(new V(0,0,1),angle).mult(new Q(...l.slice(3)));l.splice(3,4,...r.toArray())}

 if(top[0]<.999||rest<36||rest>=67)throw Error('Unsettled throw');
 const trajectory=out.slice(0,rest+12);
 const last=new Q(...trajectory.at(-1).slice(3)).inverse();
 return Array.from({length:25},(_,i)=>{
  const [x,y,z,...q]=trajectory[Math.round(i*(trajectory.length-1)/24)];
  return [x,y,z,...new Q(...q).mult(last).toArray()].map((n,j)=>+n.toFixed(j<3?1:4));
 });
}
// Keep the bounded throws from the approved six-die scene.
const samples=[[1,-1],[27,-1],[61,1],[16,-1],[45,1],[7,-1]]
 .map(([i,side])=>trajectory(i*457+213782+(side+1)*337,side));
writeFileSync(new URL('../src/features/dice/initiative/motion.json',import.meta.url),
 '[\n'+samples.map(roll=>'  '+JSON.stringify(roll)).join(',\n')+'\n]\n');
