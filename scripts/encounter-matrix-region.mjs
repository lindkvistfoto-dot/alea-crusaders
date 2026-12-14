// One independent observer for the GM and each player in the mixed DEV trial.
// Count only actions in the measured window. Keep no addresses or credentials.
import {isEuropeanRay} from './step28-region.mjs';

export function followMatrix(page,origin,gm){
  let invalid=0,reads=0,failed=0;
  const counts={move:0,dice:0,loss:0,turn:0};
  const paths=new Map([['POST /rest/v1/rpc/move_adventure_combatant','move'],
    ['POST /rest/v1/rpc/share_adventure_roll','dice'],['POST /rest/v1/combat_log','loss'],
    ['PATCH /rest/v1/combat_instances','turn']]);
  function relevant(request){
    const u=new URL(request.url());
    if(u.origin!==origin)return;
    const key=request.method()+' '+u.pathname;
    if(gm)return paths.get(key);
    if(key==='POST /rest/v1/rpc/encounter_sync'||key==='POST /rest/v1/rpc/encounter_board')return 'read';
  }
  page.on('requestfailed',r=>{if(relevant(r))failed++;});
  page.on('response',response=>{
    const kind=relevant(response.request());
    if(!kind)return;
    if(!isEuropeanRay(response.headers()['cf-ray'])||!response.ok())invalid++;
    if(gm)counts[kind]++;else reads++;
  });
  return ()=>({gm,counts,reads,invalid,failed,valid:!invalid&&!failed&&
    (gm?counts.move===32&&counts.dice===12&&counts.turn===12&&counts.loss===12:reads>0)});
}
