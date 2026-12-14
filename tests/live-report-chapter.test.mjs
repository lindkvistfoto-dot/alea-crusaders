import {expect, it} from 'vitest';
import {readChapter} from '../features/campaign-suite/data.js';

const campaignId='10000000-0000-4000-8000-000000000010';
const session={id:'10000000-0000-4000-8000-000000000020',status:'closed'};
it('keeps older recaps and reads only the authorized closing message of the selected meeting',async()=>{
 const paths=[];
 const get=async path=>{
   paths.push(path);
   if(path.startsWith('game_sessions?'))return [{summary:'Tidigare'}];
   if(path.startsWith('rpc/read_group_endings?'))return [
    {session:campaignId,kind:'meeting',message:'Annan kväll'},
    {session:session.id,kind:'battle',message:'Strid'},
    {session:session.id,kind:'meeting',message:'Gemensamt avslut'}];
   return [];
 };
 expect((await readChapter({campaignId,session,get})).summary).toBe('Tidigare\n\nGemensamt avslut');
 const q=new URLSearchParams(paths.find(p=>p.startsWith('rpc/')).split('?')[1]);
 expect(q.get('p_campaign')).toBe(campaignId);
 expect(q.get('p_meetings')).toBe('{'+session.id+'}');
 paths.length=0;
 expect((await readChapter({campaignId,session:{...session,status:'active'},get})).summary).toBe('');
 expect(paths.some(path=>path.startsWith('rpc/'))).toBe(false);
});
