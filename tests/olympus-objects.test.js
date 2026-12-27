import {describe,expect,it,vi} from 'vitest';
import {mountObjects,objectAction,objectProfile} from '../features/map/olympus/objects.js';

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
  return {panel,ui,v,editor,state,el,off,root,defs};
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
    expect(ui.objects).toHaveBeenCalledWith([{id:'a',name:'Sten',kind:'box',visible:false,open:false,active:true,x:6,y:3,
      category:'Övrigt',libraryCategory:'',actions:['Visa för spelare','Ljuspuls på SL-kartan'],triggers:['Objektet visas','Någon närmar sig']}]);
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

describe('OLYMPUS object groups and interactions',()=>{
  it('uses the placed opening type and preserves the original library label',()=>{
    const door=objectProfile({opening:{grade:2,kind:'door'}},{name:'Dold passage',library_category:'Byggnadsdelar'});
    expect(door).toMatchObject({category:'Dörrar',libraryCategory:'Byggnadsdelar',kind:'door'});
    expect(door.actions).toContain('Bryt försegling');
    expect(door.actions).not.toContain('Öppna');
    const chest=objectProfile({opened:true},{name:'Beslag',object_type:'chest',library_category:'Förvaring och gods'});
    expect(chest.category).toBe('Skatter och föremål');
    expect(chest.actions).toContain('Stäng');
    expect(chest.triggers).not.toEqual(door.triggers);
    expect(objectProfile({},{library_category:'Möbler'}).category).toBe('Möbler');
    expect(objectProfile({},{name:'Fackla'}).category).toBe('Ljuskällor');
  });
  it('does not turn a library group, light blocker, or trigger idea into an actuator',()=>{
    const light=objectProfile({},{library_category:'Eld och belysning'});
    expect(light.category).toBe('Ljuskällor');
    expect(light.triggers).toContain('Ljuset tänds');
    expect(light.actions).not.toContain('Tänd');
    expect(objectProfile({light_blocking:true},{name:'Sten'}).category).toBe('Övrigt');
    expect(objectProfile({},{library_category:'Dörrar'}).actions).not.toContain('Öppna');
    expect(()=>objectAction({},{object_type:'light'},'ignite')).toThrow();
    expect(()=>objectAction({},{object_type:'treasure'},'loot')).toThrow();
  });
  it('filters only the list, retaining markers, and clears an obsolete filter',()=>{
    const {ui,state,panel,el,root,editor}=fixture();
    state.rows.push({id:'b',x:10,y:15,object_definition_id:'door',door_swing:90});
    panel.update();
    const menu=root.querySelector('.oo-filter');
    menu.value='Dörrar';menu.onchange();
    expect(el('Egenskaper för Port')).toBeDefined();
    expect(el('Egenskaper för Sten')).toBeUndefined();
    expect(ui.objects.mock.lastCall[0]).toHaveLength(2);
    panel.select('a');
    expect(el('‹ Till listan')).toBeDefined();
    el('‹ Till listan').onclick();
    expect(root.querySelector('.oo-filter').value).toBe('Dörrar');
    state.rows.pop();panel.update();
    expect(el('Egenskaper för Sten')).toBeDefined();
    expect(root.querySelector('.oo-filter').value).toBe('');
    expect(editor.change).not.toHaveBeenCalled();
  });
  it('combines catalog category and search across original and display labels',async()=>{
    const {defs,root,el,editor}=fixture();
    defs.push({id:'torch',name:'Bloss',library_category:'Eld och belysning'});
    await el('Objektbibliotek').onclick();
    const category=root.querySelector('.oo-filter'),search=root.find(e=>e.type==='search');
    category.value='Ljuskällor';category.onchange();
    expect(el('Sten')).toBeUndefined();
    search.value='belysning';search.oninput();
    expect(el('Bloss')).toBeDefined();
    search.value='PORT';search.oninput();
    expect(el('Bloss')).toBeUndefined();
    expect(el('Port')).toBeUndefined();
    category.value='';category.onchange();
    expect(el('Port')).toBeDefined();
    expect(editor.arm).not.toHaveBeenCalled();
  });
});
