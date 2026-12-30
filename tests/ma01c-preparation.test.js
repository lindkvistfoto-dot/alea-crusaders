import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {magicStage} from '../features/map/prometheus/magic-stage.js';

// Use the shared board path up to createAlly.pose. Only the SVG selectors
// are stubbed. Times are local ICARUS milliseconds, never a new combat clock.
function board(name='ELD (F)',key='rule-uuid'){
  const lyra={id:'lyra',name_snapshot:'Lyra Gråväv',source_type:'character',side:'heroes',
    visible_to_players:true,status:'active',current_kp:9,q:1,r:2};
  const action={id:'cast',combatant_id:'lyra',combat_id:'fight',round_number:1,
    action_type:'spell',slot_key:'primary',status:'planned',player_visible:true,
    source_data:{action_key:'spell_cast',casting_spell:true,spell_prepared:true,
      spell_name:name,spell_key:key,ready_round:2,magic_casting:{quick:false}}};
  const visual={isConnected:true,querySelector:()=>null,dataset:{
    icarus:'ground',preparing:'1',size:'100',castingId:'cast',castingReady:'0',sigilStart:'250'}};
  const token={isConnected:true,querySelector:selector=>selector==='[data-icarus]'?visual:null};
  const map={querySelector:selector=>selector.includes('[data-token-id="lyra"]')?token:null};
  const state={enabled:true,motion:true,viewer:'player',actors:[lyra],actions:[action],
    fight:{campaign_id:'game',id:'fight',round_number:1,active_actor_id:'lyra'},
    root:{querySelector:selector=>selector==='.combat-board .combat-map-svg'?map:null}};
  const stage=magicStage({view:()=>state,mode:'max3d'});
  const pose=now=>stage.idleActors(state,now)[0]?.data;
  stage.sync(true);
  expect(stage.stats().failed).toBe(false);
  return {stage,state,lyra,action,visual,pose};
}

describe('MA01C · Pixi 3D preparation',()=>{
  beforeEach(()=>vi.stubGlobal('CSS',{escape:String}));
  afterEach(()=>vi.unstubAllGlobals());

  it.each([
    ['ELD (F)','orb'],['Eld','orb'],['ELDVÄG','wall'],['Eldväg (F)'.normalize('NFD'),'wall'],
    ['FRAMMANA/SKICKA BORT ELEMENTAR – ELD (F)','spirit'],
    ['Frammana/skicka bort elementar - Eld','spirit'],
    ['FRAMMANA/SKICKA BORT ELEMENTAR (F)','spirit'],['Framkalla eldelementar','spirit']
  ])('matches %s on a visible Lyra', (name,kind)=>{
    const {pose}=board(name);
    expect(pose(1250)).toMatchObject({clip:'fire',preparation:{kind,age:1}});
  });

  it('uses the key only if the action lacks a label',()=>{
    expect(board('','eldvag').pose(500).preparation.kind).toBe('wall');
    expect(board('','eld').pose(500).preparation.kind).toBe('orb');
    expect(board('','frammana-skicka-bort-elementar-eld').pose(500).preparation.kind).toBe('spirit');
    expect(board('FROST','eld').pose(500).preparation).toBeUndefined();
  });

  it.each(['ELDVÄGG','ELDSKYDD','FRAMMANA/SKICKA BORT ELEMENTAR – VATTEN (F)',
    'SKICKA BORT ELDELEMENTAR','ELD (K)','JORDVÄG'])('keeps the normal pose for %s',name=>{
    const {pose}=board(name);
    expect(pose(2250).preparation).toBeUndefined();
    expect(pose(2250).charge).toBeGreaterThan(0);
  });

  it('retains the sigil clock through a round change and another actor’s turn',()=>{
    const {pose,state,visual,stage}=board();
    expect(pose(250).preparation.age).toBe(0);
    state.fight.round_number=2;
    state.fight.active_actor_id='other';
    Object.assign(visual.dataset,{castingReady:'1',sigilReady:'5950'});
    stage.sync(true);
    expect(pose(7250).preparation).toEqual({kind:'orb',age:7});
    expect(pose(13250).preparation.age).toBe(13);
  });

  it.each([
    ['hidden',b=>b.action.player_visible=false],
    ['resolved',b=>b.action.status='resolved'],['cancelled',b=>b.action.status='cancelled'],
    ['different combat',b=>b.action.combat_id='another'],
    ['different actor',b=>b.action.combatant_id='another'],
    ['new cast id',b=>b.visual.dataset.castingId=b.action.id='new'],
    ['redacted name',b=>b.action.source_data.spell_name=null],
    ['dismissal',b=>b.action.source_data.action_key='dismiss'],
    ['quick',b=>b.action.source_data.magic_casting.quick=true],
    ['removed sigil',b=>b.visual.dataset.preparing='0'],
    ['unavailable Lyra',b=>b.lyra.visible_to_players=false],
    ['other viewer',b=>b.state.viewer='other'],['reduced motion',b=>b.state.motion=false]
  ])('drops a stale visual before the next scene submission when %s',(_,edit)=>{
    const b=board();
    expect(b.pose(2250).preparation.kind).toBe('orb');
    edit(b);
    expect(b.pose(2350)?.preparation).toBeUndefined();
  });

  it('never promotes an invisible spell or an immediate cast on sync',()=>{
    const b=board();
    b.action.player_visible=false;
    b.stage.sync(true);
    expect(b.pose(2250).clip).toBe('idle');
    b.action.player_visible=true;
    b.action.source_data.magic_casting.quick=true;
    b.stage.sync(true);
    expect(b.pose(2250).preparation).toBeUndefined();
  });

  it('hands off to the existing release on resolution without another preparation',()=>{
    const {action,pose,stage}=board();
    Object.assign(action,{status:'resolved',result:{cast_round:1,success:true}});
    stage.sync(true);
    const now=performance.now();
    expect(pose(now)).toMatchObject({clip:'fire'});
    expect(pose(now).preparation).toBeUndefined();
    expect(pose(now+2600).clip).toBe('idle');
  });
});

describe('167 · confirmed fire outcomes',()=>{
  beforeEach(()=>vi.stubGlobal('CSS',{escape:String}));
  afterEach(()=>vi.unstubAllGlobals());

  it.each([['Eld','orb'],['Eldväg','wall'],['Framkalla eldelementar','spirit']])(
    'plays %s once on both views and stops immediately if hidden',(name,kind)=>{
      const {action,pose,stage}=board(name);
      Object.assign(action,{status:'resolved',result:{cast_round:1,success:false,outcome:'fail'}});
      stage.sync(true);
      const now=performance.now(),at=now+1510;
      const frame=pose(at);
      expect(frame.failure).toMatchObject({kind,fumble:false});
      stage.sync(true);
      expect(pose(at)).toEqual(frame);
      action.player_visible=false;
      expect(pose(at+20).failure).toBeUndefined();
      action.player_visible=true;
      stage.sync(true);
      expect(pose(at+40).failure).toBeUndefined();
    });

  it('aligns the fumble with the held projectile clock and never sends it towards another actor',()=>{
    const {action,pose,stage}=board();
    Object.assign(action,{status:'resolved',result:{cast_round:1,success:false,outcome:'fumble'}});
    stage.sync(true);
    const start=performance.now(),flight={start,path:{release:.245,impact:.55}};
    stage.eld('lyra','lyra','cast','fail',start,.245,flight);
    expect(pose(start+245).failure.t).toBeCloseTo(0);
    flight.start+=80;
    const frame=pose(start+375);
    expect(frame.failure.flash).toBe(1);
    expect(frame.failure.t).toBeCloseTo(.05);
    expect(pose(start+1600).clip).toBe('idle');
  });
});
