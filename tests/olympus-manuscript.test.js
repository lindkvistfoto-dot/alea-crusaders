import {afterEach,expect,it,vi} from 'vitest';
import {readManuscript,roomIndex,inspectRoom} from '../features/map/olympus/manuscript.js';

afterEach(()=>vi.unstubAllGlobals());

const text=textContent=>({nodeType:3,textContent});
function element(children={},...classes){
  const classList={contains:name=>classes.includes(name),add:name=>classes.push(name)};
  return {classList,querySelector:key=>children[key],querySelectorAll:key=>children[key]||[]};
}
function fixture(){
  const area={id:'a',location_id:'l'},map={id:'m',campaign_id:'c'};
  const sections=[
    element({':scope > h4':text('Beskrivning · endast SL'),':scope > .map-location-text':{
      childNodes:[text('Första raden'),{nodeName:'BR'},text('<skatt>'),{nodeName:'BUTTON',textContent:'Redigera'}]
    }}),
    element({':scope > h4':text('Händelser'),'.map-event-row':[
      element({b:text('Striden'),'.map-event-status':text('AKTIV')}),
      element({b:text('Mötet'),'.map-event-status':text('KLAR')})
    ]},'map-location-events'),
    element({':scope > h4':text('SL-noteringar'),':scope > .map-location-text':{childNodes:[text('Ledtråd')]}}),
    element({':scope > h4':text('SL · platsstatus')})
  ];
  const page=element(),panel=element({':scope > .map-location-head h3':text('Källaren'),
    ':scope > .map-location-section':sections});
  panel.locationView={key:JSON.stringify(['c','m','u',true,'a','l']),html:'committed'};
  const globals={centralCampaignId:'c',activeCampaignMap:map,activeUser:()=>({id:'u'}),
    adventureCanManage:()=>true,mapSelectedAreaId:'a',campaignMapAreas:[area],
    document:{getElementById:id=>({mapPage:page,mapLocationPanel:panel})[id]}};
  for(const [name,value] of Object.entries(globals))vi.stubGlobal(name,value);
  return {page,panel,map,area,sections};
}

it('preserves GM labels and paragraph breaks, excluding action controls',()=>{
  fixture();
  expect(readManuscript()).toEqual({title:'Källaren',sections:[
    {title:'Beskrivning · endast SL',text:'Första raden\n<skatt>'},
    {title:'Händelser',text:'Striden · AKTIV\nMötet · KLAR'},
    {title:'SL-noteringar',text:'Ledtråd'}
  ]});
});

it('allows an unlinked area with just a title',()=>{
  const {panel,area,sections}=fixture();
  area.location_id=null;
  panel.locationView.key=JSON.stringify(['c','m','u',true,'a',null]);
  sections.length=0;
  expect(readManuscript()).toEqual({title:'Källaren',sections:[]});
});

it.each([
  ['player preview',()=>vi.stubGlobal('adventureCanManage',()=>false)],
  ['signed out',()=>vi.stubGlobal('activeUser',()=>null)],
  ['another user',()=>vi.stubGlobal('activeUser',()=>({id:'other'}))],
  ['hidden map',({page})=>page.classList.add('hidden')],
  ['another campaign',()=>vi.stubGlobal('centralCampaignId','other')],
  ['another map',({map})=>map.id='other'],
  ['another area',({area})=>{area.id='other';vi.stubGlobal('mapSelectedAreaId','other');}],
  ['another location',({area})=>area.location_id='other'],
  ['selection cleared',()=>vi.stubGlobal('mapSelectedAreaId',null)],
  ['loading',({panel})=>delete panel.locationView.html],
  ['closed',({panel})=>panel.locationView=null]
])('does not expose room text when %s',(_,change)=>{
  const state=fixture();
  change(state);
  state.panel.querySelector=vi.fn();
  expect(readManuscript()).toBeNull();
  expect(state.panel.querySelector).not.toHaveBeenCalled();
});

it('inspects only a current GM area and synchronizes the room gallery with the map selection',()=>{
  const {area,map}=fixture();
  const v={gm:true,campaign:'c',map};
  const open=vi.fn();
  vi.stubGlobal('openMapLocationInfoByArea',open);
  vi.stubGlobal('campaignMapAreas',[area,{id:'wrong',campaign_id:'other'},{id:'foreign',map_id:'other'}]);
  expect(roomIndex(v)).toEqual({selected:area,areas:[area]});
  inspectRoom(v,'a');
  expect(open).toHaveBeenCalledExactlyOnceWith('a',false,true);
  inspectRoom(v,'wrong');
  inspectRoom(v,'foreign');
  inspectRoom({...v,gm:false},'a');
  inspectRoom({...v,encounter:'battle'},'a');
  inspectRoom({...v,pausedEncounter:'pause',separateBoard:{}},'a');
  vi.stubGlobal('adventureCanManage',()=>false);
  inspectRoom(v,'a');
  expect(open).toHaveBeenCalledOnce();
});
