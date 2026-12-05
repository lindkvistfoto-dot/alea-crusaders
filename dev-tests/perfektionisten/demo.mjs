import {projectPerfektionisten} from './model.mjs';
const $=id=>document.getElementById(id);
const campaign='rehearsal';
const tierName={bronze:'Brons',silver:'Silver',gold:'Guld'};
const outcomeName={perfect:'Perfekt',success:'Lyckat',special:'Särskilt'};
let events=[],pending=null,sequence=0;
const character=()=>$('character').value;
const meeting=()=>$('meeting').value==='none'?null:$('meeting').value;
function add(outcome,note,who=character(),when=meeting()){
  const id=++sequence;
  events.push({id,campaign_id:campaign,actor_source_type:'character',actor_source_id:who,session_id:when,
    journal_entry_id:'exempel-'+id,event_type:'play.skill_resolved',payload:{result:{outcome}},note});
}
function correctable(){
 const corrected=new Set(events.map(e=>e.corrects_event_id));
 return events.filter(e=>e.actor_source_id===character()&&e.session_id===meeting()&&!corrected.has(e.id)).at(-1);
}
function refresh(text){
 $('roll').disabled=!!pending;$('special').disabled=!!pending;
 $('confirm').disabled=!pending;$('fail').disabled=!pending;$('undo').disabled=!!pending||!correctable();
 const visible=events.filter(e=>e.actor_source_id===character()&&e.session_id===meeting()).slice(-12);
 const corrected=new Set(events.map(e=>e.corrects_event_id));
 let nodes=visible.map(e=>{
   const li=document.createElement('li');
   li.textContent=outcomeName[e.payload.result.outcome]+': '+e.note+(corrected.has(e.id)?' (rättat)':'');
   if(corrected.has(e.id))li.dataset.corrected='';
   return li;
 });
 if(!nodes.length){const li=document.createElement('li');li.textContent='Inga färdiga slag ännu.';nodes=[li]}
 $('log').replaceChildren(...nodes);
 const projection=projectPerfektionisten(events,character(),campaign);
 const best=projection?.bestMeetingCount??0;
 let effective=events.filter(e=>e.actor_source_id===character()&&e.session_id===meeting()&&!corrected.has(e.id)&&e.payload?.result?.outcome==='perfect').length;
 $('medal').dataset.tier=projection?.bestTier??'empty';
 $('tier').textContent=projection?tierName[projection.bestTier]:'Ingen nivå ännu';
 $('count').textContent=(projection?.qualifyingMeetings??0)+' kvalificerade spelmöten';
 $('best').textContent=projection?'Bästa kvalificerade möte: '+best+' perfekta slag':'Ännu inget möte med minst två perfekta slag.';
 const note=meeting()===null?'Räknas inte utanför spelmöte.':effective+' perfekta slag i det här mötet.';
 $('status').textContent=text?text+' '+note:note;
}
$('roll').onclick=()=>{pending={who:character(),when:meeting()};refresh('D20 visar 1. Inget loggas förrän kontrollslaget är klart.')};
for(const [id,outcome,note] of [['confirm','perfect','1 + lyckad kontroll'],['fail','success','1 + missad kontroll']]){
 $(id).onclick=()=>{if(!pending)return;add(outcome,note,pending.who,pending.when);pending=null;refresh(note+'.')};
}
$('special').onclick=()=>{add('special','bekräftat särskilt slag');refresh('Särskilda slag räknas inte.')};
$('undo').onclick=()=>{const event=correctable();if(!event)return;
 events.push({id:++sequence,campaign_id:campaign,corrects_event_id:event.id,event_type:'play.event_correction'});
 refresh('Slaget rättades och förhandsutfallet räknades om.');};
for(const id of ['character','meeting'])$(id).onchange=()=>{
 const message=pending?'Påbörjat exempelslag avbröts när urvalet ändrades.':'';
 pending=null;refresh(message);};
$('example').onclick=()=>{
 events=[];pending=null;sequence=0;$('character').value='lyra';$('meeting').value='library';
 for(const [sid,n] of [['gate',2],['library',5]])for(let i=0;i<n;i++)add('perfect','1 + lyckad kontroll','lyra',sid);
 refresh('Två kvalificerade möten. Prova att rätta senaste slaget.');
};
$('reset').onclick=()=>{events=[];pending=null;sequence=0;$('character').value='lyra';$('meeting').value='gate';refresh('Provdata nollställda.')};
refresh();
