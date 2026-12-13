import {describe,expect,it} from 'vitest';
import {initiativeSidebar} from '../features/map/initiative-sidebar.js';

const fight=(round,id='bystrid')=>({id,round_number:round,phase:'movement',status:'active'});
const actor=(id,rank,total,extra={})=>({id,name_snapshot:id,state:{
  initiative_rank:rank,initiative_total:total,initiative_roll:total-10,smi:10
},...extra});
const rows=(projection)=>projection.rows.map(({actor,initiative})=>
  [actor.id,initiative?.initiative_rank,initiative?.initiative_total]);

describe('initiativ i sidopanelen',()=>{
  it('keeps the previous ranks, values and actual row order through a reversed roll',()=>{
    const project=initiativeSidebar();
    project(fight(1),[actor('Astrid',2,15),actor('Vakten',1,20)],false);
    const current=[actor('Astrid',1,19),actor('Vakten',2,18)];
    const held=project(fight(2),current,true);
    expect(held.label).toBe('Föregående runda');
    expect(rows(held)).toEqual([['Vakten',1,20],['Astrid',2,15]]);
    expect(current[0].state.initiative_rank).toBe(1);
    expect(rows(project(fight(2),current,true))).toEqual(rows(held));
    expect(project(fight(2),current,false).rows.map(row=>row.actor.id)).toEqual(['Astrid','Vakten']);
    expect(rows(project(fight(3),current,true))).toEqual([['Astrid',1,19],['Vakten',2,18]]);
  });
  it('starts unranked and never carries an order between fights',()=>{
    const project=initiativeSidebar();
    const actors=[actor('Vakten',1,20),actor('Astrid',2,15)];
    expect(project(fight(1),actors,true).label).toBe('Slår initiativ …');
    expect(rows(project(fight(1),actors,true))).toEqual([['Astrid',undefined,undefined],['Vakten',undefined,undefined]]);
    project(fight(1),actors,false);
    expect(project(fight(2,'other'),actors,true).label).toBe('Slår initiativ …');
  });
  it('respects the current visible roster and never borrows a new figure’s roll',()=>{
    const project=initiativeSidebar();
    project(fight(1),[actor('Borttagen',1,20),actor('Dold',2,17),actor('Astrid',3,15)],false);
    const gm=[actor('Lyra',1,20),actor('Dold',2,19,{visible_to_players:false}),actor('Astrid',3,16)];
    expect(rows(project(fight(2),gm,true))).toEqual([
      ['Astrid',3,15],['Lyra',undefined,undefined],['Dold',undefined,undefined]
    ]);
    expect(rows(project(fight(2),gm.filter(a=>a.visible_to_players!==false),true))).toEqual([
      ['Astrid',3,15],['Lyra',undefined,undefined]
    ]);
  });
  it('does not delay a mid-round reload when no animation is requested',()=>{
    const project=initiativeSidebar();
    expect(project(fight(4),[actor('Astrid',2,15),actor('Lyra',1,20)],false)
      .rows.map(row=>row.actor.id)).toEqual(['Lyra','Astrid']);
  });
});
