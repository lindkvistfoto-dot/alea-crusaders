const labels={equipment:'Utrustning',weapons:'Vapen',armor:'Rustning',shields:'Sköldar',projectiles:'Projektiler',artifacts:'Artefakter'};
const fields=[...Object.keys(labels),'coins','currentEquipment'];
const revision=c=>Number(c?.inventoryRevision)||0;
const recipients=()=>centralReady?chars.filter(c=>c._dbId&&!c.isNpc):[];
const heroName=c=>c.identity?.namn||c.name||'Namnlös';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

// Only advance inventory fields in the dirty-check baseline. A gift must
// never mark pending skill, portrait or other unrelated edits as saved.
export function mergeInventory(c,fingerprint,incoming){
 if(revision(incoming)<=revision(c))return null;
 const baseline=fingerprint?JSON.parse(fingerprint):null;
 let conflict=false;
 for(const field of fields){
  const before=baseline?.data[field],next=incoming[field],local=c[field];
  if(next==null)continue; // old sheets may omit whole sections
  if(!baseline||equal(local,before))c[field]=next;
  else if(!equal(before,next)&&!equal(local,next)){
   // Awarding gear appends rows. Keep unsaved edits to existing rows.
   if(Array.isArray(next)&&Array.isArray(local)&&Array.isArray(before)&&equal(next.slice(0,before.length),before)){
    c[field]=local.concat(next.slice(before.length));
   }else{
    c[field]=next;
    conflict=true;
   }
  }
  if(baseline)baseline.data[field]=next;
 }
 c.inventoryRevision=revision(incoming);
 if(baseline)baseline.data.inventoryRevision=c.inventoryRevision;
 return {fingerprint:baseline?JSON.stringify(baseline):null,conflict};
}

async function flush(people){
 for(const person of people){
  if(!recipients().includes(person))throw Error('Kampanjen ändrades. Öppna rollpersonen igen.');
  if(canEditCharacter(person))await syncCharacterToCentral(person);
 }
}

// Reuse the lightweight revision check in the sheet's existing live read.
// No inventory data travels unless someone actually gave or awarded gear.
async function refresh(people=recipients()){
 const roster=chars,campaign=centralCampaignId;
 if(!centralReady||!campaign||!people.length)return;
 const ids=people.map(c=>c._dbId).join(',');
 const select=['id','inventoryRevision:data->inventoryRevision',...fields.map(k=>k+':data->'+k)].join(',');
 const rows=await dbJson('characters?campaign_id=eq.'+encodeURIComponent(campaign)+'&id=in.('+encodeURIComponent(ids)+')&select='+select,
  {signal:AbortSignal.timeout(8000)});
 if(!centralReady||campaign!==centralCampaignId||chars!==roster)return;
 for(const row of rows){
  const c=people.find(person=>person._dbId===row.id);
  if(!c||!chars.includes(c))continue;
  const old=centralCharacterSnapshots.get(row.id);
  const updated=mergeInventory(c,old,row);
  if(!updated)continue;
  if(updated.fingerprint)centralCharacterSnapshots.set(row.id,updated.fingerprint);
  if(c===current){
   if(editing&&grundSnapshot)mergeInventory(grundSnapshot,old,row);
   if(!editing){
    renderEquipment();renderWeapons();renderItemSpellTable();
    if(!document.getElementById('currentEquipmentModal')?.classList.contains('hidden'))renderCurrentEquipment();
   }
  }
  if(updated.conflict)showBackupToast('Samtidig ändring. Kontrollera utrustningen på rollformuläret.');
  else if(c.ownerId===activeUser()?.id)showBackupToast('Utrustningen för '+heroName(c)+' har uppdaterats.');
  window.aleaCharacterDrawerRefresh?.();
 }
}

function check(rows){
 const changed=recipients().filter(c=>rows.some(row=>row.id===c._dbId&&revision(row)>revision(c)));
 if(changed.length)void refresh(changed).catch(()=>{}); // retried on next live read
}

export function giftChoices(c){
 const result=[],stacks=new Map(),reserved=new Map();
 for(const weapon of c.weapons||[]){
  const key=weapon.projectileKey||weapon.projectile_key;
  if(key&&weapon.weaponCategory==='thrown')reserved.set(key,(reserved.get(key)||0)+1);
 }
 const worn=new Set(Object.values(c.currentEquipment||{}).map(slot=>slot?.itemId).filter(Boolean));
 for(const [group,label] of Object.entries(labels)){
  (c[group]||[]).forEach((item,index)=>{
   let count=group==='equipment'?Number(item?.count??item?.quantity??1):group==='projectiles'?Number(item?.count):1;
   if(typeof item?.name!=='string'||!item.name.trim()||!Number.isSafeInteger(count)||count<=0)return;
   if(group==='projectiles'){
    const key=item.projectileKey||item.projectile_key,held=Math.min(count,reserved.get(key)||0);
    reserved.set(key,(reserved.get(key)||0)-held);
    count-=held;
    if(!count)return;
   }
   const key=group==='equipment'?JSON.stringify(Object.keys(item).sort()
    .filter(k=>!['equipId','quantity','count'].includes(k)).map(k=>[k,item[k]])):null;
   let choice=stacks.get(key);
   if(!choice){
    choice={group,label,index,item:structuredClone(item),count:0,free:0};
    result.push(choice);
    if(key)stacks.set(key,choice);
   }
   choice.count+=count;
   choice.free+=count-(worn.has(item.equipId)?1:0);
  });
 }
 return result;
}

function openGift(){
 const source=current;
 if(!canEditCharacter(source)||editing||!recipients().includes(source))return;
 const targets=recipients().filter(c=>c!==source),choices=giftChoices(source);
 if(!targets.length)return alert('Det saknas en annan rollperson i kampanjen.');
 if(!choices.length)return alert('Det finns ingen utrustning att ge bort.');
 const campaign=centralCampaignId,account=activeUser()?.id,rev=revision(source);
 const valid=()=>current===source&&campaign===centralCampaignId&&account&&account===activeUser()?.id&&canEditCharacter(source)&&!editing;
 const dialog=document.createElement('dialog');
 dialog.className='character-gift';
 dialog.setAttribute('aria-labelledby','characterGiftTitle');
 dialog.innerHTML=`<form>
  <h2 id="characterGiftTitle">Ge utrustning</h2>
  <label>Föremål<select name="gear" required></select></label>
  <label>Antal<input name="amount" type="number" min="1" step="1" inputmode="numeric" value="1" required></label>
  <label>Till rollperson<select name="recipient" required><option value="">Välj mottagare…</option></select></label>
  <p role="status"></p><p role="alert"></p>
  <footer><button type="button" class="btn">Avbryt</button><button type="submit" class="btn primary">Ge bort</button></footer>
 </form>`;
 const form=dialog.querySelector('form'),{gear,recipient,amount}=form.elements;
 const cancel=form.querySelector('button'),status=form.querySelector('[role=status]'),error=form.querySelector('[role=alert]');
 for(const [i,x] of choices.entries()){
  const magic=x.item.isMagical||x.item.magic?.enabled?'✦ ':'';
  gear.add(new Option(x.label+' · '+magic+x.item.name+(x.count>1?' × '+x.count:'')+(x.free<x.count?' (utrustad)':''),i));
 }
 for(const target of targets)recipient.add(new Option(heroName(target),target._dbId));
 function preview(){
  const choice=choices[gear.value],n=amount.valueAsNumber;
  const target=targets.find(c=>c._dbId===recipient.value);
  status.textContent=heroName(source)+' ger '+(Number.isInteger(n)?n:0)+' × '+choice.item.name+
   (target?' till '+heroName(target):'')+'.'+(n>choice.free?' Föremålet tas av automatiskt.':'');
 }
 gear.onchange=()=>{
  amount.max=choices[gear.value].count;
  amount.value=1;amount.readOnly=Number(amount.max)===1;
  preview();
 };
 gear.onchange();
 recipient.onchange=amount.oninput=preview;
 let busy=false;
 cancel.onclick=()=>dialog.close();
 dialog.oncancel=e=>{if(busy)e.preventDefault()};
 const guard=setInterval(()=>{if(!valid()||!recipients().includes(source))dialog.close()},500);
 dialog.onclose=()=>{clearInterval(guard);dialog.remove()};
 form.onsubmit=async event=>{
  event.preventDefault();
  if(busy)return;
  const choice=choices[gear.value],target=targets.find(c=>c._dbId===recipient.value),n=amount.valueAsNumber;
  if(!target||!Number.isInteger(n)||n<1||n>choice.count)return;
  busy=true;
  for(const control of form.elements)control.disabled=true;
  try{
   if(!valid())throw Error('Kampanjen eller rollpersonen har ändrats.');
   await flush([source,target]);
   if(!valid()||!recipients().includes(source)||!recipients().includes(target)||
      rev!==revision(source)||!equal(source[choice.group]?.[choice.index],choice.item)){
    throw Error('Utrustningen har ändrats. Öppna Ge utrustning igen.');
   }
   await dbJson('rpc/give_character_equipment',{method:'POST',body:JSON.stringify({
    p_campaign:campaign,p_from:source._dbId,p_to:target._dbId,p_group:choice.group,
    p_index:choice.index,p_expected:choice.item,p_amount:n,p_revision:rev
   })});
   dialog.close();
   if(campaign!==centralCampaignId||account!==activeUser()?.id)return;
   try{
    await refresh([source,target]);
    showBackupToast(n+' × '+choice.item.name+' har överlämnats till '+heroName(target)+'.');
   }catch{alert('Gåvan är överlämnad. Ladda om sidan för att se den nya utrustningen.')}
  }catch(e){
   error.textContent=e.message||'Kunde inte ge bort föremålet.';
   if(valid())void refresh([source,target]).catch(()=>{});
  }finally{
   busy=false;
   for(const control of form.elements)control.disabled=false;
  }
 };
 document.body.append(dialog);
 dialog.showModal();
}

function render(){
 for(const id of ['equipmentPanel','weaponsPanel']){
  const panel=document.getElementById(id);
  if(!panel)continue;
  let button=panel.querySelector('.give-equipment');
  if(!button){
   button=document.createElement('button');
   button.type='button';button.className='smallbtn give-equipment';button.textContent='Ge utrustning';
   button.onclick=openGift;
   panel.prepend(button);
  }
  button.hidden=editing||!current?._dbId||current.isNpc||!canEditCharacter(current);
 }
}
export const gifts={recipients,flush,refresh,check,render};
