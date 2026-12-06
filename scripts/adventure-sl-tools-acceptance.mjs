// Real native SL board in the local dual-role fixture; does not use or change any
// campaign accounts. Invoked by adventure-panels-acceptance.mjs --sl-tools.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function inspectSlTools({gm, player, mobile, output}) {
  const frameSelector='.adventure-encounter-frame';
  await gm.locator(frameSelector).waitFor();
  await player.locator(frameSelector).waitFor();
  const native=gm.frameLocator(frameSelector), playerNative=player.frameLocator(frameSelector);
  const scope=native.locator('#combatBody');
  const board=scope.locator('.slcb-toggle');
  await board.waitFor();
  await playerNative.locator('.combat-map-svg').waitFor();
  assert.equal(await playerNative.locator('.slcb-toggle').count(),0,'Player must not receive SL controls');
  const data=await scope.evaluate(async(root)=>{
    const rect=el=>{
      const r=el.getBoundingClientRect();
      return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};
    };
    const image=async(src)=>{const img=new Image();img.src=src;await img.decode();return [img.naturalWidth,img.naturalHeight];};
    const get=selector=>root.querySelector(selector);
    const dial=get('.combat-equipment-mount .arcane-mount-switch'), stats=get('.combat-turn-stats');
    const attack=get('.combat-row-attack'), css=getComputedStyle(attack).backgroundImage.match(/^url\(["']?(.*?)["']?\)$/);
    return {map:rect(get('.combat-board')),controls:rect(get('.slcb-toggle')),turn:rect(get('.combat-turn-panel')),
      dial:rect(dial),stats:rect(stats),firstTile:rect(get('.combat-turn-equip-art')),action:rect(attack),
      choices:[...dial.querySelectorAll('button')].map(rect),
      layers:await Promise.all([...dial.querySelectorAll('img')].map(el=>image(el.src))),
      actionFallbacks:await Promise.all([...root.querySelectorAll('.combat-turn-actions img.combat-row-tool-icon')].map(img=>image(img.src))),
      defaultRound:await image('./assets/combat/round-hero-battle-pilot.avif'),
      actionArt:await image(css[1])};
  });
  assert.equal(data.layers.length,4);assert.deepEqual(data.layers[0],[646,998]);
  assert.ok(data.layers.every(([w,h])=>w>0 && h>0));assert.deepEqual(data.actionArt,[560,224]);
  assert.equal(data.actionFallbacks.length,4);
  assert.ok(data.actionFallbacks.every(([w,h])=>w>0 && h>0));
  assert.ok(data.defaultRound[0]>0 && data.defaultRound[1]>0);
  assert.ok(data.dial.x>=data.stats.x && data.dial.right<=data.firstTile.x+1,'Dial must not be clipped or overlap equipment');
  assert.ok(data.dial.h>=80 && data.dial.w>=48);
  for(const r of data.choices) assert.ok(r.w>=24 && r.h>=24,'Minimum 24px pointer target');
  if(mobile) assert.ok(data.map.bottom<=data.controls.y && data.controls.bottom<=data.turn.y);
  for(const button of await scope.locator('[data-mount-mode]').all())await button.click({trial:true});
  await board.click();
  const tabs=scope.locator('.slcb-tabs'), buttons=tabs.locator('.slcb-tab');
  const probes=[];
  for(const tab of await buttons.all()){
    await tab.click();
    assert.equal(await tab.getAttribute('aria-pressed'),'true');
    const r=await tab.boundingBox();const label=await tab.innerText();
    if(mobile)assert.ok(r.height>=44 && await tabs.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label);
    probes.push({label,height:r.height});
  }
  const name=mobile?'mobile':'desktop';
  await gm.screenshot({path:path.join(output,name+'-sl-tools.png')});
  await fs.writeFile(path.join(output,name+'-sl-tools.json'),JSON.stringify({data,probes},null,2));
  await board.click();assert.equal(await board.getAttribute('aria-expanded'),'false');
}
