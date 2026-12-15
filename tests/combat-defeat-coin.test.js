import {describe,expect,it} from 'vitest';
import {coinMarkup,defeatCoinTracker,defeatMs,rippleRings} from '../features/combat/defeat-coin.js';

const guard=(extra={})=>({id:'s',name_snapshot:'Skelettvakt 2',side:'enemies',source_type:'monster',
  visible_to_players:true,status:'active',...extra});
const dead=(extra={})=>guard({status:'dead',...extra});

describe('ARCANE defeat coin pilot',()=>{
  it('only plays a new defeat, preserving elapsed time across map repaints',()=>{
    const fx=defeatCoinTracker();
    expect(fx.observe('fight', [guard()],100).size).toBe(0);
    expect(fx.observe('fight', [dead()],150).get('s')).toBe(0);
    expect(fx.observe('fight', [dead()],200).get('s')).toBe(50);
    expect(fx.observe('fight', [dead()],150+defeatMs).size).toBe(0);
    expect(fx.observe('fight', [dead()],1200).size).toBe(0);
    expect(fx.observe('fight', [guard()],1300).size).toBe(0);
    expect(fx.observe('fight', [dead()],1400).get('s')).toBe(0);
  });
  it('does not replay on reload, reveal, role switch or map switch',()=>{
    const fx=defeatCoinTracker();
    expect(fx.observe('fight/player', [dead()],100).size).toBe(0);
    fx.observe('fight/player', [guard({visible_to_players:false})],125);
    expect(fx.observe('fight/player', [dead({visible_to_players:false})],140).size).toBe(0);
    expect(fx.observe('fight/player', [dead()],200).size).toBe(0);
    fx.observe('fight/player', [guard()],230);
    expect(fx.observe('fight/sl', [dead()],240).size).toBe(0);
    fx.observe('fight/sl', [guard()],250);
    expect(fx.observe('new-map/sl', [dead()],300).size).toBe(0);
    fx.clear();
    expect(fx.observe('new-map/sl', [dead()],400).size).toBe(0);
  });
  it('does not play on non-pilot monsters, reserves, missing art or reduced motion',()=>{
    const fx=defeatCoinTracker();
    for(const result of [{name_snapshot:'Gravgast'},{state:{in_reserve:true}},{side:'heroes'}]){
      fx.observe('fight',[guard(result)],100);
      expect(fx.observe('fight',[dead(result)],200).size).toBe(0);
    }
    fx.observe('fight',[guard()],300);
    expect(fx.observe('fight',[dead()],400,true).size).toBe(0);
    fx.observe('fight',[guard()],500);
    expect(fx.observe('fight',[dead()],600,false,false).size).toBe(0);
    expect(fx.observe('fight',[dead()],700,false,true).size).toBe(0);
  });
  it('draws two true axial rings and clips to the board',()=>{
    const at=(q,r)=>({q,r,x:3+q,y:3+r});
    expect(rippleRings(0,0,at,{width:6,height:6}).map(r=>r.length)).toEqual([1,6,12]);
    expect(rippleRings(-3,-3,at,{width:6,height:6}).map(r=>r.length)).toEqual([1,2,3]);
  });
  it('renders inert animated and resting coins',()=>{
    const a=coinMarkup('/coin.webp',{x:5,y:6},20,275,'<g class="figure"/>','<polygon/>');
    expect(a).toContain('--defeat-age:-275ms');
    expect(a).toContain('pointer-events="none"');
    expect(a).toContain('defeat-coin-fall');
    expect(coinMarkup('/coin.webp',{x:5,y:6},20)).not.toContain('defeat-coin-fall');
  });
});
