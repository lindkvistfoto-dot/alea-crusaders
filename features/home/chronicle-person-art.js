// Reviewed stories only. The shoulder
// image is the same base art used by Aktuell utrustning, and can only come
// from the active campaign roster already returned to this signed-in user.
// Never query a different campaign, publish the image, or use a map token.
const subjects = Object.freeze({
  'arcane-hero-class-evalin': ['Evalin Hugger', 'Evalin Hugger från Caddo'],
  'arcane-hero-class-lyra': ['Lyra Gråväv'],
  'arcane-hero-class-astrid': ['Astrid Eldhjärta'],
});
const allowedDataImage = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function personArt(storyId, roster) {
  if (!Object.hasOwn(subjects, storyId) || !Array.isArray(roster)) return null;
  const matches = roster.filter(character => character?._dbId &&
    subjects[storyId].includes(character.identity?.namn?.trim()) &&
    (storyId!=='arcane-hero-class-astrid'||character._dbId===newsSubjects[storyId]));
  if (matches.length !== 1) return null;
  const art = matches[0].figureImages?.base;
  return typeof art === 'string' && allowedDataImage.test(art) ? art : null;
}

// Text lives on the exact character record, not on a name match. Never
// substitute background/lifeGoal, local cache, an NPC, or another campaign.
export const skeletonVillageNewsCampaign = '846e8089-24da-4825-af34-32903117152a';
const newsSubjects = Object.freeze({
  'arcane-hero-class-astrid': 'e8b28cfa-98ac-4e70-b610-1062685e7b94',
  'arcane-hero-class-evalin': 'd6310877-52e8-41c0-b2e5-bd81d5a50bbf',
  'arcane-hero-class-lyra': '46a932b6-3ccc-45e6-9f84-7bde457affd3',
});
export function personNews(storyId, campaign, roster) {
  if(campaign!==skeletonVillageNewsCampaign||!Object.hasOwn(newsSubjects,storyId)||!Array.isArray(roster))return null;
  const rows=roster.filter(character=>character?._dbId===newsSubjects[storyId]&&character.isNpc!==true);
  const copy=rows.length===1&&typeof rows[0].newsText==='string'?rows[0].newsText.slice(0,6000).trim():'';
  if(!copy)return null;
  const paragraphs=copy.split(/\r?\n[\t ]*\r?\n+/).map(p=>p.trim()).filter(Boolean);
  return {headline:paragraphs.length>1?paragraphs.shift():null,paragraphs};
}
