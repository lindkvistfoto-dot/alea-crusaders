import {canUseMotion} from './hero-moves.js';
import {swordForms,swordForm,readyForm} from './sword-forms.js';
import {astridRitual,rituals} from './astrid-ritual.js';

export const astridClips=[readyForm,...swordForms,...rituals];
const index=new Map(astridClips.map(c=>[c.id,c]));
export function clipAt(id,time,sourceType){
  if(!Number.isFinite(time)||time<0||!canUseMotion(id,sourceType))return;
  return index.get(id);
}

export function applyAstridClip(m,clip,t){
  if(clip.id==='victory'||clip.id==='air-path')astridRitual(m,clip.id,t);
  else swordForm(m,clip.id,t);
}
