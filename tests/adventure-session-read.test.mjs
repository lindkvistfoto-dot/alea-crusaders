import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it,vi} from 'vitest';

const script=readFileSync(new URL('../features/chronicle/sessions.js',import.meta.url),'utf8');
const readActive=script.slice(script.indexOf('async function refreshActive('),script.indexOf('window.aleaReadAdventureSession='));

it.each(['map','campaign'])('discards an old meeting read after a %s change',async change=>{
  let finish;
  const sessionChanged=vi.fn();
  const sandbox={centralCampaignId:'old',activeGameSession:null,renderButton:vi.fn(),
    dbJson:()=>new Promise(resolve=>{finish=resolve;}),
    window:{aleaAdventureFigures:{sessionChanged},aleaCurrentGameSessionId:'current-session'}};
  runInNewContext(readActive,sandbox);
  let sameView=true;
  const pending=sandbox.refreshActive({current:()=>sameView});
  if(change==='campaign')sandbox.centralCampaignId='new';
  else sameView=false;
  finish([{id:'old-session',campaign_id:'old',status:'active'}]);
  expect(await pending).toBeNull();
  expect(sandbox.window.aleaCurrentGameSessionId).toBe('current-session');
  expect(sessionChanged).not.toHaveBeenCalled();
});
