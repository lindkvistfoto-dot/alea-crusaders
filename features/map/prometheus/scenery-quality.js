import {presets} from './quality.js';

export const validSceneryTier=value=>['base','3d','max'].includes(value)?value:'auto';

// Resolve against each lens' own figure preset. One override must not
// change the other, the actor assets, or the renderer's lighting budget.
export function sceneryProfile(profile,choices={}){
  if(!profile)return profile;
  const follow=profile.astridMax?'max':
    profile.shadows||profile.density>presets.base3d.pixi.density?'3d':'base';
  const resolve=value=>validSceneryTier(value)==='auto'?follow:value;
  const terrainTier=resolve(choices.terrain);
  return {...profile,terrainTier,objectTier:resolve(choices.objects),terrainMax:terrainTier==='max'};
}
