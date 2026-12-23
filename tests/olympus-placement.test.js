import {expect,it,vi} from 'vitest';
import {createPlacement} from '../features/map/olympus/placement.js';

const mime='application/x-alea-olympus';
const monster={id:'wolf',category:'monster',hidden:true,repeat:true};

function fixture(){
  const viewport=Object.assign(new EventTarget(),{ownerDocument:{},contains:node=>node===viewport});
  const resolve=vi.fn(spec=>spec.id==='wolf'?{name:'Varg',revision:'room/1/wolf'}:null);
  const begin=vi.fn(()=>true),move=vi.fn(),release=vi.fn(),clear=vi.fn(),changed=vi.fn();
  const placement=createPlacement({viewport,resolve,begin,move,release,clear,changed});
  function drag(child=false){
    const button=Object.assign(new EventTarget(),{ownerDocument:child?{}:viewport.ownerDocument});
    const payload=new Map();
    const dataTransfer={setData:(k,v)=>payload.set(k,v),get types(){return [...payload.keys()]}};
    button.addEventListener('dragstart',e=>{
      if(!placement.arm(monster,e))e.preventDefault();
    });
    const start=Object.assign(new Event('dragstart',{cancelable:true}),{dataTransfer});
    expect(button.dispatchEvent(start)).toBe(true);
    return {payload,dataTransfer,end:()=>button.dispatchEvent(new Event('dragend'))};
  }
  // Browsers only expose the actual transfer values on drop.
  function send(type,payload,x=70,y=80,relatedTarget=null){
    const dataTransfer={types:[...payload.keys()],getData:vi.fn(key=>{
      if(type!=='drop')throw Error('Protected drag data');
      return payload.get(key)??'';
    })};
    const event=Object.assign(new Event(type,{cancelable:true}),{dataTransfer,clientX:x,clientY:y,relatedTarget});
    viewport.dispatchEvent(event);
    return event;
  }
  return {placement,viewport,resolve,begin,move,release,clear,changed,drag,send};
}

it('arms a click without a drop or game command and cancels if its source changes',()=>{
  const {placement,resolve,begin,release,clear,changed}=fixture();
  expect(placement.arm(monster)).toBe(true);
  const ticket=placement.current;
  expect(begin).toHaveBeenCalledExactlyOnceWith(ticket,null);
  expect(ticket.valid()).toBe(true);
  resolve.mockReturnValue({revision:'room/2/wolf'});
  placement.validate();
  expect(placement.current).toBeNull();
  expect(clear).toHaveBeenCalledExactlyOnceWith(ticket);
  expect(release).not.toHaveBeenCalled();
  expect(changed).toHaveBeenCalledTimes(2);
});

it.each([false,true])('uses a single opaque drop ticket and local viewport positions, child=%s',child=>{
  const {placement,viewport,drag,send,begin,move,release}=fixture();
  const {payload,dataTransfer,end}=drag(child);
  const ticket=placement.current;
  expect(dataTransfer.effectAllowed).toBe('copy');
  expect([...payload.keys()]).toEqual([mime]);
  expect(payload.get(mime)).toMatch(/^[a-f0-9-]{36}$/);
  expect(begin).not.toHaveBeenCalled();
  expect(send('dragover',new Map([['text/plain','wolf']])).defaultPrevented).toBe(false);
  const over=send('dragover',payload);
  expect(over.defaultPrevented).toBe(true);
  expect(over.dataTransfer.dropEffect).toBe('copy');
  expect(begin).toHaveBeenCalledExactlyOnceWith(ticket,{clientX:70,clientY:80});
  send('dragleave',payload,0,0,viewport);
  expect(move).not.toHaveBeenCalled();
  send('dragleave',payload);
  expect(move).toHaveBeenCalledWith(ticket,{clientX:-1,clientY:-1});
  send('dragover',payload,20,30);
  send('drop',payload,25,40);
  expect(begin).toHaveBeenCalledOnce();
  expect(move).toHaveBeenLastCalledWith(ticket,{clientX:25,clientY:40});
  expect(release).toHaveBeenCalledExactlyOnceWith(ticket);
  expect(send('drop',payload).defaultPrevented).toBe(false);
  end();
  expect(placement.current).toBe(ticket);
  expect(release).toHaveBeenCalledOnce();
});

it('rejects a different map’s ticket, even for the same source, and ignores a replay',()=>{
  const a=fixture(),b=fixture();
  const first=a.drag(true),second=b.drag();
  expect(first.payload.get(mime)).not.toBe(second.payload.get(mime));
  b.send('dragover',first.payload);
  b.send('drop',first.payload);
  expect(b.release).not.toHaveBeenCalled();
  expect(b.clear).toHaveBeenCalledOnce();
  expect(b.placement.current).toBeNull();
  a.send('drop',first.payload);
  a.send('drop',first.payload);
  expect(a.release).toHaveBeenCalledOnce();
});

it('cannot begin with a missing source or transfer, or release after a failed preview',()=>{
  const {placement,begin,drag,send,release}=fixture();
  expect(placement.arm({...monster,id:'missing'})).toBe(false);
  expect(placement.arm(monster,{dataTransfer:null})).toBe(false);
  expect(begin).not.toHaveBeenCalled();
  begin.mockReturnValue(false);
  expect(placement.arm(monster)).toBe(false);
  const {payload}=drag(true);
  send('drop',payload);
  expect(placement.current).toBeNull();
  expect(release).not.toHaveBeenCalled();
});

it.each(['dragend','source removed','destroy'])('cancels the preview on %s and ignores a late drop',reason=>{
  const {placement,drag,send,clear,release,resolve}=fixture();
  const {payload,end}=drag(true);
  send('dragover',payload);
  if(reason==='dragend')end();
  else if(reason==='destroy')placement.destroy();
  else resolve.mockReturnValue(null);
  send('drop',payload);
  end();
  expect(clear).toHaveBeenCalledOnce();
  expect(release).not.toHaveBeenCalled();
  expect(placement.current).toBeNull();
});

it('repeats a successful monster drop as a fresh click after saving, even with late dragend',async()=>{
  const {drag,send,placement,resolve,begin,release}=fixture();
  const {payload,end}=drag(true);
  send('drop',payload);
  const ticket=placement.current;
  ticket.committing();
  // The catalogue may briefly be unavailable during a save.
  resolve.mockClear().mockReturnValue(null);
  placement.validate();
  expect(resolve).not.toHaveBeenCalled();
  expect(placement.current).toBe(ticket);
  await Promise.resolve();
  resolve.mockReset();
  ticket.complete(true);
  const next=placement.current;
  expect(next).toBeTruthy();
  expect(next).not.toBe(ticket);
  expect(begin).toHaveBeenLastCalledWith(next,null);
  end();
  ticket.complete(true);
  send('drop',payload);
  expect(placement.current).toBe(next);
  expect(begin).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledOnce();
});

it.each([['monster',false,true],['monster',true,false],['npc',true,true],['character',true,true]])(
  'does not repeat %s with repeat=%s and success=%s',(category,repeat,ok)=>{
    const {placement,begin}=fixture();
    placement.arm({...monster,category,repeat});
    placement.current.complete(ok);
    expect(placement.current).toBeNull();
    expect(begin).toHaveBeenCalledOnce();
  });

it.each(['stop','replace','destroy'])('never resurrects a delayed repeat after %s',async reason=>{
  const {placement,begin}=fixture();
  placement.arm(monster);
  const ticket=placement.current;
  ticket.committing();
  const save=Promise.resolve().then(()=>ticket.complete(true));
  if(reason==='replace')placement.arm({...monster,repeat:false});
  else placement[reason]();
  const next=placement.current;
  await save;
  expect(placement.current).toBe(next);
  expect(begin).toHaveBeenCalledTimes(reason==='replace'?2:1);
});
