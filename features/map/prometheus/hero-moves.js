// The combatant's source type identifies a player character. An allied NPC
// can share a side, controller and even the same rig with a player character.
const heroMoves=new Set(['victory','spear-flourish']);
export const isHeroMove=id=>heroMoves.has(id);
export const canUseMotion=(id,sourceType)=>!isHeroMove(id)||sourceType==='character';
