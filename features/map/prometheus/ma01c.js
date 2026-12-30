import {Container3D,PointLight} from '@pixi/3d';
import {createPreparationMotion} from './ma01c-motion.js';
import {lyraStance} from './lyra-walk.js';
import {volume,embers} from './ma01c-flame.js';

const smooth=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
};
const dm=.096;

// One renderer-local attachment. The hidden attachment can be staged before a summon.
// An asynchronous completion never makes it visible without a fresh frame.
export function preparation(node,rig,profile,signal,actorSkin){
  const motion=createPreparationMotion(rig);
  const root=node.addChild(new Container3D());
  root.label='MA01C';
  root.visible=false;
  const layers=profile.shadows==='ultra'?40:profile.shadows?32:22;
  const fire=volume(root,layers);
  const motes=embers(root,profile.shadows?245:157);
  const lamp=root.addChild(new PointLight({color:0xff651a,range:1.13,radius:.15}));
  let figure,request,disposed=false,retry=0;
  async function load(){
    const {createElement}=await import('./pixi-fire.js');
    if(disposed||signal?.aborted)return;
    const model=await createElement(actorSkin,signal,{fireMax:true,elementMax:profile.elementMax},true);
    if(disposed||signal?.aborted)return model.destroy();
    model.node.visible=false;
    model.node.label='MA01C/eldsalamander';
    root.addChild(model.node);
    figure=model;
  }
  function update(frame,rows,marker,hands){
    const prep=frame.preparation;
    root.visible=!!prep;
    if(figure)figure.node.visible=false;
    if(!prep){
      if(marker)delete marker.preparation;
      return;
    }
    const {age,kind}=prep;
    const {a,b}=hands??motion(age,rows);
    if(frame.ground&&!hands){
      const drop=lyraStance(rows,frame.ground);
      a[1]+=drop;b[1]+=drop;
    }
    const phase=age%6/6,angle=phase*Math.PI*2;
    const opened=smooth(3.05,7.88,Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/dm);
    const reach=smooth(2.2,7.4,(b[0]-a[0])/dm);
    const rise=smooth(.01,.88,opened),appear=smooth(.02,.36,opened);
    const pulse=1+.057*Math.sin(19*angle+.65)+.048*Math.sin(9*angle)+.035*Math.cos(33*angle+1)+.059*Math.sin(4*angle);
    const strength=smooth(.09,.47,age)*pulse;
    const spell=kind==='orb'?0:kind==='spirit'?1:2;
    const x=(a[0]+b[0])*.5+dm*.043*Math.sin(4*angle);
    const y=(a[1]+b[1])*.5+dm*(-.085-.33*opened+.045*Math.sin(7*angle));
    const z=(a[2]+b[2])*.5-dm*(.075+.096*Math.cos(5*angle));
    root.position.set(x,y,z);
    if(marker)marker.preparation=[x,y,z];
    lamp.intensity=.47*strength;
    Object.assign(motes.material.data,{phase,strength,width:spell===2?.073+.107*reach:.096});
    const d=fire.material.data;
    Object.assign(d,{phase,opened,reach,appear,rise,spell,energy:strength*(hands?(spell===1?4.3:8.2):11.4)/layers,
      tilt:Math.max(-.21,Math.min(.21,(b[1]-a[1])*.045/dm)),
      extentX:spell===2?2.45+1.92*reach:2.13,extentY:spell===2?2.17:1.93,
      extentZ:spell===0?2.48:3.24});
    if(spell!==1)return;
    // Keep the glowing core during loading or on a failed asset request.
    warm();
    if(!figure||appear<.01)return;
    const scale=dm*(.75+3.62*Math.sqrt(rise))*smooth(0,.35,appear);
    figure.node.visible=true;
    figure.node.scale.set(scale);
    figure.node.position.set(0,-.32*dm*rise-1.49*scale,0);
    figure.pose({clip:0,t:phase*5,time:phase*5});
  }
  function warm(){
    if(!disposed&&!signal?.aborted&&!request&&performance.now()>=retry){
      request=load().catch(()=>{
        // Throttle asset retries on a flaky connection. The combatant
        // and fire volume remain usable independently of the portrait.
        retry=performance.now()+15000;
        request=null;
      });
    }
  }
  function destroy(){
    if(disposed)return;
    disposed=true;
    if(figure){
      root.removeChild(figure.node);
      figure.destroy();
    }
  }
  return {update,destroy,warm,root,get figure(){return figure?.node;}};
}
