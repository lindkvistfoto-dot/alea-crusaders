import {FlatMaterial, Geometry3D, Mesh3D, SphereGeometry, Vector3} from '@pixi/3d';
import {athlete, createKit, interpolate} from './athlete.js';
import {SIDE, RUBBER, MOUND} from './field.js';

// A scoring record describes what happened. All staging, positions and
// timings below it are illustrative and are never fed back into the score.
export const play = {
  inning:6, half:'bottom', count:'1–1', outs:0, first:true, code:'6-4-3',
  home:{ name:'Karlskoga Bats', scores:[0,1,0,1,0,0], hits:6, errors:0 },
  away:{ name:'Falcons', scores:[1,0,1,0,0,0], hits:5, errors:1 },
  batter:{number:17,name:'A. Berg'}, pitcher:{number:24,name:'J. Lind'},
};
export const clock = {
  pitch:4.7, hit:5.2, field:6.72, throw:7.3, second:7.99, pivot:8.53, first:9.4, end:15,
};
export function situation(t) {
  const outs=play.outs + Number(t>=clock.second) + Number(t>=clock.first);
  return {outs, occupied:play.first && t<clock.second, count:t<clock.hit?play.count:t<clock.first?'•':'0–0'};
}
export const events = [
  [0,'Bats vid slag','Löpare på ettan · inga brända'],
  [clock.pitch,'Pitch','J. Lind till A. Berg'],
  [clock.hit,'Bollen i spel','Markboll mot shortstop'],
  [clock.field,'Shortstop','Tar upp bollen och går för två'],
  [clock.second,'Bränd på tvåan','Kast från shortstop till andra bas'],
  [clock.first,'Dubbelspel · 6–4–3','Två brända · tomma baser'],
];

const V=(x,y,z)=>new Vector3(x,y,z);
const pos=(x,z)=>V(x,0,z);
const clamp=x=>Math.min(1,Math.max(0,x));
const phase=(t,a,b)=>clamp((t-a)/(b-a));
const ease=t=>t*t*(3-2*t);
const face=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const mixAngle=(a,b,p)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*p;
const home=pos(0,0), first=pos(SIDE-.32,-SIDE), second=pos(0,-2*SIDE);
const short=pos(-10.2,-33.5), relay=pos(-.04,-2*SIDE+.29);
const receiver=pos(SIDE-.59,-SIDE+.04);
const t=clock;
// The ball's ground cue has a transparent rim to soften its edge. Keep
// both meshes out of the shadow pass so the cue isn't drawn twice.
function groundCue(){
  const positions=[0,0,0], colors=[1,1,1,1], indices=[];
  for(let i=0;i<24;i++){
    const a=2*Math.PI*i/24;
    for(const r of [.073,.107]){
      positions.push(r*Math.sin(a),0,r*Math.cos(a));
      colors.push(1,1,1,r===.073 ? .85 : 0);
    }
    const j=1+i*2, k=1+(i+1)%24*2;
    indices.push(0,j,k,j,j+1,k,k,j+1,k+1);
  }
  return new Mesh3D({
    geometry:new Geometry3D({positions:new Float32Array(positions),colors:new Float32Array(colors),indices:new Uint16Array(indices)}),
    material:new FlatMaterial({baseColor:0x160d08,alpha:.46,alphaMode:'blend',vertexColors:true}),
    castShadow:false, receiveShadow:false,
  });
}
export function createPlay(scene) {
  const kit=createKit();
  const shades=[0xc68860,0xe7a674,0x965839,0xb6754f,0xe3aa7a,0x955335];
  function player(number,role='fielder',team='falcons'){
    const a=athlete({number,role,team,skin:shades[number%shades.length]},kit);
    scene.addChild(a.root);
    return a;
  }
  const p=player(play.pitcher.number,'pitcher'), b=player(play.batter.number,'batter','bats');
  const r=player(8,'runner','bats'), catcher=player(31,'catcher'), ump=player(0,'umpire');
  const ss=player(12), two=player(4), one=player(15);
  const rest=[[player(7),pos(-23,-24),pos(-19,-20)],[player(18),pos(-39,-69),pos(-35,-62)],
    [player(9),pos(0,-83),pos(-2,-76)],[player(13),pos(39,-69),pos(36,-63)]];
  const rubber=V(0,MOUND,-RUBBER+.06), plate=pos(-.86,-.16);
  const pitcherEnd=pos(2.6,-14);
  const lead=pos(first.x-2,first.z-2.1);
  const ball=new Mesh3D({
    geometry:new SphereGeometry({radius:.037,widthSegments:16,heightSegments:12}),
    material:new FlatMaterial({baseColor:0xfffefa}),
    castShadow:false, receiveShadow:false,
  });
  const marker=groundCue();
  scene.addChild(ball,marker);
  function put(a,point,angle,kind,u,sec){
    a.root.position.copyFrom(point);
    a.root.rotation.y=angle;
    a.pose(kind,clamp(u),sec);
  }
  function run(a,from,to,u,sec,stop=false) {
    // Smooth acceleration, constant stride length and optional deceleration.
    const ramp=.155, v=1/(1-ramp*(stop?1:.5));
    const q=u<ramp ? v*u*u/(2*ramp) :
      stop && u>1-ramp ? 1-v*(1-u)**2/(2*ramp) : (u-ramp*.5)*v;
    const stride=from.distanceTo(to)*q/3.38;
    put(a,interpolate(from,to,q),face(from,to),u>=1||!u?'stand':'run',stride%1,sec);
  }
  const ssStart=pos(-13.1,-34.2), twoStart=pos(10.3,-33.3), oneStart=pos(18.5,-21.6);
  function fielders(sec) {
    const fieldStart=t.field-.26;
    if(sec<fieldStart) {
      run(ss,ssStart,short,phase(sec,5.48,fieldStart),sec,true);
      if(sec<=5.48) ss.root.rotation.y=face(ssStart,home);
    }
    else {
      const transfer=t.field+.18;
      const yaw=mixAngle(face(short,home),face(short,relay),ease(phase(sec,t.field,transfer+.14)));
      if(sec<transfer) put(ss,short,yaw,'field',sec<t.field ? .5*phase(sec,fieldStart,t.field):.5+.5*phase(sec,t.field,transfer),sec);
      else put(ss,short,yaw,'throw',.7*(sec-transfer)/(t.throw-transfer),sec);
    }
    const turn=t.second+.145;
    if(sec<t.second-.2) run(two,twoStart,relay,phase(sec,5.45,t.second-.2),sec,true);
    else {
      const yaw=mixAngle(face(relay,short),face(relay,receiver),ease(phase(sec,t.second,turn+.11)));
      if(sec<turn) put(two,relay,yaw,'catch',sec<t.second ? .5*phase(sec,t.second-.2,t.second):.5+.5*phase(sec,t.second,turn),sec);
      else put(two,relay,yaw,'throw',.7*(sec-turn)/(t.pivot-turn),sec);
    }
    if(sec<6.45) run(one,oneStart,receiver,phase(sec,5.45,6.45),sec,true);
    else put(one,receiver,face(receiver,relay),'catch',phase(sec,t.first-.49,t.first+.49),sec);
    if(sec<=5.45) {
      one.root.rotation.y=face(oneStart,home);
      two.root.rotation.y=face(twoStart,home);
    }
  }
  function pose(sec) {
    const start=t.pitch-1.44;
    if(sec<5.52) put(p,rubber,0,sec<start?'idle':'pitch',(sec-start)/2,sec);
    else {
      const u=phase(sec,5.52,7.53);
      run(p,pos(0,-RUBBER+.81),pitcherEnd,u,sec,true);
      p.root.position.y=MOUND*(1-ease(phase(u,0,.7)));
    }
    const startRun=t.hit+.33;
    if(sec<startRun) put(b,plate,Math.PI,sec<t.hit-.48?'idle':'swing',(sec-t.hit+.48)/.8,sec);
    else {
      const end=first.clone().add(pos(4.5,-4.5));
      run(b,plate,end,phase(sec,startRun,10.98),sec);
    }
    run(r,lead,pos(1.05,second.z+.9),phase(sec,5.22,8.85),sec,true);
    if(sec<5.22) r.root.rotation.y=face(lead,rubber);
    if(sec>=8.85) run(r,pos(1.05,second.z+.9),pos(9.4,second.z+2.6),phase(sec,8.85,13),sec,true);
    if(sec<5.4) {
      put(catcher,pos(.03,.94),Math.PI,'crouch',0,sec);
      put(ump,pos(.27,1.66),Math.PI,'crouch',0,sec);
    } else {
      put(catcher,pos(.03,.94),Math.PI*.98,'stand',0,sec);
      put(ump,pos(.27,1.66),Math.PI*1.1,'stand',0,sec);
    }
    fielders(sec);
    for(const [a,from,to] of rest){
      const u=phase(sec,5.55,8.65);
      run(a,from,to,u,sec,true);
      if(!u||u===1) a.root.rotation.y=face(a.root.position,home);
    }
  }
  // Sample the actual glove/hand/barrel from the rig at each exchange.
  function sample(sec,who,what){pose(sec);return who.point(what);}
  const release=sample(t.pitch,p,'hand'), contact=sample(t.hit,b,'bat');
  const pickup=sample(t.field,ss,'glove'), feed=sample(t.throw,ss,'hand');
  const out2=sample(t.second,two,'glove'), across=sample(t.pivot,two,'hand'), out1=sample(t.first,one,'glove');
  function flight(from,to,u,duration){
    const q=interpolate(from,to,u);
    q.y+=4.905*duration*duration*u*(1-u);
    return q;
  }
  function transfer(who,u){
    return interpolate(who.point('glove'),who.point('hand'),ease(u));
  }
  function location(sec){
    if(sec<t.pitch) return p.point('hand');
    if(sec<t.hit) return flight(release,contact,phase(sec,t.pitch,t.hit),t.hit-t.pitch);
    if(sec<t.field){
      const u=phase(sec,t.hit,t.field);
      const q=interpolate(contact,pickup,u*(1.22-.22*u));
      const bounces=[[0,contact.y],[.19,.04],[.61,.04],[.88,.04],[1,pickup.y]];
      const j=bounces.findIndex(([when])=>when>u);
      const [a,h]=bounces[j-1], [c,k]=bounces[j];
      q.y=flight(V(0,h,0),V(0,k,0),(u-a)/(c-a),(c-a)*(t.field-t.hit)).y;
      return q;
    }
    if(sec<t.throw) return transfer(ss,phase(sec,t.field,t.field+.2));
    if(sec<t.second) return flight(feed,out2,phase(sec,t.throw,t.second),t.second-t.throw);
    if(sec<t.pivot) return transfer(two,phase(sec,t.second,t.second+.17));
    if(sec<t.first) return flight(across,out1,phase(sec,t.pivot,t.first),t.first-t.pivot);
    return one.point('glove');
  }
  function update(sec) {
    pose(sec);
    ball.position.copyFrom(location(sec));
    marker.position.set(ball.position.x,.014,ball.position.z);
    const airborne=sec>=t.pitch&&sec<t.first&&!(sec>=t.field&&sec<t.throw)&&!(sec>=t.second&&sec<t.pivot);
    marker.visible=airborne;
    ball.visible=airborne || (sec>t.pitch-.58 && sec<t.pitch) || (sec>t.field+.23&&sec<t.throw) || (sec>t.second+.19&&sec<t.pivot);
  }
  return {update, ball, contacts:{release,contact,pickup,feed,out2,across,out1}};
}
