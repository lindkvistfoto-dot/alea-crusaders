import {readPaintedDice,placeLandingLabel} from './landing-label.js';
// Only the inn and the battlefield need DiceBox. A CDN outage must not
// block startup, MAX or the journal.
const loadDiceBox=()=>import("https://unpkg.com/@3d-dice/dice-box@1.1.4/dist/dice-box.es.min.js").then(m=>m.default);
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));

let innBox=null,innReady=null;
async function waitForDiceHostSelector(selector){
 const host=document.querySelector(selector);
 if(!host)throw new Error("3D-behållaren saknas: "+selector);
 for(let i=0;i<24;i++){
  const r=host.getBoundingClientRect();
  if(r.width>80&&r.height>80&&host.offsetParent!==null)return host;
  await nextFrame();
 }
 throw new Error("3D-behållaren har ingen användbar storlek: "+selector);
}
async function ensureInnDice3D(){
 if(innBox)return innBox;
 if(innReady)return innReady;
 innReady=(async()=>{
  await waitForDiceHostSelector("#innGameDiceHost");
  const appPath=new URL(".",document.baseURI).pathname;
  const DiceBox=await loadDiceBox();
  const instance=new DiceBox({
   container:"#innGameDiceHost",
   id:"alea-inn-dice-canvas",
   assetPath:appPath+"alea-dicebox-assets-v1.1.4/assets/dice-box/",
   origin:window.location.origin,
   theme:"default",
   themeColor:"#d8bd82",
   scale:5.6,
   enableShadows:true,
   shadowTransparency:.72,
   lightIntensity:1.15,
   spinForce:7,
   throwForce:5,
   gravity:1,
   offscreen:false
  });
  await instance.init();
  innBox=instance;
  innBox.show();
  innBox.resizeWorld?.();
  await nextFrame();
  return innBox;
 })().catch(error=>{
  innReady=null;innBox=null;
  console.warn("Inn DiceBox unavailable; fallback remains active",error);
  document.getElementById("innGameDiceHost")?.classList.add("unavailable");
  throw error;
 });
 return innReady;
}
window.alea3dInnPrepare=async()=>{
 try{
  document.getElementById("innGameDiceHost")?.classList.remove("unavailable");
  await ensureInnDice3D();
 }catch(_){}
};
window.alea3dInnRoll=async(notation)=>{
 const host=await waitForDiceHostSelector("#innGameDiceHost");
 host.classList.remove("unavailable");
 const b=await ensureInnDice3D();
 b.show();
 b.resizeWorld?.();
 await nextFrame();
 return b.roll(notation,{newStartPoint:true});
};
window.alea3dInnClear=async()=>{
 if(innBox)await innBox.clear();
};


let combatBox=null,combatReady=null;
async function ensureCombatDice3D(){
 if(combatBox)return combatBox;
 if(combatReady)return combatReady;
 combatReady=(async()=>{
  await waitForDiceHostSelector("#combatDiceHost");
  const instance=await combatInstance("#combatDiceHost","alea-combat-dice-canvas");
  await instance.init();
  combatBox=instance;
  combatBox.show();
  // Let responsive layout settle before sizing the 3D world.
  await nextFrame();
  combatBox.resizeWorld?.();
  await nextFrame();
  return combatBox;
 })().catch(error=>{
  combatReady=null;combatBox=null;
  console.warn("Combat DiceBox unavailable; fallback remains active",error);
  document.getElementById("combatDiceHost")?.classList.add("unavailable");
  throw error;
 });
 return combatReady
}
async function combatInstance(container,id){
  const DiceBox=await loadDiceBox();
  const appPath=new URL(".",document.baseURI).pathname;
  return new DiceBox({
   container,
   id,
   assetPath:appPath+"alea-dicebox-assets-v1.1.4/assets/dice-box/",
   origin:window.location.origin,
   theme:"default",
   themeColor:"#d8bd82",
   // Slightly smaller than the general dice tray: natural proportions over hexes.
   scale:4.3,
   enableShadows:true,
   shadowTransparency:.72,
   lightIntensity:1.15,
   spinForce:7,
   throwForce:5,
   gravity:1,
   offscreen:false
  });
}
// A second physics surface is allocated only for simultaneous weapon and
// bonus dice. Identical dice (including T3 played on T6) retain their group.
let bonusReady=null,bonusBox=null;
async function ensureBonus(){
 if(!bonusReady)bonusReady=(async()=>{
  const instance=await combatInstance('#combatBonusHost','alea-bonus-dice-canvas');
  await instance.init();
  bonusBox=instance;
  return instance;
 })().catch(error=>{bonusReady=null;throw error});
 return bonusReady;
}
window.alea3dCombatPrepare=async()=>{
 try{
  document.getElementById("combatDiceHost")?.classList.remove("unavailable");
  await ensureCombatDice3D()
 }catch(_){}
};
window.alea3dCombatRoll=async(notation,split=false)=>{
 const host=await waitForDiceHostSelector("#combatDiceHost");
 host.classList.remove("unavailable");
 const b=await ensureCombatDice3D();
 if(split&&notation.length===2){
  const bonus=await ensureBonus();
  b.show();bonus.show();
  await nextFrame();
  b.resizeWorld?.();bonus.resizeWorld?.();
  await nextFrame();
  const results=await Promise.all([b.roll([notation[0]],{newStartPoint:true}),bonus.roll([notation[1]],{newStartPoint:true})]);
  return results.flat()
 }
 b.show();
 // Layout first, renderer/physics resize second, animation last.
 await nextFrame();
 b.resizeWorld?.();
 await nextFrame();
 return b.roll(notation,{newStartPoint:true})
};
window.alea3dCombatClear=async()=>{
 await Promise.all([combatBox?.clear(),bonusBox?.clear()])
};

window.aleaCombatDiceLanding={readPaintedDice,placeLandingLabel};
