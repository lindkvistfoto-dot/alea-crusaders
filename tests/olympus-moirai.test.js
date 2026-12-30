import {it,expect,vi,afterEach} from 'vitest';
import {linkedEvents,readEvents,mountEvents} from '../features/map/olympus/moirai.js';
import {mountRoster} from '../features/map/olympus/roster.js';
import {preparation,profileOf,setProfile} from '../features/map/olympus/roster-model.js';

afterEach(()=>vi.unstubAllGlobals());

class Element {
  constructor(doc,tag){this.ownerDocument=doc;this.tag=tag;this.children=[];this.dataset={};this.value='';}
  append(...items){this.children.push(...items.filter(el=>typeof el!=='string'));}
  replaceChildren(...items){this.children=items;}
  setAttribute(name,value){this[name]=value;}
  querySelectorAll(){return [];}
  querySelector(){return null;}
  remove(){}
  find(test){
    if(test(this))return this;
    for(const child of this.children){
      const found=child.find(test);if(found)return found;
    }
  }
  button(text){return this.find(el=>el.tag==='button'&&el.textContent===text);}
}
function fixture(){
  const v={gm:true,campaign:'a',map:{id:'m',campaign_id:'a'},session:'s',rows:[]};
  const doc={defaultView:{confirm:vi.fn(()=>false)},createElement:tag=>new Element(doc,tag),
    createElementNS:(_,tag)=>new Element(doc,tag)};
  const root=doc.createElement('main');
  const ui={notify:vi.fn(),current:()=>v,refresh:vi.fn(),css:vi.fn(),mutateFigure:vi.fn(),stop:vi.fn()};
  const areas=[{id:'p',location_id:'gate',name:'Porten'},{id:'q',location_id:'gate',name:'Porten'},
    {id:'r',location_id:'tower',name:'Tornet'},{id:'s',location_id:'other',map_id:'elsewhere'}];
  const links=[{location_id:'gate',event_id:'bell'},{location_id:'tower',event_id:'bell'},
    {location_id:'other',event_id:'away'},{location_id:'gate',event_id:'foreign'}];
  const events=[{id:'bell',name:'Klockan',status:'planned',campaign_id:'a',trigger_text:'<b>SL</b>'},
    {id:'away',campaign_id:'a'},{id:'foreign',campaign_id:'b'}];
  vi.stubGlobal('supabaseSession',{user:{id:'gm'}});
  vi.stubGlobal('activeCampaignMap',v.map);
  vi.stubGlobal('centralCampaignId','a');
  vi.stubGlobal('campaignContentReady',true);
  vi.stubGlobal('adventureCanManage',()=>true);
  vi.stubGlobal('campaignMapAreas',areas);
  vi.stubGlobal('campaignEvents',events);
  vi.stubGlobal('campaignLocationEventLinks',links);
  vi.stubGlobal('window',{});
  return {v,doc,root,ui,areas,links,events};
}

it('lists a linked event once for all its current locations and omits unrelated data',()=>{
  const {v,areas,links,events}=fixture();
  const result=linkedEvents(v,areas,links,events);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({name:'Klockan',places:'Porten · Tornet',trigger:'<b>SL</b>'});
  expect(readEvents({...v,gm:false})).toBeNull();
  expect(readEvents({...v,encounter:'battle',separateBoard:{}})).toBeNull();
  vi.stubGlobal('centralCampaignId','other');expect(readEvents(v)).toBeNull();
});

it('treats a trigger as text, changes status only on request, and guards double clicks',async()=>{
  const {v,events,root,ui}=fixture();
  const write=vi.fn(async(id,status)=>{events[0].status=status;});
  vi.stubGlobal('setCampaignEventStatusFromMap',write);
  const panel=mountEvents(root,v,ui);panel.update();
  expect(root.find(e=>e.tag==='p').textContent).toBe('<b>SL</b>');
  expect(write).not.toHaveBeenCalled();
  const activate=root.button('Aktivera');
  await Promise.all([activate.onclick(),activate.onclick()]);
  expect(write).toHaveBeenCalledExactlyOnceWith('bell','active');
  await root.button('Avsluta').onclick();
  expect(write).toHaveBeenLastCalledWith('bell','resolved');
  expect(root.button('Aktivera')).toBeUndefined();
  await activate.onclick();expect(write).toHaveBeenCalledTimes(2);
  panel.destroy();
});

it('stale buttons cannot change an unlinked, disabled or out-of-scope event',async()=>{
  const {v,root,ui,links,events}=fixture();
  const write=vi.fn();
  vi.stubGlobal('setCampaignEventStatusFromMap',write);
  const panel=mountEvents(root,v,ui);panel.update();
  const activate=root.button('Aktivera');
  events[0].status='disabled';await activate.onclick();
  events[0].status='planned';links.length=0;await activate.onclick();
  links.push({event_id:'bell',location_id:'tower'});
  vi.stubGlobal('adventureCanManage',()=>false);await activate.onclick();
  vi.stubGlobal('adventureCanManage',()=>true);panel.destroy();await activate.onclick();
  expect(write).not.toHaveBeenCalled();
});

it.each([false,true])('reserving a clone leaves the entire placed figure and its profile intact (draft %s)',draftMode=>{
  const {v,doc,root,ui}=fixture();
  v.draftMode=draftMode;
  v.session=crypto.randomUUID();
  const original={id:'figure',name:'Vakt',monster_id:'guard',q:3,r:5,player_visible:true,place_side:'enemies',
    place_participates:true,footprint:{shape:'triangle3',facing:1},prior:{current_kp:3,status:'injured'}};
  const before=structuredClone(original);
  v.rows=[original];
  const plan=preparation(v);
  setProfile(plan,original,{current_kp:3,current_psy:5,name_snapshot:'Vakt',state:{attack_profile:{weapons:[{name:'Yxa'}]}}});
  const old=structuredClone(profileOf(plan,original));
  const roster=mountRoster(root,v,ui);
  expect(root.button('Till reserv')).toBeUndefined();
  root.button('Klona till reserv').onclick();
  expect(plan.reserves).toHaveLength(1);
  const copy=plan.reserves[0];
  expect(copy.id).not.toBe(original.id);
  expect(copy.player_visible).toBe(false);
  expect(profileOf(plan,copy)).toEqual(old);
  doc.defaultView.confirm.mockReturnValueOnce(true);
  root.button('Ta bort').onclick();
  expect(plan.reserves).toHaveLength(0);
  expect(ui.mutateFigure).not.toHaveBeenCalled();
  expect(v.rows).toEqual([before]);
  expect(profileOf(plan,original)).toEqual(old);
  roster.destroy();
});

it('limits the book to events linked to the selected location even when two rooms share a name',()=>{
  const {v,areas,events,links}=fixture();
  areas[2].name='Porten';
  events.push({id:'secret',name:'Dold passage',campaign_id:'a',read_aloud:'Stegen ekar.'});
  links.push({event_id:'secret',location_id:'tower'});
  expect(readEvents(v,'gate').map(e=>e.id)).toEqual(['bell']);
  expect(readEvents(v,'tower').map(e=>e.id)).toEqual(['bell','secret']);
  expect(readEvents(v,'other')).toEqual([]);
});
