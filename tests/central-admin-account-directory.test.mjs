import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {PGlite} from '@electric-sql/pglite';
import {expect, it} from 'vitest';

const load=path=>readFileSync(new URL(path,import.meta.url),'utf8');

it('returns only central active account names and roles to authenticated administrators',async()=>{
 const db=new PGlite(), ids=Array.from({length:5},()=>crypto.randomUUID());
 const [admin, player, gm, withoutProfile, deleted]=ids;
 const read=async()=> (await db.query('select public.read_admin_account_directory() as directory')).rows[0].directory;
 const signIn=async(id='')=>db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
 try{
  await db.exec(`
   create role anon; create role authenticated; create role service_role;
   create schema auth; create schema private;
   create function auth.uid() returns uuid language sql stable as $uid$
     select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
   $uid$;
   create table auth.users(id uuid primary key,email text,deleted_at timestamptz);
   create table public.profiles(id uuid primary key references auth.users,display_name text,is_admin boolean not null default false,email text);
   create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $admin$
     select exists(select 1 from public.profiles where id=auth.uid() and is_admin)
   $admin$;
   grant all on public.profiles to authenticated,anon;
   grant usage on schema auth to authenticated;
   alter table public.profiles enable row level security;
   create policy profile_owner_read on public.profiles for select to authenticated using (id=auth.uid());
   create policy profile_owner_update on public.profiles for update to authenticated using (id=auth.uid()) with check (id=auth.uid());
   insert into auth.users values ${ids.map(id=>"('"+id+"','private@fixture.invalid',null)").join(',')};
   update auth.users set deleted_at=now() where id='${deleted}';
   insert into public.profiles values ('${admin}','  Admin  ',true,'private@fixture.invalid'),
    ('${player}','Player',false,'private@fixture.invalid'),('${gm}','GM',false,'private@fixture.invalid'),
    ('${deleted}','Deleted',false,'private@fixture.invalid');
  `);
  await db.exec(load('../supabase/migrations/20261207001500_central_admin_account_directory.sql'));
  await signIn(admin);
  expect(await read()).toEqual([
   {display_name:'Admin',is_admin:true},
   {display_name:'GM',is_admin:false},
   {display_name:'Player',is_admin:false},
   {display_name:null,is_admin:null}
  ]);
  await signIn(player);
  await expect(read()).rejects.toMatchObject({code:'42501'});
  const privileges=await db.query("select has_column_privilege('public.profiles','display_name','update') as own_name, has_column_privilege('public.profiles','is_admin','update') as role_change");
  expect(privileges.rows).toEqual([{own_name:true,role_change:false}]);
  await db.exec("update public.profiles set display_name='Updated' where id='"+player+"'");
  expect((await db.query('select display_name from public.profiles')).rows).toEqual([{display_name:'Updated'}]);
  await signIn(gm);
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await signIn(withoutProfile);
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await signIn();
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await db.exec("reset role; set role anon");
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await db.exec("reset role; set role service_role");
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await db.exec("reset role; update public.profiles set is_admin=false where id='"+admin+"'");
  await signIn(admin);
  await expect(read()).rejects.toMatchObject({code:'42501'});
  // Emergency reversal closes the directory only; it never broadens profile grants.
  await db.exec("reset role; update public.profiles set is_admin=true where id='"+admin+"'; revoke execute on function public.read_admin_account_directory() from authenticated;");
  await signIn(admin);
  await expect(read()).rejects.toMatchObject({code:'42501'});
  await signIn(player);
  const postRollback=await db.query("select has_column_privilege('public.profiles','display_name','update') as own_name, has_column_privilege('public.profiles','is_admin','update') as role_change");
  expect(postRollback.rows).toEqual([{own_name:true,role_change:false}]);

 }finally{await db.close()}
},20_000);

const app=load('../legacy/app.js');
const html=load('../index.html');
const frag=app.slice(app.indexOf('let adminAccountsRevision=0;'),app.indexOf('let adminSelectedSiteId=null;'));
function ui(dbJson){
 const node=()=>({children:[],textContent:'',hidden:true,disabled:false,
  append(...children){this.children.push(...children)},replaceChildren(){this.children=[]},classList:{contains:()=>false}});
 const status=node(), table=node(), rows=node(), refresh=node();
 const nodes={admin:node(),adminAccountsStatus:status,adminAccountsTable:table,adminAccountsRows:rows,adminAccountsRefresh:refresh};
 const ctx={
  $:id=>nodes[id],document:{createElement:node},activeAdminSection:'users',
  activeUser:()=>ctx.user,user:{id:'admin',admin:true},supabaseSession:{user:{id:'admin'}},
  AbortSignal,dbJson
 };
 runInNewContext(frag,ctx);
 return {ctx,status,table,rows,refresh};
}

it('uses the Administration → Användare entry and has no local manage-account actions',()=>{
 expect(html).toContain("onclick=\"openAdminSection('users')\"");
 expect(html.match(/data-admin-section="users">([\s\S]*?)<\/section>/)[1]).not.toMatch(/addUser|Redigera|Ta bort|E-post/);
 expect(app).toContain("else if(activeAdminSection==='users'){\n  await refreshAdminAccounts();");
 expect(app).not.toContain('adminCountUsers');
 expect(frag).not.toContain('adminData');
});

it('renders central roles, missing profiles and literal text during a loading/refresh cycle',async()=>{
 let respond;
 const {ctx,rows,refresh,status,table}=ui((route,options)=>{
  expect(route).toBe('rpc/read_admin_account_directory');
  expect(options.method).toBe('POST');
  expect(options.cache).toBe('no-store');
  return new Promise(resolve=>{respond=resolve});
 });
 const pending=ctx.refreshAdminAccounts();
 expect(table.hidden).toBe(true);
 expect(refresh.disabled).toBe(true);
 expect(status.textContent).toContain('Läser in');
 respond([{display_name:'<b>Admin</b>',is_admin:true},{display_name:null,is_admin:null}]);
 await pending;
 expect(refresh.disabled).toBe(false);
 expect(table.hidden).toBe(false);
 expect(status.textContent).toBe('2 centrala användarkonton.');
 expect(rows.children.map(row=>row.children.map(cell=>cell.textContent))).toEqual([
  ['<b>Admin</b>','Administratör'],['Inget visningsnamn','Profil saknas']
 ]);
});

it('distinguishes no accounts from a failed read without exposing server error text',async()=>{
 const empty=ui(()=>[]);
 await empty.ctx.refreshAdminAccounts();
 expect(empty.status.textContent).toMatch(/Inga centrala/);
 expect(empty.table.hidden).toBe(true);
 const failed=ui(()=>{throw Error('private@fixture.invalid')});
 await failed.ctx.refreshAdminAccounts();
 expect(failed.status.textContent).toMatch(/Kunde inte läsa/);
 expect(failed.status.textContent).not.toContain('fixture.invalid');
 expect(failed.refresh.disabled).toBe(false);
});

it('discards a delayed privileged response on account change and clears it on leave',async()=>{
 let respond;
 const {ctx,rows,table}=ui(()=>new Promise(resolve=>{respond=resolve}));
 const pending=ctx.refreshAdminAccounts();
 ctx.user={id:'player',admin:false};
 ctx.supabaseSession={user:{id:'player'}};
 respond([{display_name:'Old admin',is_admin:true}]);
 await pending;
 expect(rows.children).toEqual([]);
 expect(table.hidden).toBe(true);
 ctx.clearAdminAccounts();
 expect(rows.children).toEqual([]);
});

it('fails closed before requesting a directory without a matching signed-in identity',async()=>{
 let calls=0;
 const {ctx,table,status}=ui(()=>{calls++;return []});
 ctx.supabaseSession=null;
 await ctx.refreshAdminAccounts();
 expect(table.hidden).toBe(true);
 expect(status.textContent).toBe('Administratörsbehörighet krävs.');
 ctx.supabaseSession={user:{id:'another-identity'}};
 await ctx.refreshAdminAccounts();
 expect(calls).toBe(0);
});

it('preserves older campaign administration and clears directory before LIVE Auth logout',()=>{
 expect(html).toContain("onclick=\"openAdminSection('campaigns')\"");
 expect(html).toContain("onclick=\"addCampaign()\"");
 expect(app).toContain('function saveCampaignEditor(id)');
 const start=app.indexOf('async function logoutUser(){');
 const auth=app.indexOf("fetch(ALEA_SUPABASE_CONFIG.endpoint('/auth/v1/logout?scope=local')",start);
 expect(start).toBeGreaterThan(-1);
 expect(auth).toBeGreaterThan(start);
 expect(app.slice(start,auth)).toContain('clearAdminAccounts();');
});
