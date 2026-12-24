import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
const markup=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const recoverySource=source.slice(source.indexOf('// Recovery sessions are kept separate'),source.indexOf('function saveAdmin',source.indexOf('// Recovery sessions are kept separate')));
const response=(body={},status=200)=>({ok:status<300,status,json:async()=>body});
function harness(href='https://development.alea-crusaders.pages.dev/',name='development'){
 const nodes=new Map();
 function node(id){
  if(nodes.has(id))return nodes.get(id);
  const fields=new Map(),button={disabled:false},classes=new Set(['hidden']);
  const el={value:'',disabled:false,textContent:'',onclick:null,onsubmit:null,
   classList:{toggle:(key,on)=>on?classes.add(key):classes.delete(key),contains:key=>classes.has(key)},
   elements:{namedItem:key=>{if(!fields.has(key))fields.set(key,{value:'',focus:vi.fn()});return fields.get(key);}},
   reset:()=>{for(const field of fields.values())field.value='';},focus:vi.fn(),
   querySelector:selector=>selector==='.login-sub'?node('subtitle'):button};
  nodes.set(id,el);return el;
 }
 const fetch=vi.fn();
 const window={location:{href},history:{state:null,replaceState:vi.fn()}};
 const context={window,URL,URLSearchParams,fetch,showLogin:vi.fn(),restoreSession:vi.fn().mockResolvedValue(false),enterApp:vi.fn(),
  supabaseSession:null,SUPABASE_KEY:'TEST_PUBLIC_KEY',ALEA_SUPABASE_CONFIG:{name,endpoint:p=>'https://test.supabase.co'+p},$:node};
 const api=runInNewContext(recoverySource+'\n({startPasswordRecovery,initLogin})',context);
 const visible=id=>!node(id).classList.contains('hidden');
 const submit=id=>node(id).onsubmit({preventDefault:()=>{}});
 return {api,node,fetch,window,context,visible,submit};
}
describe('DEV password recovery',()=>{
 it('exposes self-service from login and hides it in LIVE',async()=>{
  expect(markup).toContain('id="passwordRecoveryStart"');
  const dev=harness();await dev.api.initLogin();expect(dev.visible('passwordRecoveryStart')).toBe(true);
  await dev.node('passwordRecoveryStart').onclick();expect(dev.visible('passwordRecoveryRequestForm')).toBe(true);
  const live=harness('https://alea-crusaders.pages.dev/','live');await live.api.initLogin();
  expect(live.visible('passwordRecoveryStart')).toBe(false);expect(await live.api.startPasswordRecovery({manual:true})).toBe(false);expect(live.fetch).not.toHaveBeenCalled();
 });
 it('requests recovery with a fixed DEV destination and does not enumerate accounts',async()=>{
  const h=harness();await h.api.startPasswordRecovery({manual:true});
  h.node('passwordRecoveryRequestForm').elements.namedItem('email').value='fixture@example.invalid';
  h.fetch.mockResolvedValueOnce(response({}));await h.submit('passwordRecoveryRequestForm');
  expect(h.fetch.mock.calls[0][0]).toBe('https://test.supabase.co/auth/v1/recover?redirect_to=https%3A%2F%2Fdevelopment.alea-crusaders.pages.dev%2F');
  expect(JSON.parse(h.fetch.mock.calls[0][1].body)).toEqual({email:'fixture@example.invalid'});
  const message=h.node('passwordRecoveryStatus').textContent;
  h.fetch.mockResolvedValueOnce(response({error:'not found'},400));await h.submit('passwordRecoveryRequestForm');
  expect(h.node('passwordRecoveryStatus').textContent).toBe(message);
 });
 it('does not consume a first-party recovery link until a human confirms it',async()=>{
  const h=harness('https://development.alea-crusaders.pages.dev/?recovery=1#type=recovery&token_hash=FAKE_HASH');
  await h.api.startPasswordRecovery();
  expect(h.fetch).not.toHaveBeenCalled();expect(h.visible('passwordRecoveryConfirmLink')).toBe(true);
  expect(String(h.window.history.replaceState.mock.calls[0][2])).not.toContain('FAKE_HASH');
  h.fetch.mockResolvedValueOnce(response({access_token:'FAKE_TOKEN'})).mockResolvedValueOnce(response({id:'fixture',email:'fixture@example.invalid'}));
  await h.node('passwordRecoveryConfirmLink').onclick();
  expect(JSON.parse(h.fetch.mock.calls[0][1].body)).toEqual({token_hash:'FAKE_HASH',type:'recovery'});
  expect(h.fetch.mock.calls[1][1].headers.Authorization).toBe('Bearer FAKE_TOKEN');
  expect(h.visible('passwordRecoveryForm')).toBe(true);
  h.node('passwordRecoveryForm').elements.namedItem('password').value='new fixture password';
  h.node('passwordRecoveryForm').elements.namedItem('confirmation').value='new fixture password';
  h.fetch.mockResolvedValueOnce(response({}));await h.submit('passwordRecoveryForm');
  expect(h.fetch.mock.calls[2][1].method).toBe('PUT');expect(h.node('passwordRecoveryStatus').textContent).toContain('ändrats');
  expect(h.context.enterApp).not.toHaveBeenCalled();
 });
 it('retains the existing implicit recovery callback',async()=>{
  const h=harness('https://development.alea-crusaders.pages.dev/#type=recovery&access_token=FAKE_TOKEN&refresh_token=FAKE_REFRESH');
  h.fetch.mockResolvedValueOnce(response({id:'fixture'}));await h.api.startPasswordRecovery();
  expect(h.visible('passwordRecoveryForm')).toBe(true);
  expect(String(h.window.history.replaceState.mock.calls[0][2])).not.toContain('FAKE');
 });
 it('offers another request on invalid callback rather than returning silently to login',async()=>{
  const h=harness('https://development.alea-crusaders.pages.dev/?recovery=1');
  await h.api.startPasswordRecovery();expect(h.visible('passwordRecoveryRequestForm')).toBe(true);expect(h.fetch).not.toHaveBeenCalled();
 });
 it('supports a recovery OTP from the latest email and rejects an invalid code gracefully',async()=>{
  const h=harness();await h.api.startPasswordRecovery({manual:true});
  const fields=h.node('passwordRecoveryCodeForm').elements;fields.namedItem('email').value='fixture@example.invalid';fields.namedItem('code').value='123456';
  h.fetch.mockResolvedValueOnce(response({},403));await h.submit('passwordRecoveryCodeForm');
  expect(JSON.parse(h.fetch.mock.calls[0][1].body)).toEqual({email:'fixture@example.invalid',token:'123456',type:'recovery'});
  expect(h.visible('passwordRecoveryRequestForm')).toBe(true);expect(h.visible('passwordRecoveryForm')).toBe(false);
 });
});
