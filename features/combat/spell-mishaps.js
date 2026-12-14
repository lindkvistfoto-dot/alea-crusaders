// Expert, Magi s. 8. One roll per failed cast, even for an item with multiple effects.
// Saving both dice and adjudication keeps old results stable on reload.
import {total} from './spell-grades.js';

const fears=[
  'Agorafobi (öppna områden)', 'Klaustrofobi (instängdhet)', 'Demofobi (folkmassor)',
  'Ailurofobi (kattdjur)', 'Entemofobi (insekter)', 'Ofiofobi (ormar)',
  'Skotofobi (mörker)', 'Dendrofobi (träd)', 'Talassofobi (havet)', 'Xenofobi (främlingar)'
];
const count=(n,one,many)=>n+' '+(n===1?one:many);
const days=n=>count(n,'dag','dagar');
function reaction(data){
  const binding=data.magic_binding||{};
  if(binding.kind==='damage'||binding.requires_resistance===true)return 'harmful';
  if(binding.kind==='heal'||['spell_oka','spell_flyga','spell_luftvag','spell_jordvag','spell_oppna'].includes(binding.code))return 'benign';
  // A spell's school or the target's side cannot establish its intended effect.
  return 'decide';
}
async function table(actor,data,eg,die){
  const roll=await die(20,'Snedtändning');
  const sum=roll+eg;
  const outcome={roll,eg,sum};
  if(sum<=5){
    const reduced=Math.ceil(eg/2);
    return {...outcome,kind:'half',reduced,
      text:'Det avsedda målet träffas med EG '+reduced+'. SL avgör den halverade effekten.'};
  }
  if(sum<=15){
    const mode=sum<=11?'injury':reaction(data);
    const rebound='Kastaren drabbas av hela effekten utan motståndsslag.';
    if(mode==='harmful')return {...outcome,kind:'rebound',text:rebound};
    const minutes=await die(8,'Medvetslöshet i minuter');
    let text='Kastaren förlorar '+eg+' KP från totala KP och blir medvetslös i '+count(minutes,'minut','minuter')+'.';
    if(mode==='injury')return {...outcome,kind:mode,kpLoss:eg,minutes,text};
    const hours=await die(8,'Blindhet i timmar');
    text+=' Blind i '+count(hours,'timme','timmar')+'.';
    if(mode==='decide')return {...outcome,kind:'decide',alternative:{kpLoss:eg,minutes,hours},
      text:'SL avgör avsikten. Negativ effekt → '+rebound+' Positiv eller neutral effekt → '+text};
    return {...outcome,kind:'injury_blind',kpLoss:eg,minutes,hours,text};
  }
  if(sum<=18){
    const duration=await die(8,sum===18?'Förlamning i dagar':'Stumhet i dagar');
    if(sum===18)return {...outcome,kind:'paralysis',days:duration,
      text:'Helt förlamad i '+days(duration)+'. Kastaren kan tala men all magi är spärrad.'};
    return {...outcome,kind:'mute',days:duration,text:'Stum i '+days(duration)+'. Endast symbolism fungerar.'};
  }
  if(sum===19){
    const loss=await die(4,'Hjärnskada');
    return {...outcome,kind:'brain_injury',loss,
      text:'Hjärnskada. Sänk INT och varje INT-baserad färdighet med '+loss+'. Glöm '+count(loss,'besvärjelse','besvärjelser')+
      '. Någon annan kan återställa INT med HELA E6. Förlorade färdigheter och besvärjelser kräver ny träning och studier.'};
  }
  const duration=await die(8,'Minnesförlust i dagar');
  const race=String(actor?.state?.race_name||actor?.state?.race_id||actor?.race_name||'')
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const forest=/\b(?:skogsalv|skogslevande alvfolk|skogsalver)\b/.test(race);
  const grey=/\bgraalv(?:er)?\b/.test(race);
  let phobia;
  do{
    phobia=await die(10,phobia?'Fobi · omslag':'Fobi');
  }while((phobia===8&&forest)||(phobia===9&&grey));
  const months=await die(8,'Fobins varaktighet i månader');
  const exception=phobia===8?' Skogslevande älvfolk slår om.':phobia===9?' Gråalver slår om.':'';
  return {...outcome,kind:'amnesia',days:duration,phobia,months,
    text:'Total minnesförlust i '+days(duration)+'. Kastaren behöver hjälp och kan varken använda färdigheter eller besvärjelser. '+
      fears[phobia-1]+' i '+count(months,'månad','månader')+'. HELA hjälper inte mot något av tillstånden.'+exception};
}

async function combatDie(sides,label,actor){
  const result=await globalThis.combatRollDice([{qty:1,sides}],label,{kind:'fumble',roller:actor});
  return result?.rolls?.[0]?.value;
}
export async function resolve(actor,data,result,roll=combatDie){
  if(result.outcome!=='fumble'||result.interrupted||result.mishap)return;
  const dice=[];
  const eg=total(data);
  const die=async(sides,label)=>{
    if(dice.length>=24)throw Error('För många omslag.');
    const value=await roll(sides,label,actor);
    if(!Number.isInteger(value)||value<1||value>sides)throw Error('Ogiltigt tärningsvärde.');
    dice.push({sides,value,label});
    return value;
  };
  result.gm_resolution_required=true;
  try{
    if(!Number.isSafeInteger(eg)||eg<1)throw Error('Ogiltig effektgrad.');
    const entry=await table(actor,data,eg,die);
    const follow=dice.slice(1).map(d=>d.label+' (T'+d.sides+') '+d.value).join(' · ');
    const heading='Snedtändning · T20 ('+entry.roll+') + EG '+eg+' = '+entry.sum;
    result.mishap={...entry,dice,heading,follow,
      message:[heading,follow,entry.text,'SL tillämpar följderna.'].filter(Boolean).join(' · ')};
  }catch(error){
    // Never abort a paid cast or re-roll a completed die after a presentation error.
    console.warn('Snedtändning behöver slutföras av SL',error);
    const heading='Snedtändning · EG '+eg;
    const follow=dice.map(d=>d.label+' T'+d.sides+' = '+d.value).join(' · ');
    const text='SL slutför tabellslaget med de sparade värdena.';
    result.mishap={kind:'manual',eg,dice,heading,follow,text,message:[heading,follow,text].filter(Boolean).join(' · ')};
  }
}
globalThis.aleaMishaps={resolve};
