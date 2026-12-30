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
  // The failed form is renderer-local, never a token, blocker or summon.
  // Keep the pivot of the folding wall on the floor in front of the caster.
  function collapse(f,marker){
    const {kind,t,strength,rise,sink,drain,flash,tremor}=f;
    const wall=kind==='wall',orb=kind==='orb';
    const phase=(t+1.5)/6,spell=orb?0:wall?2:1;
    const [hx,hy,hz]=marker.hand;
    const x=wall?0:orb?hx:hx*.35;
    const y=wall?.02:orb?hy+.045-.16*drain:0;
    const z=wall?.96:orb?hz:Math.max(.7,hz+.22);
    marker.failure=[x,y,z];
    const gate=rise*(1-sink),reach=wall?gate:1;
    const fold=wall?1.39*sink:0;
    const size=.06+gate*2.85;
    const offset=wall?.17*size:orb?0:.91*gate;
    root.position.set(x,y+offset*Math.cos(fold),z+offset*Math.sin(fold));
    root.rotation.x=fold;
    if(wall)root.scale.set(.32+2.55*gate,size,1.48);
    else if(orb)root.scale.set(1.33-1.26*drain,1.14+1.75*drain,1.33-1.26*drain);
    else root.scale.set(.18+1.45*gate,.14+2.3*gate,.18+1.45*gate);
    root.visible=strength>.003;
    lamp.intensity=.54*strength+1.6*flash;
    Object.assign(motes.material.data,{phase,strength:strength*.4,width:.09});
    Object.assign(fire.material.data,{phase,opened:1,reach,appear:gate,rise:gate,spell,
      energy:strength*(orb?8.2:wall?24:4.3)/layers,tilt:tremor*.17,
      curlDown:wall?sink:0,extentX:wall?4.37:2.13,extentY:wall?2.17:1.93,extentZ:orb?2.48:3.24});
    if(spell!==1||!root.visible)return;
    warm();
    if(!figure||gate<.025)return;
    figure.node.visible=true;
    figure.node.scale.set(.48,.33*(1-.66*sink),.48);
    figure.node.rotation.x=.83*sink;
    figure.node.position.set(0,-.41,0);
    figure.pose({clip:0,t:phase*5,time:phase*5,nod:-.55*sink});
  }
  function update(frame,rows,marker,hands){
    const prep=frame.preparation;
    root.visible=!!prep;
    if(figure)figure.node.visible=false;
    if(marker)delete marker.failure;
    if(frame.failure&&marker?.hand){
      delete marker.preparation;
      return collapse(frame.failure,marker);
    }
    if(!prep){
      if(marker)delete marker.preparation;
      return;
    }
    root.scale.set(1);root.rotation.x=0;
    if(figure)figure.node.rotation.x=0;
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
    Object.assign(d,{curlDown:0,phase,opened,reach,appear,rise,spell,energy:strength*(hands?(spell===1?4.3:8.2):11.4)/layers,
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
