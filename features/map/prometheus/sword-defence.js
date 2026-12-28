import {swordForms,guardPose,contactTime,ease,mix,vector} from './sword-forms.js';
import {applySwordPose,skeletonSwordRig} from './sword-body.js';

export const duelDistance=1.81;
const cuts=swordForms.filter(c=>c.kind==='cut');
export const swordDefences=Object.freeze(['block','parry'].flatMap(kind=>cuts.map(c=>Object.freeze({
  id:c.id.replace('cut',kind),kind,attack:c.id,x:c.x,y:c.y,
  label:(kind==='block'?'Sköld':'Parering')+' · '+c.label.toLowerCase(),
  impact:contactTime(c,kind),duration:c.duration
}))));

// Contact keys, in the bind frames of Astrid 86/MAX and Skelettvakt 04.
// Each shield key is [upper arm, forearm] in axis-angle radians. Each
// sword key is [pitch, roll, upper arm direction, forearm direction].
// The two rigs have different grips, shield straps and blade lengths.
const keys={
  'cut-down':[
    {shield:[[-1.883,-0.303,0.994],[-0.544,1.036,-1.369]],sword:[0.166,-1.269,[-0.587,0.807,0.067],[0.151,0.661,0.735]]},
    {shield:[[-0.986,-0.249,0.345],[0.13,-0.119,-1.042]],sword:[0.123,-1.419,[-0.657,0.754,-0.008],[0.293,0.633,0.716]]}
  ],
  'cut-down-left':[
    {shield:[[-1.789,-0.454,0.129],[-0.818,0.41,-1.168]],sword:[0.182,-2.029,[-0.187,0.981,-0.054],[0.251,0.541,0.802]]},
    {shield:[[-0.882,-0.548,-0.065],[-0.087,-0.002,-0.626]],sword:[0.08,-2.222,[-0.196,0.968,-0.155],[0.52,0.376,0.767]]}
  ],
  'cut-down-right':[
    {shield:[[-1.741,-0.079,1.002],[-0.906,1.015,-1.895]],sword:[0.08,-0.764,[-0.956,-0.109,0.272],[0.006,0.754,0.656]]},
    {shield:[[-0.508,0.061,0.701],[-0.102,-0.543,-1.157]],sword:[0.079,-0.822,[-0.902,-0.387,0.192],[0.045,0.752,0.657]]}
  ],
  'cut-left':[
    {shield:[[-1.383,-0.614,-1.032],[-0.945,-0.464,-0.498]],sword:[0.079,-0.026,[-0.354,-0.932,-0.073],[0.649,-0.092,0.755]]},
    {shield:[[-0.414,-0.789,-0.708],[-0.508,0.157,0.01]],sword:[0.08,-0.053,[-0.091,-0.965,-0.248],[0.633,-0.133,0.762]]}
  ],
  'cut-right':[
    {shield:[[-0.548,0.226,1.021],[-1.0,-0.17,-2.471]],sword:[0.079,-0.006,[-0.479,-0.861,0.17],[0.516,-0.26,0.816]]},
    {shield:[[0.417,0.031,0.588],[-0.384,-0.818,-0.648]],sword:[0.095,-0.028,[-0.353,-0.929,0.105],[0.472,-0.315,0.823]]}
  ],
  'cut-up-left':[
    {shield:[[-1.856,-0.333,-1.089],[-1.352,-0.002,-0.704]],sword:[0.08,-0.667,[-0.341,-0.926,-0.164],[0.666,-0.307,0.68]]},
    {shield:[[-0.59,-0.522,-0.69],[-0.747,-0.074,-0.736]],sword:[0.147,-0.812,[-0.016,-0.948,-0.317],[0.554,-0.454,0.698]]}
  ],
  'cut-up-right':[
    {shield:[[-0.477,-0.064,0.483],[-0.653,0.086,-1.965]],sword:[0.2621,-2.5456,[-0.5826,-0.3699,0.7237],[-0.5159,0.1142,0.849]]},
    {shield:[[0.311,-0.303,0.245],[0.462,-0.205,-0.454]],sword:[0.2212,-2.544,[-0.5249,-0.4947,0.6927],[-0.3922,-0.0651,0.9176]]}
  ],
  'cut-up':[
    {shield:[[-0.039,0.176,0.634],[-0.642,-0.183,-1.942]],sword:[0.08,-1.349,[-0.704,-0.683,-0.192],[0.459,-0.573,0.679]]},
    {shield:[[0.671,-0.051,0.33],[0.394,-0.217,-0.352]],sword:[0.168,-1.544,[-0.337,-0.907,-0.254],[0.345,-0.674,0.653]]}
  ]
};

// Read the attack, set the feet, brace and give at the joint nearest
// the blow first. The shoulder follows and the knees take the weight.
export function swordDefence(m,clip,t,rig){
  const {attack,x,y,impact,duration,kind}=clip;
  const block=kind==='block',s=t-impact;
  const {shield,sword}=keys[attack][rig===skeletonSwordRig?1:0];
  const high=Math.max(0,-y),low=Math.max(0,y);
  const plant=ease(s,-.73,-.125)-ease(t,impact+.275,duration-.03);
  const set=ease(s,-.55,-.06)-ease(t,impact+.31,duration-.105);
  const snap=ease(s,0,.039)-ease(s,.056,.235);
  const rock=ease(s,0,.095)-ease(s,.156,.52);
  const sink=ease(s,.025,.165)-ease(s,.245,.64);
  const rollBack=.09*rock+.041*sink;
  const height=-.047+(-.047+.033*high-.063*low)*plant;
  const pose=guardPose(1,0,{
    shift:[.092*x*plant-x*(.043*rock+.032*sink),height+.03*y*rock-.067*sink,
      .042+.047*plant-rollBack],
    lean:(.08-.125*high+.126*low)*plant-.102*rock+.072*sink,
    bank:-.145*x*plant+.139*x*rock-.031*x*sink,
    twist:((block?-.355:.665)+.46*x)*plant-.19*x*rock,
    cover:block?0:1.28*plant,lift:block?0:-.16*plant
  });
  const kick=.13*snap+.075*rock;
  if(block){
    const [[a,b,c],lower]=shield;
    pose.block={upper:[a-y*kick,b-x*kick,c],forearm:lower,amount:set};
    // Keep the sword close to the back hip, outside the path of the rim.
    pose.upper=vector(pose.upper,[-.59,-.76,-.28],plant);
    pose.forearm=vector(pose.forearm,[-.21,.05,.97],plant);
    pose.pitch=mix(pose.pitch,.15+.26*rock,plant);
    pose.roll=mix(pose.roll,.33+.19*x,plant);
  }else{
    const [pitch,roll,upper,forearm]=sword;
    const absorb=([a,b,c],amount)=>[a-x*kick*amount,b+y*kick*amount,c];
    pose.upper=vector(pose.upper,absorb(upper,.68),set);
    pose.forearm=vector(pose.forearm,absorb(forearm,1.08),set);
    pose.pitch=mix(pose.pitch,pitch+.075*snap-.09*rock,set);
    pose.roll=mix(pose.roll,roll+(.55*kick+.18*rock)*(x*Math.cos(roll)-y*Math.sin(roll)),set);
  }
  applySwordPose(m,pose,rig);
}
