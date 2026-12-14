import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect, it} from 'vitest';

const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const app = read('legacy/app.js');
const lighting = read('features/map/kartakademin.js');
const guard = app.slice(app.indexOf('function isAdventurePlayerRaster('), app.indexOf('async function toggleAdventurePreview('));
const sync = lighting.slice(lighting.indexOf('const fireByMap='), lighting.indexOf('\nfunction ', lighting.indexOf('async function syncCampaign(')));

it('uses discovery baked into the current player image and masks every other image in the lighting view', async () => {
  const map = {id:'first', image_url:'blob:protected'};
  const masks = [];
  const renderer = {update:(_config, _areas, _positions, fullRaster) => masks.push(fullRaster)};
  const scope = {
    manager:false, current:null, activeCampaignMap:map, adventureProjectionUrl:map.image_url,
    document:{getElementById:() => ({classList:{contains:() => false}})},
    clearCampaign:() => {}, load:async () => ({config:{pixelsPerMeter:30,lights:[]}, positions:[]}),
    mount:() => ({renderer,ready:Promise.resolve(renderer)}), adventureCameraFrame:() => {},
    window:{}, console
  };
  runInNewContext('function adventureCanManage(){return manager}\n'+guard+
    '\nwindow.isAdventurePlayerRaster=isAdventurePlayerRaster;\n'+sync+'\nthis.refresh=syncCampaign;this.fire=setFire;', scope);
  const explored = [{status:'explored'}];
  await scope.refresh(map,explored);
  scope.fire(map.id,true,[{radiusPixels:90}]);
  await scope.refresh({...map,image_url:'blob:another'},explored);
  await scope.refresh({...map,id:'another'},explored);
  scope.fire('another',true,[{radiusPixels:60}]);
  scope.manager = true;
  await scope.refresh(map,explored);
  await scope.refresh(map,[]);
  expect(masks).toEqual([true,true,false,false,false,false,true]);
});
