// Time here is in local seconds. It never advances the combat clock.
// The attack is authored in rig units at 1.65 units per second.
const soften=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
const band=(x,a,b,c,d)=>soften((x-a)/(b-a))-soften((x-c)/(d-c));
export const RETURN=2.45;
export const SPEED=1.65;

export function presence(kind,t,life){
  if(!life)return null;
  const time=life.time;
  const weight=1-soften(t/.56)+(kind==='down'?0:soften((t-RETURN)/(3.14-RETURN)));
  if(!weight)return null;
  const elapsed=t>=RETURN?(t-RETURN)/SPEED:life.after;
  const heat=elapsed==null?0:1-soften(elapsed/5.6);
  // Uneven inspiration and a longer release. A second, faster cycle
  // is strongest immediately after a swing, then yields to the original.
  const phase=1.59*time+.27*Math.sin(time*.81)-.14*Math.sin(time*.47);
  const breath=Math.sin(phase+.24*Math.sin(phase));
  const puff=heat*Math.sin(2.83*(elapsed??0)+.46);
  const air=breath*(1-.63*heat)+1.55*puff;
  const sway=Math.sin(time*1.17-.6)+.28*Math.sin(time*.69+.74);
  const glance=band(time%9.7,.32,1.08,1.72,2.52)-.75*band(time%9.7,4.14,4.96,5.1,6.45);
  const brace=band(time%7.63,2.34,3.38,4.09,5.45);
  // No respiration on the guard. Use distinct periods for skull and arm,
  // with a short overshoot and a long interval of complete stillness.
  const h=time%7.19,u=time%8.91;
  const skull=band(h,.89,1.16,2.06,2.42)+.18*band(h,1.08,1.18,1.19,1.34)
    -.72*band(h,4.17,4.41,5.56,5.82);
  const hitch=band(u,2.84,3.13,3.68,4.09)+.15*band(u,3.06,3.15,3.17,3.32)
    -.53*band(u,6.17,6.53,7.21,7.57);
  return {weight,air,sway,glance,brace,skull,hitch,
    trail:weight*(.062*Math.cos(phase-.21)+.045*Math.cos(time*1.17)-.044*glance+.06*puff),
    rise:weight*(.035*air+.02*Math.cos(phase))};
}

// Rotate a group of rigid bones and their attachments around an anatomical
// pivot. The third column retains its axial length. Feet remain in the
// authored pose. The same transform is used for a palm and its prop.
export function turn(m,group,pivot,axis,angle){
  if(!angle)return;
  const i=(axis+1)%3,j=(axis+2)%3,d=pivot*16+12;
  const x=m[d+i],y=m[d+j],c=Math.cos(angle),s=Math.sin(angle);
  for(const joint of group){
    for(let k=0;k<=12;k+=4){
      const o=joint*16+k,a=k===12?x:0,b=k===12?y:0;
      const u=m[o+i]-a,v=m[o+j]-b;
      m[o+i]=c*u-s*v+a;m[o+j]=s*u+c*v+b;
    }
  }
}

const span=(start,count)=>Array.from({length:count},(_,i)=>i+start);
const head=span(5,13),torso=[1,...span(2,16),...span(28,12)];
const guardTop=[41,42,43,44,45,49,50,51,55,56,57];
export function livingPose(m,p,dual){
  if(!p)return;
  const {weight:w,air:a,sway:s,glance:g,brace:b,skull:h,hitch:u}=p;
  // Tip the spine from the pelvis, then articulate neck, clavicles and
  // elbows separately. Forward motion keeps the breath readable at 80°.
  turn(m,torso,0,1,w*(.083*s-.044*b));
  turn(m,torso,0,0,w*(-.072*a-.053*b));
  turn(m,torso,0,2,w*(.072*s+.067*b));
  turn(m,head,5,0,w*(.039*a-.036*g));
  turn(m,head,5,2,w*(.245*g-.048*s));
  turn(m,head,5,1,w*(-.052*g-.026*s));
  turn(m,[28,29,30,31,32,33],33,1,-w*(.08*a+.074*b));
  turn(m,[28,30,31],32,0,w*(.11*a-.12*b));
  turn(m,[28,30,31],32,2,w*(.042*s+.091*b));
  turn(m,[34,35,36,37,38,39],39,1,w*(.068*a+.068*b));
  turn(m,[34,36,37],38,0,w*(.088*a+.235*b));
  turn(m,[34,37],37,2,w*(.078*a-.176*b));

  turn(m,guardTop,40,2,w*(.081*h-.115*u));
  turn(m,[42],42,1,-w*.36*h);
  turn(m,[42],42,2,w*(.46*h+.096*u));
  turn(m,[42],42,0,-w*.13*h);
  turn(m,dual?[49,50,51,44]:[49,50,51,44,45],49,0,-w*.34*u);
  turn(m,dual?[50,51,44]:[50,51,44,45],50,2,-w*.25*u);
  turn(m,[44],51,2,w*.23*u);
}
