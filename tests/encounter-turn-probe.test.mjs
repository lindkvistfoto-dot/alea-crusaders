import {afterEach,expect,it,vi} from 'vitest';
import {watchTurns,matchFrame} from '../scripts/encounter-turn-probe.mjs';

afterEach(()=>vi.unstubAllGlobals());

function badge(id,source='board',visibility='visible'){
  return {visibility,getBoundingClientRect:()=>({width:24}),closest:key=>
    key==='[data-token-id]'?{dataset:{tokenId:id}}:source==='push'?{}:null};
}
function instrument(){
  let notify;
  const frames=[],badges=[];
  vi.stubGlobal('requestAnimationFrame',cb=>frames.push(cb));
  vi.stubGlobal('getComputedStyle',node=>node);
  vi.stubGlobal('MutationObserver',class {constructor(cb){notify=cb;}observe(){}});
  vi.stubGlobal('window',{});
  vi.stubGlobal('document',{hidden:false,querySelector:()=>({}),querySelectorAll:()=>badges,addEventListener(){}});
  watchTurns();
  return {render(...nodes){badges.splice(0,badges.length,...nodes);notify();},
    paint(){frames.splice(0).forEach(cb=>cb());},samples:window.aleaTurnProbe.samples};
}

it('records the actual badge once whichever delivery path wins and ignores hidden or stale actors',()=>{
  const {render,paint,samples}=instrument();
  render(badge('a'));
  paint();paint();
  render(badge('a'),badge('b','board','hidden'));
  paint();paint();
  expect(samples.map(s=>s.actor)).toEqual(['a']);
  render(badge('a','board','hidden'),badge('b','push'));
  paint();render(badge('b'));paint();
  expect(samples.map(s=>s.source)).toEqual(['board','push']);
  const start=samples[1].received;
  expect(matchFrame({kind:'turn',start,turn:'b'})).toBe(samples[1]);
  expect(matchFrame({kind:'turn',start:start+1,turn:'b'})).toBe(false);
  expect(matchFrame({kind:'turn',start,turn:'unrelated'})).toBe(false);
});

it('rejects a transient or ambiguous turn and a hidden player document',()=>{
  const {render,paint,samples}=instrument();
  render(badge('a'),badge('b'));paint();paint();
  render(badge('b'));paint();render();paint();
  document.hidden=true;
  render(badge('a'));paint();paint();
  expect(samples).toEqual([]);
});
