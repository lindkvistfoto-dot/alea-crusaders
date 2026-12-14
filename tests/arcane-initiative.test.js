import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {initiativeEntries} from '../features/map/arcane-initiative.js';
import {grid} from '../src/features/dice/initiative/scene.js';
import {orientation,trayModel} from '../src/features/dice/initiative/dice.js';

const fight={id:'catacombs',status:'active',phase:'movement',round_number:8,active_actor_id:'a'};
const now=Date.parse('2026-12-12T12:53:00Z');
const actors=[
  {id:'a',side:'heroes',source_type:'character',name_snapshot:'Mira',visible_to_players:true},
  {id:'b',side:'enemies',source_type:'monster',name_snapshot:'Skelett',visible_to_players:true},
  {id:'c',side:'neutral',source_type:'npc',name_snapshot:'Vakt',visible_to_players:true},
  {id:'d',side:'enemies',source_type:'npc',name_snapshot:'Dold',visible_to_players:false},
  {id:'e',side:'heroes',source_type:'character',state:{in_reserve:true},visible_to_players:true},
  {id:'f',side:'heroes',source_type:'npc',name_snapshot:'Ande',visible_to_players:true}
];
const logs=actors.map(({id},index)=>({
  combat_id:fight.id,event_type:'initiative',round_number:8,actor_id:id,player_visible:true,
  created_at:new Date(now-25).toISOString(),details:{rank:index+1,die:10-index,smi:10,total:20-index}
}));
const show=(rows=actors,events=logs,gm=false)=>initiativeEntries(fight,rows,events,gm,now);

describe('Arcane round replay',()=>{
  it('uses the role, including allied SLP and enemy NPC, regardless of sorting or controller',()=>{
    const result=show([...actors].reverse(),[...logs].reverse(),true);
    expect(result.map(a=>[a.combatant_id,a.base,a.die,a.rank])).toEqual([
      ['a','#0b3522',10,1],['b','#641b1d',9,2],['d','#641b1d',7,4],
      ['c','#102e52',8,3],['f','#102e52',5,5]
    ]);
    expect(show([{...actors[0],is_npc:true}])[0].role).toBe('npc');
    expect(show([{...actors[0],owner_id:null}])[0].role).toBe('player');
  });
  it('has no empty ranks, placeholders, private names or reserve slots',()=>{
    const rows=show(actors,logs.map(e=>e.actor_id==='b'?{...e,player_visible:false}:e));
    expect(rows.map(a=>[a.name,a.rank])).toEqual([['Mira',1],['Vakt',2],['Ande',3]]);
    expect(show([actors[1]],logs.concat(logs))).toHaveLength(1);
  });
  it('never repeats the introduction when joining after an ordinary turn',()=>{
    const ended={...logs[0],event_type:'turn_end'};
    expect(show(actors,[ended,...logs])).toEqual([]);
    expect(show(actors,[{...ended,round_number:7},...logs])).toEqual(show());
    expect(show(actors,[{...ended,combat_id:'another'},...logs])).toEqual(show());
    expect(show(actors,[{...ended,player_visible:false},...logs])).toEqual(show());
  });
  it('does not present a pending or invalid result',()=>{
    for(const changes of [{phase:'initiative'},{active_actor_id:null},{status:'paused'},{round_number:9}]){
      expect(initiativeEntries({...fight,...changes},actors,logs,true,now)).toEqual([]);
    }
    expect(show(actors,[{...logs[0],details:{...logs[0].details,die:11}}])).toEqual([]);
  });
  it('keeps every die and label inside the board including partial rows',()=>{
    for(let n=1;n<=20;n++)for(let i=0;i<n;i++){
      const {x,y,scale}=grid(n,i);
      expect(x-139*scale).toBeGreaterThan(0);
      expect(x+139*scale).toBeLessThan(1080);
      expect(y-94*scale).toBeGreaterThan(300);
      expect(y+224*scale).toBeLessThan(1080);
    }
  });
  it('lands all ten recorded values on the original DiceBox mesh across all six motions',()=>{
    const data=JSON.parse(readFileSync('alea-dicebox-assets-v1.1.4/assets/dice-box/themes/default/default.json','utf8'));
    const {faces,geometry}=trayModel(data);
    expect(faces.size).toBe(10);
    const collider=data.meshes.find(m=>m.name==='d10_collider');
    for(let i=0;i<6;i++)for(let value=1;value<=10;value++){
      const {rotation}=orientation(faces.get(value),i,.78);
      // Read the highest physical face independently from the collider triangles.
      let highest=-Infinity,result;
      for(const [triangle,number] of Object.entries(data.colliderFaceMap.d10)){
        const points=collider.indices.slice(3*triangle,3*triangle+3).map(k=>{
          const [x,z,y]=collider.positions.slice(k*3,k*3+3);
          return new Vector3(x,y,z).applyQuaternion(rotation);
        });
        const height=Math.min(...points.map(p=>p.z));
        if(height>highest){highest=height;result=number;}
      }
      expect(result).toBe(value);
    }
    geometry.dispose();
  });
});
