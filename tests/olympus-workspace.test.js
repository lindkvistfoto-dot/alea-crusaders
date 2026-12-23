import {describe,expect,it,vi} from 'vitest';
import {createWorkspace,layoutFor,readLayout} from '../features/map/olympus/workspace.js';

class Element {
  constructor(ownerDocument,tag){
    this.ownerDocument=ownerDocument;this.tag=tag;this.children=[];
    this.classList={add(){},toggle(){}};
  }
  get isConnected(){return this.tag==='body'||!!this.parent?.isConnected;}
  setAttribute(name,value){this[name]=value;}
  remove(){
    if(this.parent)this.parent.children=this.parent.children.filter(e=>e!==this);
    this.parent=null;
  }
  append(...items){
    for(const el of items)if(typeof el!=='string'){el.parent=this;this.children.push(el);}
  }
  replaceChildren(...items){
    for(const el of this.children)el.parent=null;
    this.children=[];
    this.append(...items);
  }
  before(...items){
    const p=this.parent;
    p.children.splice(p.children.indexOf(this),0,...items);
    for(const item of items)item.parent=p;
  }
  find(matches){
    if(matches(this))return this;
    for(const el of this.children){
      const child=el.find(matches);
      if(child)return child;
    }
  }
  querySelector(tag){return this.find(el=>el.tag===tag);}
}
function browser(){
  const win=Object.assign(new EventTarget(),{localStorage:{getItem:vi.fn(),setItem:vi.fn()},
    setInterval:vi.fn(()=>4),clearInterval:vi.fn(),close:vi.fn(()=>win.closed=true),open:vi.fn()});
  const doc=win.document={defaultView:win,documentElement:{},createElement:tag=>new Element(doc,tag)};
  doc.head=doc.createElement('head');
  doc.body=doc.createElement('body');
  win.text=value=>doc.body.find(el=>el.textContent===value);
  return win;
}
function binding(name){
  return {authorized:vi.fn(()=>true),onExit:vi.fn(),
    actions:{arm:vi.fn(),stop:vi.fn(),clear:vi.fn(),focus:vi.fn(),camera:vi.fn()},
    read:vi.fn(()=>({context:name,choices:[{id:'m',name}],rows:[],slots:[],selected:[],room:null,map:name}))};
}
function fixture(){
  const main=browser(),child=browser(),api=binding('Gravgast');
  main.open.mockReturnValue(child);
  const workspace=createWorkspace({anchor:main.document.body,user:'gm',...api});
  main.text('OLYMPUS').onclick();
  main.text('3 skärmar').onclick();
  const open=()=>main.text('Öppna fönster 2').onclick();
  main.item=label=>main.document.body.find(el=>el.tag==='button'&&el.textContent===label);
  child.item=label=>child.document.body.find(el=>el.tag==='button'&&el.textContent===label);
  return {main,child,api,workspace,open};
}

describe('OLYMPUS workspace',()=>{
  it('restores only known destinations, tolerating private browsing and damaged storage',()=>{
    expect(layoutFor(3)).toEqual({catalogue:2,roster:2,camera:2,manuscript:3});
    expect(readLayout({getItem:()=>JSON.stringify({camera:4,roster:'2',catalogue:77,other:2})},'k'))
      .toEqual({...layoutFor(1),camera:4});
    for(const storage of [null,{getItem:()=>'{broken'},{getItem:()=>{throw Error();}}])
      expect(readLayout(storage,'k')).toEqual(layoutFor(1));
  });
  it('uses one explicit gesture per child and keeps the catalogue when popups are blocked',async()=>{
    const {main,open,workspace}=fixture();
    expect(main.open).not.toHaveBeenCalled();
    main.open.mockReturnValue(null);
    open();await Promise.resolve();
    expect(main.item('Gravgast')).toBeDefined();
    expect(main.localStorage.setItem).toHaveBeenCalledWith('alea.dev.olympus.layout.v1.gm',JSON.stringify(layoutFor(3)));
    workspace.destroy();
  });
  it('coalesces updates, routes only live actions and recovers after a child closes',async()=>{
    const {main,child,api,open,workspace}=fixture();
    open();workspace.sync();workspace.sync();await Promise.resolve();
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(main.item('Gravgast')).toBeUndefined();
    const old=child.item('Gravgast');
    old.onclick();
    expect(api.actions.arm).toHaveBeenCalledOnce();
    child.closed=true;child.dispatchEvent(new Event('pagehide'));
    await Promise.resolve();await Promise.resolve();
    old.onclick();
    expect(api.actions.arm).toHaveBeenCalledOnce();
    expect(main.item('Gravgast')).toBeDefined();
    expect(main.clearInterval).toHaveBeenCalledWith(4);
    workspace.destroy();
  });
  it('scrubs old content before rebinding the same child to a different map',async()=>{
    const {main,child,api,open,workspace}=fixture();
    open();await Promise.resolve();
    const old=child.item('Gravgast');
    const resume=workspace.suspend();
    expect(child.text('Gravgast')).toBeUndefined();
    const next=binding('Skelettvakt');
    resume(next);await Promise.resolve();
    old.onclick();child.item('Skelettvakt').onclick();
    expect(api.actions.arm).not.toHaveBeenCalled();
    expect(next.actions.arm).toHaveBeenCalledOnce();
    expect(main.open).toHaveBeenCalledOnce();
    next.authorized.mockReturnValue(false);
    next.onExit.mockImplementation(workspace.destroy);
    child.item('Skelettvakt').onclick();
    expect(next.actions.arm).toHaveBeenCalledOnce();
    expect(child.closed).toBe(true);
    expect(child.text('Skelettvakt')).toBeUndefined();
  });
  it('closes detached windows after a failed handoff',async()=>{
    const {child,open,workspace}=fixture();
    open();await Promise.resolve();
    workspace.suspend();await Promise.resolve();
    expect(child.closed).toBe(true);
  });
});
