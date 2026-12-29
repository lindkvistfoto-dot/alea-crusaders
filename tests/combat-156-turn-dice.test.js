import {afterEach,expect,it,vi} from 'vitest';
import {liveDice} from '../features/map/adventure-live.js';
import {rollSequence} from '../features/map/combat-replay.js';
import {diceTurn} from '../features/map/turn-dice.js';

afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers();});

function node(){
  return {
    children:[],style:{setProperty(){}},classList:{toggle(){}},
    setAttribute(k,v){this[k]=v;},
    append(...args){for(const c of args){this.children.push(c);c.parent=this;}},
    prepend(c){this.children.unshift(c);c.parent=this;},
    remove(){this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;},
    get firstChild(){return this.children[0];},
    get text(){return (this.textContent||'')+this.children.map(c=>c.text).join(' ');}
  };
}

function fixture(){
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.stubGlobal('requestAnimationFrame',fn=>setTimeout(fn,16));
  vi.stubGlobal('cancelAnimationFrame',clearTimeout);
  vi.stubGlobal('document',{createElement:node});
  const names=['Astrid','Skelettvakt','Lyra'];
  const actors=new Map(names.map((name,i)=>[i+1,{id:i+1,name_snapshot:name}]));
  const layer=node(),presented=vi.fn(),release=vi.fn();
  const view=liveDice(layer,()=>true,presented,()=>release);
  const seq=rollSequence(view,()=>actors,()=>true,Date.now,()=>640);
  const style=({kind,roller})=>({label:kind,name:roller.name_snapshot,tone:'hero',themeColor:'#223322'});
  const send=(actor,target,kind,faces,outcome)=>seq.show({actor,target,
    data:{kind,stage:'result',faces,outcome}},actors,style);
  const sync=diceTurn(seq.clear);
  const fight={id:'a',round_number:1,active_actor_id:1,status:'active'};
  sync(fight);
  return {view,layer,actors,presented,release,seq,send,style,sync,fight};
}

it('keeps the attack, reversed defence and damage in one visible turn after the camera expires',()=>{
  const {layer,send,presented,fight,sync}=fixture();
  send(1,2,'Attack',[[20,7]],'success');
  send(2,1,'Parering',[[20,16]],'fail');
  send(1,2,'Skada',[[6,2],[8,6]]);
  const tray=layer.firstChild;
  expect(layer.text).not.toContain('Lyckat');
  vi.advanceTimersByTime(640);
  expect(layer.text).toContain('Lyckat');
  vi.advanceTimersByTime(719);
  expect(layer.text).not.toContain('Parering');
  vi.advanceTimersByTime(1);
  expect(layer.text).toContain('Parering');
  expect(layer.text).not.toContain('Misslyckat');
  vi.advanceTimersByTime(12000);
  expect(presented).toHaveBeenLastCalledWith(null);
  expect(tray.children).toHaveLength(3);
  expect(tray.children[1].text).toContain('Skelettvakt');
  expect(tray.children[1].text).toContain('Misslyckat');
  expect(tray.children[2].text).toContain('2 + 6');
  sync(null);
  sync({...fight,active_responder_id:2});
  expect(layer.firstChild).toBe(tray);
  sync({...fight,active_actor_id:3});
  expect(layer.children).toHaveLength(0);
});

it.each([{round_number:2},{id:'b'},{status:'completed'}])('drops the previous turn and any pending reveal on %o',change=>{
  const {layer,sync,fight,send,release}=fixture();
  send(1,2,'Attack',[[20,1]]);
  send(1,2,'Kontrollslag',[[20,5]]);
  vi.advanceTimersByTime(750);
  expect(layer.text).toContain('Attack');
  sync({...fight,...change});
  vi.runAllTimers();
  expect(layer.children).toHaveLength(0);
  expect(release).toHaveBeenCalledTimes(2);
});

it('removes hidden actors from history and queued rolls while keeping other public dice',()=>{
  const {layer,seq,actors,send}=fixture();
  send(3,null,'Besvärjelse',[[20,9]]);
  send(1,2,'Attack',[[20,14]]);
  send(2,1,'Sköldparering',[[20,6]]);
  vi.advanceTimersByTime(2250);
  expect(layer.firstChild.children).toHaveLength(2);
  actors.delete(2);seq.restrict(actors);
  vi.runAllTimers();
  expect(layer.firstChild.children).toHaveLength(1);
  expect(layer.text).toContain('Lyra');
  expect(layer.text).not.toContain('Attack');
  expect(send(1,2,'Attack',[[20,6]])).toBe(false);
  seq.restrict(new Map());
  expect(layer.children).toHaveLength(0);
});

it('keeps every projected T3, updates the matching outcome once and rejects unverified faces',()=>{
  const {layer,view,actors,style}=fixture();
  const show=data=>view.show({actor:1,data},actors,style);
  expect(show({kind:'ERF',stage:'result',faces:[[3,5]]})).toBe(false);
  expect(show({kind:'ERF',stage:'result',faces:Array(40).fill([3,2])})).toBe(true);
  expect(layer.text.match(/T3/g)).toHaveLength(40);
  expect(layer.text).toContain('Summa 80');
  expect(show({kind:'ERF',stage:'outcome',confirmation:true,outcome:'fail'})).toBe(false);
  expect(show({kind:'ERF',stage:'outcome',outcome:'success'})).toBe(true);
  expect(layer.text).toContain('Lyckat');
  expect(layer.firstChild.children).toHaveLength(1);
  view.clear();
  expect(layer.children).toHaveLength(0);
});
