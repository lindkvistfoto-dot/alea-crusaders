// A role identifies a slot, never a restriction on the item in it.
// Saves, combat RPCs, hit locations and rig bindings keep anatomical keys.
globalThis.aleaArmRoles=(()=>{
 const left='leftHand',right='rightHand';
 const opposite=slot=>slot===left?right:left;
 function parse(value){
  const key=String(value??'').normalize('NFC').trim().toLowerCase().replace(/[\s_-]/g,'');
  if(/^(v|vä|vänster|vanster|left|l)(hand|hänt|hant|arm|hänthet)?$/.test(key))return left;
  if(/^(h|hö|höger|hoger|right|r)(hand|hänt|hant|arm|hänthet)?$/.test(key))return right;
  return null;
 }
 function explicit(c){
  const eq=c?.currentEquipment;
  return [c?.derived?.Svärdshand,eq?.mainHand,eq?.primaryHand,eq?.dominantHand,
   c?.mainHand,c?.primaryHand,c?.dominantHand,c?.dominant_hand].map(parse).find(Boolean);
 }
 function resolve(c){
  const chosen=explicit(c);
  if(chosen)return chosen;
  const {leftHand:l,rightHand:r}=c?.currentEquipment||{};
  if(l?.kind==='weapon'&&r?.kind==='weapon'&&l.itemId===r.itemId&&Number(l.hands)===2)
   return parse(l.primaryHand)||parse(r.primaryHand)||right;
  if((l?.kind==='weapon')!==(r?.kind==='weapon'))return l?.kind==='weapon'?left:right;
  if((l?.kind==='shield')!==(r?.kind==='shield'))return l?.kind==='shield'?right:left;
  return right;
 }
 const side=slot=>slot===left?'Vänster':'Höger';
 const label=(main,slot)=>slot===main?'Svärdsarm':'Sköldarm';
 function change(c,next){
  if(next!==left&&next!==right)return;
  const main=resolve(c),eq=c.currentEquipment;
  if(eq&&main!==next){
   const move=ref=>{
    if(!ref||!parse(ref.primaryHand))return ref;
    return {...ref,primaryHand:opposite(parse(ref.primaryHand))};
   };
   [eq.leftHand,eq.rightHand]=[move(eq.rightHand)??null,move(eq.leftHand)??null];
  }
  (c.derived??={}).Svärdshand=side(next);
 }
 return Object.freeze({explicit,resolve,side,opposite,label,change});
})();
