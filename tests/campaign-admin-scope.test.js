import { describe,it,expect,vi } from 'vitest';
import { createAdminScope,listManagedCampaigns } from '../dev-tests/campaign-book/admin-scope.js';

const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const A=id(1),B=id(2),X=id(3),U=id(4),V=id(5);
const campaigns=[{id:A,name:'A'},{id:B,name:'B'},{id:X,name:'X'}];
const member=(campaign,user=U,role='gm')=>({campaign_id:campaign,user_id:user,role});
const promise=()=>{let resolve;const value=new Promise(f=>{resolve=f;});return {value,resolve};};

describe('separate admin campaign selection',()=>{
  it('only offers a GM own memberships, not play-only or unrelated memberships',async()=>{
    const read=vi.fn(async path=>path.startsWith('campaign_members?')?[member(A,U,'player'),member(B),member(X,V)]:campaigns);
    expect(await listManagedCampaigns(read,{user:U,admin:false})).toEqual([campaigns[1]]);
    expect(read.mock.calls[0][0]).toContain('user_id=eq.'+U+'&role=eq.gm');
    expect(decodeURIComponent(read.mock.calls[1][0])).toContain('id=in.('+B+')');
  });

  it('keeps A as play context while selecting and validating B for admin',async()=>{
    const read=vi.fn(async()=>campaigns);
    const ctrl=createAdminScope({read,getIdentity:()=>({user:U,admin:true})});
    ctrl.sync(A);await ctrl.refresh();
    expect(ctrl.state.scope.id).toBe(A);
    const draft=ctrl.select(B);
    expect(Object.isFrozen(draft)).toBe(true);
    expect(draft).toEqual({id:B,user:U,mode:'admin'});
    expect(await ctrl.verify(draft)).toBe(true);
    expect(ctrl.state.playId).toBe(A);
    expect(read.mock.calls.every(([path])=>path.startsWith('campaigns?'))).toBe(true);
  });

  it('allows authorized campaign selection without an active play campaign',async()=>{
    const read=vi.fn(async()=>campaigns);
    const ctrl=createAdminScope({read,getIdentity:()=>({user:U,admin:true})});
    expect(ctrl.sync(null)).toBe(true);
    await ctrl.refresh();
    expect(ctrl.state.scope).toBeNull();
    expect(ctrl.select(B).id).toBe(B);
    expect(await ctrl.verify(ctrl.state.scope)).toBe(true);
    expect(ctrl.state.playId).toBe('');
  });

  it('rejects a stale A form while its access refresh is running and B is selected',async()=>{
    let delayed;
    const ctrl=createAdminScope({read:()=>delayed?.value??Promise.resolve(campaigns),getIdentity:()=>({user:U,admin:true})});
    ctrl.sync(A);await ctrl.refresh();
    const old=ctrl.state.scope;
    delayed=promise();
    const permission=ctrl.verify(old);
    const next=ctrl.select(B);
    delayed.resolve(campaigns);
    expect(await permission).toBe(false);
    expect(ctrl.valid(old)).toBe(false);
    expect(ctrl.valid(next)).toBe(true);
  });

  it('refuses writes when GM role for selected campaign is revoked',async()=>{
    let memberships=[member(B)];
    const read=async path=>path.startsWith('campaign_members?')?memberships:campaigns;
    const ctrl=createAdminScope({read,getIdentity:()=>({user:U,admin:false})});
    ctrl.sync(A);await ctrl.refresh();const scope=ctrl.select(B);
    memberships=[member(B,U,'player')];
    expect(await ctrl.verify(scope)).toBe(false);
    expect(ctrl.state.scope).toBeNull();
    expect(ctrl.state.rows).toEqual([]);
  });

  it('discards a delayed result from an earlier login and clears selection on logout',async()=>{
    const delayed=promise();
    let identity={user:U,admin:true},responses=0;
    const ctrl=createAdminScope({read:()=>++responses===1?delayed.value:Promise.resolve([campaigns[1]]),getIdentity:()=>identity});
    ctrl.sync(A);const old=ctrl.refresh();identity={user:V,admin:true};ctrl.sync(B);await ctrl.refresh();
    delayed.resolve([campaigns[0]]);await old;
    expect(ctrl.state.scope).toEqual({id:B,user:V,mode:'admin'});
    const next=ctrl.state.scope;
    identity=null;ctrl.sync(null);
    expect(ctrl.state.scope).toBeNull();
    expect(ctrl.valid(next)).toBe(false);
  });

  it('fails closed when the permissions refresh cannot confirm access',async()=>{
    let unavailable=false;
    const ctrl=createAdminScope({read:async()=>{if(unavailable)throw Error('offline');return campaigns},getIdentity:()=>({user:U,admin:true})});
    ctrl.sync(A);await ctrl.refresh();
    const scope=ctrl.select(B);unavailable=true;
    expect(await ctrl.verify(scope)).toBe(false);
    expect(ctrl.valid(scope)).toBe(false);
    expect(ctrl.state.rows).toEqual([]);
  });
});
