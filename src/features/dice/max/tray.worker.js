// Classic worker. Only Bullet's Ammo bindings run here, never a renderer.
let engine;
self.onmessage=async({data:{script,wasm,bodies,id}})=>{
  try{
    if(!engine){
      importScripts(script);
      engine=self.Ammo({locateFile:()=>wasm});
    }
    const A=await engine;
    if(!bodies)return;
    const tracks=simulate(A,bodies);
    self.postMessage({id,tracks},[tracks.buffer]);
  }catch(error){self.postMessage({id,error:String(error)})}
};

function simulate(A,dice){
  const owned=[],bodies=[];
  const keep=obj=>{owned.push(obj);return obj};
  const vec=(x=0,y=0,z=0)=>keep(new A.btVector3(x,y,z));
  const config=keep(new A.btDefaultCollisionConfiguration());
  const world=keep(new A.btDiscreteDynamicsWorld(keep(new A.btCollisionDispatcher(config)),
    keep(new A.btDbvtBroadphase()),keep(new A.btSequentialImpulseConstraintSolver()),config));
  // One die radius is one Bullet unit. Z points out of the tray.
  const R=1/dice[0].radius;
  const random=()=>Math.random()-.5;
  function add(shape,x,y,z,angle,mass=0){
    const t=keep(new A.btTransform());
    t.setIdentity();
    t.setOrigin(vec(x,y,z));
    t.setRotation(keep(new A.btQuaternion(0,0,Math.sin(angle/2),Math.cos(angle/2))));
    const inertia=vec();
    if(mass)shape.calculateLocalInertia(mass,inertia);
    const info=keep(new A.btRigidBodyConstructionInfo(mass,keep(new A.btDefaultMotionState(t)),shape,inertia));
    const b=keep(new A.btRigidBody(info));
    b.setRestitution(mass ? .65 : .78);
    b.setFriction(.63);
    world.addRigidBody(b);
    bodies.push(b);
    return b;
  }
  try{
    world.setGravity(vec(0,0,-44));
    add(keep(new A.btBoxShape(vec(R+1,R+1,.5))),0,0,-.5,0);
    const wall=keep(new A.btBoxShape(vec(.5,R+.1,14)));
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      add(wall,(R+.48)*Math.cos(a),(R+.48)*Math.sin(a),12,a);
    }
    const angle=Math.PI*2*Math.random(),c=Math.cos(angle),s=Math.sin(angle);
    const shapes=new Map();
    const moving=dice.map(({points,x,y,sides})=>{
      if(!shapes.has(sides)){
        const hull=keep(new A.btConvexHullShape());
        hull.setMargin(.025);
        for(const p of points)hull.addPoint(vec(...p),true);
        shapes.set(sides,hull);
      }
      const dx=x*R-.84,dy=y*R;
      const body=add(shapes.get(sides),c*dx-s*dy,s*dx+c*dy,4.7+random()*2,random()*6.28,1);
      const speed=R*(2.45+random()),side=random()*R*1.6;
      body.setLinearVelocity(vec(c*speed-s*side,s*speed+c*side,-2));
      body.setAngularVelocity(vec(random()*28,random()*28,random()*22));
      body.setDamping(.47,.52);
      return body;
    });
    const tracks=new Float32Array(100*7*dice.length);
    let offset=0;
    for(let frame=0;frame<100;frame++){
      world.stepSimulation(1/60,2,1/120);
      for(const b of moving){
        const transform=b.getWorldTransform(),p=transform.getOrigin(),q=transform.getRotation();
        tracks[offset++]=p.x()/R;tracks[offset++]=p.y()/R;tracks[offset++]=p.z();
        tracks[offset++]=q.x();tracks[offset++]=q.y();tracks[offset++]=q.z();tracks[offset++]=q.w();
      }
    }
    return tracks;
  }finally{
    for(const b of bodies)world.removeRigidBody(b);
    for(const item of owned.reverse())A.destroy(item);
  }
}
