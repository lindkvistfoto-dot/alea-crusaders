import {it,expect} from 'vitest';
import {reportSnapshot} from '../features/party/rehearsal-report.js';

it('exports separate views with anonymous player labels and keeps clock gaps distinct from zero',()=>{
  const player='person@example.test';
  const dev={id:player,age:2,data:{seconds:4,frames:220,rolls:0,late:0,measured:0,serverMax:null,
    requests:3,unknown:'sensitive',cameraFps:NaN}};
  const input={user:'private',campaign:'campaign-id',connected:true,rehearsal:{round:2,fight:'hidden-uuid',
    devices:[{id:'secret-gm',gm:true,data:{fps:59.8,attacks:5}},dev,{...dev,stale:true},{id:'other-user',data:{hidden:true}}]},
    players:[{id:player,ms:null,requests:12,missing:2,ip:'private'}],
    delivery:{dice:{complete:2,total:3,max:420,late:1},private:{max:1}},
    local:{roll:{max:31,count:1,late:0,email:player}}};
  const exportData=reportSnapshot(input);
  const output=JSON.stringify(exportData);
  expect(output).not.toMatch(/sensitive|example|other-user|private|campaign-id|hidden-uuid|secret-gm/);
  expect(exportData.devices.map(d=>[d.account,d.view])).toEqual([['SL',1],['Spelare 1',1],['Spelare 1',2],['Spelare 2',1]]);
  expect(exportData.devices[1]).toMatchObject({rolls:0,serverMax:null,measured:0,cameraFps:null,requests:3});
  expect(exportData.devices[2].stale).toBe(true);
  expect(exportData.devices[3].hidden).toBe(true);
  expect(exportData.lastMinute.players[0]).toMatchObject({account:'Spelare 1',ms:null,missing:2,requests:12});
  expect(exportData.lastMinute.delivery).toEqual({dice:{complete:2,total:3,max:420,late:1}});
  expect(exportData.lastMinute.local).toEqual({roll:{max:31,count:1,late:0}});
});

it('does not trust arbitrary strings as report counters',()=>{
  const snapshot=reportSnapshot({rehearsal:{round:'private',devices:[{data:{fps:'private',busy:-1}}]},
    players:[{requests:'private'}],local:{roll:{count:'private',late:0}}});
  expect(JSON.stringify(snapshot)).not.toContain('private');
  expect(snapshot.devices[0].busy).toBeNull();
  expect(snapshot.round).toBeNull();
});

it('retains the real view counters after a room update and discards transport identities',async()=>{
  const {rehearsalMeter,rehearsalRoom}=await import('../features/map/encounter-rehearsal.js');
  const tab='00000000-0000-4000-8000-000000000001';
  const client=rehearsalMeter({tab,now:()=>10});
  client.visible(true);
  client.map(10,null,[]);
  client.map(70,null,[]);
  client.firstFrame(32,335);
  client.roll();
  const room=rehearsalRoom(()=>400);
  room.receive('guest-uuid',client.packet());
  const rehearsal=room.read('battle-uuid',3,'gm-uuid',null);
  const output=reportSnapshot({rehearsal,players:[]});
  expect(output.devices[1]).toMatchObject({rolls:1,measured:1,late:1,gaps:1,longest:60,serverMax:335});
  expect(JSON.stringify(output)).not.toContain(tab);
  expect(JSON.stringify(output)).not.toContain('uuid');
});
