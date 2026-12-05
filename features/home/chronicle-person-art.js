// Both stories have already been approved for publication. The shoulder
// image is the same base art used by Aktuell utrustning, and can only come
// from the active campaign roster already returned to this signed-in user.
// Never query a different campaign, publish the image, or use a map token.
const subjects = Object.freeze({
  'arcane-hero-class-evalin': ['Evalin Hugger', 'Evalin Hugger från Caddo'],
  'arcane-hero-class-lyra': ['Lyra Gråväv'],
});
const allowedDataImage = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function personArt(storyId, roster) {
  if (!Object.hasOwn(subjects, storyId) || !Array.isArray(roster)) return null;
  const matches = roster.filter(character => character?._dbId &&
    subjects[storyId].includes(character.identity?.namn?.trim()));
  if (matches.length !== 1) return null;
  const art = matches[0].figureImages?.base;
  return typeof art === 'string' && allowedDataImage.test(art) ? art : null;
}
