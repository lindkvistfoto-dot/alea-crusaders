// Only registered actors opt in. Each declares its own profile keys and
// asset tiers so a close-up can override one actor without changing the map.
const plans=new Map([
  ['lyra',{
    maxFlag:'lyraMax',battleFlag:'battleLyraMax',override:'lyraTier',
    tiers:{real:'pixi',film:'pixi',max:'maxi',reference:'legacy'}
  }]
]);
export function actorTier(model,profile={}){
  const plan=plans.get(model);
  if(!plan||profile[plan.maxFlag]===false)return;
  const choice=profile[plan.override];
  if(choice&&Object.values(plan.tiers).includes(choice))return choice;
  if(profile[plan.maxFlag])return plan.tiers.max;
  if(profile[plan.battleFlag])return profile.shadows==='ultra'?plan.tiers.film:plan.tiers.real;
}
