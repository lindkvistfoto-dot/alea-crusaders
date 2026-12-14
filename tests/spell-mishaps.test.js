import {it,expect,vi} from 'vitest';
import {resolve} from '../features/combat/spell-mishaps.js';

async function play(values,data={},race_name='Människa'){
  const dice=values.slice();
  const result={outcome:'fumble',psy_cost:3,success:false};
  const actor={state:{race_name}};
  const roller=vi.fn(async()=>dice.shift());
  const source={effect_grade:3,...data};
  await resolve(actor,source,result,roller);
  expect(result).toMatchObject({success:false,psy_cost:3,gm_resolution_required:true});
  expect(dice).toEqual([]);
  expect(result.mishap.dice.map(x=>x.value)).toEqual(values);
  const old=structuredClone(result);
  await resolve(actor,source,result,roller);
  expect(roller).toHaveBeenCalledTimes(values.length);
  expect(result).toEqual(old);
  return result.mishap;
}
it('uses total EG once, rounds half upward and keeps the normal cast a fumble',async()=>{
  const entry=await play([2],{effect_grade:1,duration_eg:1,range_eg:1,item_magic:{effect_multiplier:4}});
  expect(entry).toMatchObject({kind:'half',eg:3,sum:5,reduced:2});
  expect(entry.text).toContain('avsedda målet');
  expect(await play([1],{effect_grade:4})).toMatchObject({reduced:2});
});
it.each([3,8])('6–11 takes total KP and rolls one duration for die %s',async n=>{
  const entry=await play([n,8]);
  expect(entry).toMatchObject({kind:'injury',kpLoss:3,minutes:8});
  expect(entry.dice.map(x=>x.sides)).toEqual([20,8]);
});
it.each([9,12])('12–15 distinguishes harmful, beneficial and situational effects for die %s',async n=>{
  for(const magic_binding of [{kind:'damage'},{kind:'status',requires_resistance:true}]){
    const entry=await play([n],{magic_binding});
    expect(entry.kind).toBe('rebound');
    expect(entry.text).toContain('utan motståndsslag');
  }
  expect(await play([n,1,7],{magic_binding:{kind:'heal'}})).toMatchObject({kind:'injury_blind',kpLoss:3,minutes:1,hours:7});
  const unknown=await play([n,5,3]);
  expect(unknown).toMatchObject({kind:'decide',alternative:{kpLoss:3,minutes:5,hours:3}});
  expect(unknown.kpLoss).toBeUndefined();
});
it.each([13,14])('16–17 permits symbolism for die %s',async n=>{
  const entry=await play([n,4]);
  expect(entry).toMatchObject({kind:'mute',days:4});
  expect(entry.text).toContain('symbolism');
});
it('18 leaves speech, 19 rolls one shared loss for INT, skills and spells',async()=>{
  expect(await play([15,1])).toMatchObject({kind:'paralysis',days:1,text:expect.stringContaining('kan tala')});
  const injury=await play([16,4]);
  expect(injury).toMatchObject({kind:'brain_injury',loss:4});
  expect(injury.text).toContain('HELA E6');
  expect(injury.dice.map(d=>d.sides)).toEqual([20,4]);
});
it('20+ rolls independent durations and only repeats the forbidden phobia',async()=>{
  const forest=await play([17,2,8,8,9,7],{},'Skogsalv');
  expect(forest).toMatchObject({kind:'amnesia',days:2,months:7,phobia:9});
  expect(forest.dice.map(x=>x.sides)).toEqual([20,8,10,10,10,8]);
  expect(await play([20,8,9,8,1],{},'Gråalv')).toMatchObject({phobia:8,days:8,months:1});
  expect(await play([20,8,9,2,1],{},'graalv')).toMatchObject({phobia:2});
});
it.each(['öppna områden','instängdhet','folkmassor','kattdjur','insekter','ormar','mörker','träd','havet','främlingar']
  .map((name,i)=>[i+1,name]))('maps T10 %s to %s',async(n,name)=>{
    const entry=await play([20,1,n,2]);
    expect(entry.text).toContain(name);
    expect(entry.text).toContain('HELA hjälper inte');
});
it('ordinary results and interruptions do not roll, failure of a follow-up preserves already rolled values',async()=>{
  const die=vi.fn().mockResolvedValueOnce(7).mockResolvedValueOnce(null);
  for(const outcome of ['success','perfect','fail','special']){
    const result={outcome};
    await resolve({}, {},result,die);
    expect(result).toEqual({outcome});
  }
  await resolve({}, {},{outcome:'fumble',interrupted:true},die);
  expect(die).not.toHaveBeenCalled();
  const result={outcome:'fumble'};
  const spy=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try{await resolve({}, {effect_grade:2},result,die)}finally{spy.mockRestore()}
  expect(result.mishap).toMatchObject({kind:'manual',dice:[{sides:20,value:7}]});
  expect(result.mishap.message).toContain('T20 = 7');
});
