import {describe,expect,it,vi} from 'vitest';
import {mountObjects,objectAction} from '../features/map/olympus/objects.js';

class Element {
  constructor(doc,tag){this.ownerDocument=doc;this.tag=tag;this.children=[];}
  append(...els){for(const el of els)if(typeof el!=='string'){el.parent=this;this.children.push(el);}}
  replaceChildren(...els){this.children=[];this.append(...els);}
  setAttribute(name,value){this[name]=value;}
  remove(){this.parent.children=this.parent.children.filter(el=>el!==this);}
  find(test){if(test(this))return this;for(const el of this.children){const found=el.find(test);if(found)return found;}}
  querySelector(sel){return this.find(el=>el.className===sel.slice(1));}
}
function fixture(){
  const doc={createElement:tag=>new Element(doc,tag),createElementNS:(_,tag)=>new Element(doc,tag)};
  const root=doc.createElement('section'),off=vi.fn();
  const defs=[{id:'door',name:'Port',object_type:'door'},{id:'rock',name:'Sten',active:true}];
  const row={id:'a',x:'6',y:'3',object_definition_id:'rock',player_visible:false,movement_blocking:true};
  const state={rows:[row],definition:id=>defs.find(d=>d.id===id),loaded:true};
  const editor={
    read:()=>state,subscribe:vi.fn(()=>off),change:vi.fn(async(id,patch)=>{
      state.rows=patch?[{...state.rows[0],...patch,prepared_id:'a',id:'live'}]:[];
      return 'live';
    }),catalog:async()=>defs,highlight:vi.fn(),stop:vi.fn(()=>{state.editing=state.placing=false;}),
    arm:vi.fn(async()=>{state.editing=state.placing=true;return true;}),place:vi.fn()
  };
  const v={gm:true,ready:true,objects:{olympus:editor},grid:{pitch:3,width:4}};
  const ui={notify:vi.fn(),flashObject:vi.fn(),css:vi.fn(),objects:vi.fn(),refresh:vi.fn(),
    current:vi.fn(()=>v),armObject:vi.fn(()=>true)};
  const el=title=>root.find(e=>e.title===title);
  const panel=mountObjects(root,v,ui);
  return {panel,ui,v,editor,state,el,off,root};
}

describe('OLYMPUS map objects',()=>{
  it('preserves the direction of a door and distinguishes closing a chest',()=>{
    const opened={opening:{kind:'door',grade:-1},door_swing:-45};
    expect(objectAction(opened,{},'toggle')).toEqual({opening_grade:null,door_swing:-90});
    expect(objectAction({opened:true},{object_type:'chest'},'toggle')).toEqual({opening_grade:null});
    expect(objectAction({door_swing:90},{},'toggle')).toEqual({opening_grade:-1});
    expect(()=>objectAction(opened,{},'movement_blocking')).toThrow();
  });
  it('requires an explicit action to unlock a sealed object',()=>{
    const row={opening:{kind:'door',grade:2},door_swing:60};
    expect(()=>objectAction(row,{},'toggle')).toThrow();
    expect(objectAction(row,{},'unlock')).toEqual({opening_grade:null,door_swing:90});
    expect(objectAction(row,{},'visibility')).toEqual({player_visible:true});
  });
  it('toggles only instance properties and restores the exact set after the first live edit',async()=>{
    const {ui,state,el,editor}=fixture();
    expect(ui.objects).toHaveBeenCalledWith([{id:'a',name:'Sten',kind:'box',visible:false,open:false,active:true,x:6,y:3}]);
    // The map's periodic refresh may recreate a row without changing its values.
    state.rows=state.rows.map(row=>({...row}));
    await el('Inaktivera egenskaper').onclick();
    const off={movement_blocking:false,light_blocking:false,earth_blocked:false,shadow_casting:false};
    expect(editor.change).toHaveBeenCalledWith('a',off);
    await el('Visa för spelare').onclick();
    expect(editor.change).toHaveBeenCalledWith('live',{player_visible:true});
    await el('Aktivera egenskaper').onclick();
    expect(editor.change).toHaveBeenCalledWith('live',{...off,movement_blocking:true});
    expect(state.definition('rock').active).toBe(true);
  });
  it('marks static objects on both SL maps without mutating state',()=>{
    const {editor,ui,el}=fixture();
    el('Markera med ljuspuls på SL-kartan').onclick();
    expect(editor.highlight).toHaveBeenCalledWith('a');
    expect(ui.flashObject).toHaveBeenCalledWith('a');
    expect(editor.change).not.toHaveBeenCalled();
  });
  it('checks confirmation again before removing and prevents removal during combat',async()=>{
    const {panel,editor,el,v}=fixture();
    panel.select('a');
    el('Ta bort från kartan').onclick();
    expect(editor.change).not.toHaveBeenCalled();
    v.pausedEncounter='paused';
    await el('Ta bort').onclick();
    expect(editor.change).not.toHaveBeenCalled();
    v.pausedEncounter=null;
    await el('Ta bort').onclick();
    expect(editor.change).toHaveBeenCalledWith('a',null);
  });
  it('uses the editor for both door points, starts hidden, and releases placement on cancel',async()=>{
    const {editor,el,ui}=fixture();
    await el('Placera dörr').onclick();
    expect(el('Sten')).toBeUndefined();
    await el('Port').onclick();
    expect(editor.arm).toHaveBeenCalledWith(expect.objectContaining({id:'door'}),true,expect.any(Function));
    const cb=ui.armObject.mock.calls[0][0];
    cb(8,3);cb(18,9);
    expect(editor.place.mock.calls).toEqual([[8,3],[18,9]]);
    el('Avbryt placering').onclick();
    expect(ui.armObject).toHaveBeenLastCalledWith(null);
    expect(editor.stop).toHaveBeenCalledOnce();
    cb(7,4);
    expect(editor.place).toHaveBeenCalledTimes(2);
  });
  it('has no stale controls when the map or GM changes',async()=>{
    const {editor,panel,ui,el,off,root}=fixture();
    const stale=el('Visa för spelare');
    ui.current.mockReturnValue(null);
    panel.update();
    await stale.onclick();
    expect(editor.change).not.toHaveBeenCalled();
    expect(ui.objects).toHaveBeenLastCalledWith([]);
    expect(off).toHaveBeenCalledOnce();
    panel.destroy();
    expect(root.children).toHaveLength(0);
  });
  it('does not send commands to the adventure map behind a separate combat board',async()=>{
    const {editor,panel,v,el,ui}=fixture();
    const old=el('Visa för spelare');
    v.separateBoard={id:'other'};v.encounter='combat';panel.update();
    await old.onclick();
    expect(editor.change).not.toHaveBeenCalled();
    expect(ui.objects).toHaveBeenLastCalledWith([]);
  });
});
