// Server-confirmed initiative needs faces we can prescribe. Attack rolls
// still use the established DiceBox; this renderer never decides a result.
const ivory={name:'Alea initiative',background:'#ded1a6',foreground:'#272418',outline:'none',texture:'none',material:'plastic'};
const active=new WeakMap();

function disposeRoll(state){
 if(!state||state.stopped)return;
 state.stopped=true;
 state.cancel?.();
 const box=state.box;
 if(!box)return;
 box.running=false;
 // A scheduled draw may already be queued inside the pinned upstream roller.
 setTimeout(()=>{
  box.scene?.traverse?.(node=>{
   node.geometry?.dispose?.();
   const materials=Array.isArray(node.material)?node.material:[node.material];
   for(const material of materials){
    material?.map?.dispose?.();
    material?.bumpMap?.dispose?.();
    material?.dispose?.();
   }
  });
  box.renderer?.dispose?.();
  box.renderer?.forceContextLoss?.();
 },220);
 box.renderer?.domElement?.remove();
}

export function cancelRecordedInitiative(stage){
 const state=active.get(stage);
 disposeRoll(state);
 active.delete(stage);
}
export function recordedDiceNotation(faces){
 if(!Array.isArray(faces)||!faces.length||faces.length>20||!faces.every(face=>Number.isInteger(face)&&face>=1&&face<=10)){
  throw new Error('Ogiltiga sparade T10-resultat.');
 }
 return faces.length+'d10@'+faces.join(',');
}
export function recordedDiceColors(faces,colors){
 return faces.map((_,index)=>typeof colors?.[index]==='string'&&/^#[\da-f]{6}$/i.test(colors[index])
  ?colors[index].toLowerCase():ivory.background)
}
async function setRecordedDicePalette(box,colors){
 if(!colors.some(color=>color!==ivory.background))return;
 const initialColor=box.colorData;
 const themes=new Map(await Promise.all([...new Set(colors)].map(async background=>{
  const [r,g,b]=background.slice(1).match(/../g).map(value=>parseInt(value,16));
  const foreground=(.2126*r+.7152*g+.0722*b)>=135?'#211a11':'#fff5d8';
  return [background,await box.DiceColors.makeColorSet({...ivory,name:'Alea initiative '+background,background,foreground})]
 })));
 // Pinned dice-box-threejs 0.0.12 creates dice in notation order and reuses
 // the meshes after simulation. Set their texture before the first spawn.
 const spawn=box.spawnDice.bind(box);
 box.spawnDice=(vector,reuse=false)=>{
  if(reuse)return spawn(vector,reuse);
  const theme=themes.get(colors[box.diceList.length])||initialColor;
  box.colorData=theme;
  box.DiceFactory.applyColorSet(theme);
  try{return spawn(vector,reuse)}
  finally{
   box.colorData=initialColor;
   box.DiceFactory.applyColorSet(initialColor)
  }
 };
}
export async function playRecordedInitiative(stage,faces,colors){
 const notation=recordedDiceNotation(faces);
 if(stage.id!=='combatRecordedInitiativeDice'||!stage.isConnected)throw new Error('Initiativets spelplan är inte synlig.');
 cancelRecordedInitiative(stage);
 const state={box:null,stopped:false,cancel:null};
 active.set(stage,state);
 const cancelled=new Promise((_,reject)=>{state.cancel=()=>reject(new Error('Initiativvisningen avbröts.'));});
 const play=async()=>{
  const {default:DiceBox}=await import('@3d-dice/dice-box-threejs');
  if(state.stopped||!stage.isConnected)throw new Error('Initiativets spelplan är inte synlig.');
  stage.dataset.renderer='threejs';
  const box=new DiceBox('#combatRecordedInitiativeDice',{
   theme_customColorset:ivory, sounds:false, shadows:false,
   baseScale:Math.max(28,Math.min(66,Math.min(stage.clientWidth,stage.clientHeight)*.19)), light_intensity:.85,
   iterationLimit:480
  });
  state.box=box;
  // Upstream registers a permanent window listener per box. This is a fixed
  // one-shot stage; CSS sizes its canvas and the stage is discarded at transfer.
  box.resizeWorld=()=>{};
  await box.initialize();
  if(state.stopped||!stage.isConnected)throw new Error('Initiativets spelplan är inte synlig.');
  await setRecordedDicePalette(box,recordedDiceColors(faces,colors));
  if(state.stopped||!stage.isConnected)throw new Error('Initiativets spelplan är inte synlig.');
  const result=await box.roll(notation);
  const landed=(result?.sets||[]).flatMap(set=>set.rolls||[]).map(die=>die.value);
  if(landed.length!==faces.length||landed.some((face,index)=>face!==faces[index])){
   throw new Error('Tärningsvisningen stämde inte med sparat initiativ.');
  }
  return landed;
 };
 let timer;
 const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Initiativets 3D-visning tog för lång tid.')),7200)});
 try{
  return await Promise.race([play(),cancelled,timeout]);
 }catch(error){
  if(active.get(stage)===state)cancelRecordedInitiative(stage);
  throw error;
 }finally{clearTimeout(timer)}
}
if(typeof window!=='undefined'){
 window.aleaPlayRecordedInitiative=playRecordedInitiative;
 window.aleaCancelRecordedInitiative=cancelRecordedInitiative;
}
