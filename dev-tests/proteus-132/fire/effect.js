import {Container3D} from '@pixi/3d'
import {actorSkin} from './actor.js'
import {volume,embers} from './ma01c-flame.js'
import {createElement} from '../../../features/map/prometheus/pixi-fire.js'
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)}
export async function makeFire(view,layers=32){
 const root=view.root.addChild(new Container3D())
 const dm=.096
 root.scale.set(1/dm)
 const fire=volume(root,layers),motes=embers(root,245)
 const figure=await createElement(actorSkin,undefined,{fireMax:true},true)
 root.addChild(figure.node)
 return ({a,b,phase},kind)=>{
  root.visible=kind!=='none'
  figure.node.visible=false
  const age=phase*6+6,angle=phase*Math.PI*2
    const opened=smooth(3.05,7.88,Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]));
    const reach=smooth(2.2,7.4,(b[0]-a[0]));
    const rise=smooth(.01,.88,opened),appear=smooth(.02,.36,opened);
    const pulse=1+.057*Math.sin(19*angle+.65)+.048*Math.sin(9*angle)+.035*Math.cos(33*angle+1)+.059*Math.sin(4*angle);
    const strength=smooth(.09,.47,age)*pulse;
    const spell=kind==='orb'?0:kind==='spirit'?1:2;
    const x=(a[0]+b[0])*.5+.043*Math.sin(4*angle);
    const y=(a[1]+b[1])*.5+(-.085-.33*opened+.045*Math.sin(7*angle));
    const z=(a[2]+b[2])*.5-(.075+.096*Math.cos(5*angle));
    root.position.set(x,y,z);
    Object.assign(motes.material.data,{phase,strength,width:spell===2?.073+.107*reach:.096});
    const d=fire.material.data;
    Object.assign(d,{phase,opened,reach,appear,rise,spell,energy:strength*(spell===1?4.3:8.2)/layers,
      tilt:Math.max(-.21,Math.min(.21,(b[1]-a[1])*.045)),
      extentX:spell===2?2.45+1.92*reach:2.13,extentY:spell===2?2.17:1.93,
      extentZ:spell===0?2.48:3.24});
    const source={lx:x,ly:y,lz:z,flame:root.visible?strength*(spell===2?34:27):0};if(spell!==1||appear<.01)return source;
    const scale=dm*(.66+2.28*Math.sqrt(rise))*smooth(0,.35,appear);
    figure.node.visible=true;
    figure.node.scale.set(scale);
    figure.node.position.set(0,-.17*dm*rise-1.31*scale,0);
    figure.pose({clip:0,t:phase*5,time:phase*5});
    return source
 }
}
