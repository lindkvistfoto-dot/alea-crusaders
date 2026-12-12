import {it,expect,vi} from 'vitest';
import {moveSync} from '../features/map/kandra-move-sync.js';

function setup(){
  const view={key:'same',params:{campaign:'c',game:'g',board_map:'m',figures:['a'],known:{}}};
  const move={kind:'move',actor:'a',revision:7};
  const args={f:'f',after_revision:6,report:{frames:[]}};
  const board={fight:{id:'f',campaign_id:'c',session_id:'g',map_id:'m'}};
  const reply={revision:7,events:[move],snapshot:board};
  const rpc=vi.fn(async()=>reply);
  const sync=moveSync(rpc,()=>view);
  sync.observe(move,true,'push');
  return {sync,args,rpc,move,board,reply,view};
}

it('uses the player projection exactly once inside the current render',async()=>{
  const {sync,args,rpc,reply,board,view}=setup();
  const batch=await sync.read(args);
  expect(rpc).toHaveBeenCalledWith('kandra_sync_board',{...args,...view.params});
  expect(batch).toBe(reply);
  expect(sync.take('f')).toBeNull();
  expect(sync.apply(batch,()=>{
    expect(sync.take('wrong')).toBeNull();
    expect(sync.take('f')).toBe(board);
    expect(sync.take('f')).toBeNull();
  })).toBe(true);
  expect(sync.apply(batch,()=>{})).toBe(false);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it('does not save a board if the renderer defers or fails',async()=>{
  const {sync,args}=setup();
  expect(sync.apply(await sync.read(args),()=>{})).toBe(false);
  expect(sync.take('f')).toBeNull();
  const next=setup();
  const result=await next.sync.read(args);
  expect(()=>next.sync.apply(result,()=>{throw Error('offline');})).toThrow('offline');
  expect(next.sync.take('f')).toBeNull();
});

it('preserves ordered recovery for missing, skipped and non-move events',async()=>{
  for(const [kind,revision,painted,source] of [['move',8,true,'push'],['move',7,false,'push'],
    ['move',7,true,'read'],['turn',7,true,'push'],['dice',7,true,'push']]){
    const {sync,args,rpc}=setup();
    sync.observe({kind,revision},painted,source);
    await sync.read(args);
    expect(rpc).toHaveBeenCalledWith('encounter_sync',args);
  }
});

it('discards changed projections, newer views and superseded responses',async()=>{
  for(const update of [
    ({view})=>view.key='new account, cue or board',
    ({board})=>board.fight.map_id='other',
    ({reply})=>reply.events=[{kind:'move',actor:'other',revision:7}],
    ({reply})=>reply.revision++,
    ({reply})=>reply.events.push({kind:'turn'}),
    ({reply})=>delete reply.snapshot
  ]){
    const fixture=setup(),{sync,args}=fixture;
    const pending=sync.read(args);
    update(fixture);
    const render=vi.fn();
    expect(sync.apply(await pending,render)).toBe(false);
    expect(render).not.toHaveBeenCalled();
  }
  const {sync,args,view}=setup();
  const batch=await sync.read(args);
  view.key='changed again';
  expect(sync.apply(batch,()=>{})).toBe(false);
});

it('falls back once for absent RPC, never repeats a denied or ambiguous operation',async()=>{
  for(const status of [403,503,404,405]){
    const {sync,args,rpc,move}=setup();
    rpc.mockRejectedValueOnce({status});
    if([403,503].includes(status)){
      await expect(sync.read(args)).rejects.toEqual({status});
      expect(rpc).toHaveBeenCalledTimes(1);
    }else{
      await sync.read(args);
      sync.observe(move,true,'push');
      await sync.read(args);
      expect(rpc.mock.calls.map(([name])=>name)).toEqual(['kandra_sync_board','encounter_sync','encounter_sync']);
    }
  }
});
