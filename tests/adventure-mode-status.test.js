import {expect,it} from 'vitest';
import {campaignEncounterQuery,desktopMapModes} from '../features/map/adventure-mode-status.js';

const maps=[{id:'by',campaign_id:'c',name:'Skelettbyn'},{id:'fight',campaign_id:'c',name:'Bystrid'},{id:'foreign',campaign_id:'d',name:'Hemlig karta'}];
const base={maps,campaign:'c',session:'s',explorationId:'by',rows:[]};
const encounter=(map_id,status='active',campaign_id='c',session_id='s')=>({map_id,status,campaign_id,session_id});

it('shows campaign exploration independently of the active encounter map',()=>{
 expect(desktopMapModes({...base,rows:[encounter('fight')]})).toEqual({explore:'Skelettbyn',battle:'Bystrid',battleState:'active',battleMap:'fight'});
 expect(desktopMapModes({...base,local:encounter('by')})).toMatchObject({explore:'Skelettbyn',battle:'Skelettbyn',battleState:'active'});
});
it('marks pause, ignores stale scope and distinguishes no battle from a failed read',()=>{
 expect(desktopMapModes({...base,rows:[encounter('fight','paused')]}).battleState).toBe('paused');
 expect(desktopMapModes({...base,rows:[encounter('fight','active','d'),encounter('fight','active','c','old')]}).battle).toBe('Ingen aktiv strid');
 expect(desktopMapModes({...base,rows:null}).battle).toBe('Stridsstatus saknas');
 expect(desktopMapModes({...base,explorationId:null,session:null}).explore).toBe('Ingen aktuell karta');
});
it('never resolves a title or navigation target outside the viewer map list',()=>{
 expect(desktopMapModes({...base,rows:[encounter('foreign')]})).toMatchObject({battle:'Stridskarta',battleMap:null});
 expect(campaignEncounterQuery('c','s')).toContain('campaign_id=eq.c&session_id=eq.s&settings->>origin=eq.adventure');
});
