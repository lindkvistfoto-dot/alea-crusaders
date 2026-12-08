import {describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const book=read('features/campaign-suite/app.js');
const journal=read('features/journal/journal.js');

function setup(){
 const cls=()=>{const set=new Set(['hidden']);return {
  contains:key=>set.has(key),remove:key=>set.delete(key),
  toggle:(key,on)=>on?set.add(key):set.delete(key)
 }};
 const ids=new Map();
 const get=id=>{
  if(!ids.has(id))ids.set(id,{classList:cls(),value:'',textContent:'',focus:vi.fn()});
  return ids.get(id);
 };
 const page=get('journalPage'),back=get('journalBack');
 back.textContent='Tillbaka';
 const parent={};
 page.parent=parent;
 page.closest=()=>page.parent===parent?null:page.parent;
 page.before=marker=>{marker.replaceWith=node=>{node.parent=parent}};
 const dialogs=[];
 const document={
  readyState:'loading',addEventListener(){},getElementById:get,createComment:()=>({}),
  body:{append:node=>dialogs.push(node)},
  createElement:()=>Object.assign(new EventTarget(),{
   setAttribute(){},append(node){node.parent=this},showModal(){this.open=true},
   close(){this.open=false;this.dispatchEvent(new Event('close'))},
   remove(){dialogs.splice(dialogs.indexOf(this),1)}
  })
 };
 const context={window:{},document,centralCampaignId:'one',centralCampaignRole:'gm',
  supabaseSession:{access_token:'fixture'},activeUser:()=>({id:'local'}),dbJson:vi.fn(async()=>[])};
 runInNewContext(journal.replace(/^import .*$/m,''),context);
 const host=Object.assign(new EventTarget(),{open:true});
 return {context,get,page,back,dialogs,host,parent,open:()=>context.window.aleaJournalOpenInBook(host)};
}

describe('Campaign book journal',()=>{
 it('places a single journal action after the spread, guarded by the current book scope',()=>{
  expect(book).toContain("button('Öppna kampanjjournalen'");
  expect(book).toContain('dialog.append(bar,hero,menu,spread,footer)');
  expect(book).toMatch(/if\(!sameScope\(bookScope,currentScope\(\)\)\).*\s+message.textContent=window.aleaJournalOpenInBook/);
 });
 it('borrows the existing journal once, then restores it on Back, Escape or book close',()=>{
  const {open,dialogs,page,parent,back,host}=setup();
  expect(open()).toBe(true);
  expect(open()).toBe(false);
  expect(page.parent).toBe(dialogs[0]);
  expect(page.classList.contains('hidden')).toBe(false);
  expect(back.focus).toHaveBeenCalled();
  dialogs[0].close();
  expect(page.parent).toBe(parent);
  expect(page.classList.contains('hidden')).toBe(true);
  expect(back.textContent).toBe('Tillbaka');
  expect(open()).toBe(true);
  host.dispatchEvent(new Event('close'));
  expect(dialogs).toHaveLength(0);
  expect(page.parent).toBe(parent);
 });
 it('requires an open book and authenticated campaign',()=>{
  const {context,host,open}=setup();
  host.open=false;expect(open()).toBe(false);
  host.open=true;context.supabaseSession=null;expect(open()).toBe(false);
 });
 it('preserves filters on return but clears drafts and rejects stale responses across roles',async()=>{
  const {context,open,get,dialogs}=setup();
  let resolve;
  context.dbJson.mockImplementationOnce(()=>new Promise(done=>{resolve=done}));
  open();
  get('journalNoteText').value='Private draft';
  get('journalSearch').value='filter';
  dialogs[0].close();open();
  expect(get('journalSearch').value).toBe('filter');
  dialogs[0].close();context.centralCampaignRole='player';open();
  expect(get('journalNoteText').value).toBe('');
  expect(get('journalNotes').classList.contains('hidden')).toBe(true);
  resolve([{id:'old',title:'Private entry',event_type:'note'}]);
  await new Promise(done=>setTimeout(done,0));
  expect(get('journalAll').innerHTML).not.toContain('Private entry');
 });
});
