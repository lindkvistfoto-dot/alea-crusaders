import {createPartyPanel,loadArt,partyFirstName,mobileScreen} from '../../features/party/panel.js';
import {verifiedHonorImageUrl} from '../../features/honors/honors-image-resolver.js';
import {createPersonDetails} from '../../features/party/person-details.js';
const sizes = document.querySelector('#sizes');
const notice = document.querySelector('#notice');
const colours = ['GREEN', 'YELLOW', 'RED'];
const statuses = ['På plats', 'Annan vy', 'Frånkopplad'];
const people = [
  ['SL', 'sl', 0, 0], ['Astrid Eldhjärta', 'astrid', 0, 2], ['Lyra Gråväv', 'lyra', 1, 0],
  ['Evalin Hugger från Caddo', 'evalin', 0, 1], ['Torin', '', 2, 0], ['Embla', '', 1, 1],
  ['Vidar', '', 0, 0], ['Sigrid', '', 0, 0],
].map(([name, portrait, status, unread]) => ({
  name:partyFirstName(name), portrait:portrait ? (portrait==='sl' ? '../../features/party/sl.webp' : 'scene/'+portrait+'.webp') : '',
  status, unread, colour:colours[status], statusLabel:statuses[status],
}));
const archetypes=[
  ['Krigare','Svärd'],['Magiker','Stav'],['Krigare','Kortsvärd']
];
for (const [i,person] of people.entries()) {
  person.owner='demo-'+i;
  person.letters=[];
  if (!i) continue;
  const [yrke,weapon]=archetypes[(i-1)%archetypes.length];
  person.character={id:person.owner,identity:{namn:person.name,yrke},
    base:{STY:{v:14},SMI:{v:13},INT:{v:12},FYS:{v:15}},
    live:{KP:13,KPmax:15,PSY:10,PSYmax:12},
    skills:['Upptäcka fara','Smyga','Klättra','Finna dolda ting','Simma','Rida','Orientering','Lyssna','Första hjälpen','Spåra','Läsa och skriva','Hoppa'].map((name,j)=>({name,fv:14-j%5,erf:0})),
    weapons:[{name:weapon,fv:14}],equipment:[{name:'Fackla',count:2,bep:1}]};
}
let count = 4;
let nextRecipient = 0;

async function start() {
  const response = await fetch('../../features/party/components.json');
  if (!response.ok) throw Error('Bildregistret kunde inte läsas.');
  const records=await response.json();
  const assets=records.map(record=>({...record,url:verifiedHonorImageUrl(record)}));
  const art=loadArt(assets,document.documentElement);
  const channels=['GROUP','SYSTEM'].map(channel=>({channel,owner:channel,name:channel==='GROUP'?'Följet':'System',
    letters:[],portrait:assets.find(a=>a.key==='ARCANE_MESSENGER_'+channel+'_PORTRAIT').url}));
  const all=[...people,...channels];
  const listeners=new Set(); let sequence=0;
  const seven={period:'meeting',period_session:'s7',meeting_number:7,session_date:'2026-11-21',has_next:true};
  const eight={period:'meeting',period_session:'s8',meeting_number:8,session_date:'2026-11-28',has_next:false};
  function letter(person,body,sender=person.owner,extra={}){
    const period={...eight,...extra};
    const when=new Date(period.session_date+'T17:00:00Z');when.setUTCMinutes(when.getUTCMinutes()+sequence*3);
    person.letters.push({...period,seq:++sequence,body,sender_id:sender,created_at:when.toISOString(),
      unread:sender!=='demo-me',recipients:1,delivered:0,seen:0,...extra});
  }
  letter(people[0],'Kartan visar en igenmurad port i norr.',people[0].owner,{...seven,unread:false});
  letter(people[1],'Jag stannar vid bron.',people[1].owner,{...seven,unread:false});
  letter(channels[0],'Vi slår läger vid kyrkan.',people[2].owner,{...seven,unread:false});
  letter(people[0],'Ta med anteckningarna till nästa möte.',people[0].owner,{...seven,period:'after',unread:false,created_at:'2026-11-25T17:20:00Z'});
  letter(people[0],'Ni hör steg från kryptan.',people[0].owner,{unread:false});
  letter(people[1],'Jag tar den östra trappan.',people[1].owner,{unread:false});
  const mobile=matchMedia(mobileScreen).matches;
  for (const p of people) {
    if (mobile) p.unread=0;
    for(let i=0;i<p.unread;i++)letter(p,'Jag väntar vid kryptans port.');
  }
  let detail, desktopView;
  letter(channels[0],'Vi samlas vid Silverporten före skymningen.',people[0].owner,{unread:false});
  letter(channels[0],'Jag tar med lyktan.',people[1].owner,{unread:true});
  letter(channels[1],'Ny utmärkelse · För att ha fört följet tryggt genom porten.',null,
    {title:'Väktare av Silverporten',icon_key:'award',destination:'trophy-room',unread:true});
  const inbox={
    user:'demo-me',identity:id=>all.find(p=>p.owner===id),ready:async()=>{},
    listen(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    totalUnread:()=>all.reduce((n,p)=>n+p.letters.filter(m=>m.unread).length,0),
    info:p=>{
      const list=all.find(a=>a.owner===p.owner)?.letters || [];
      return {first_unread:list.find(m=>m.unread)?.seq,latest:list.at(-1)?.seq,unread:list.filter(m=>m.unread).length};
    },
    sections(offset,limit){
      const groups=new Map();
      for(const peer of [...people.slice(0,count),...channels])for(const m of peer.letters){
        const key=[peer.owner,m.period,m.period_session].join('/');
        const row=groups.get(key) || {...m,room:peer.owner,peer:peer.owner,kind:peer.channel || 'DM',first_seq:m.seq,
          first_unread:null,unread:0,letters:0};
        row.preview=m.title || m.body;row.last_time=m.created_at;row.last_seq=m.seq;row.letters++;
        if(m.unread){row.unread++;row.first_unread??=m.seq}
        groups.set(key,row);
      }
      return [...groups.values()].sort((a,b)=>b.meeting_number-a.meeting_number ||
        Number(b.period==='after')-Number(a.period==='after') || b.last_seq-a.last_seq).slice(offset,offset+limit);
    },
    history(p,{before,after,from,until,limit=35}){
      const list=all.find(a=>a.owner===p.owner).letters.filter(m=>(!before||m.seq<before)&&(!after||m.seq>after)&&(!from||m.seq>=from)&&(!until||m.seq<=until));
      return after||from?list.slice(0,limit):list.slice(-limit);
    },
    mark(p,ids){for(const m of p.letters)if(ids.includes(m.seq))m.unread=false;update(p)},
    send(p,text){letter(p,text,'demo-me');update(p)}
  };
  function update(person) {
    person.unread=person.letters.filter(m=>m.unread).length;
    rows.find(entry=>entry.frame.getAttribute('aria-label')==='Visa '+person.name)?.refresh();
    panel.setSharedUnread(channels.reduce((n,c)=>n+inbox.info(c).unread,0));
    for(const fn of listeners)fn();
  }
  function desktop(person,trigger,messages) {
    window.aleaPartyCharacters.showParty(person,trigger,messages,(container,onTab)=>{
      desktopView=createPersonDetails(container,{sheet:()=>window.aleaPartyCharacters,inbox,onTab,onPeer:(p,intent)=>panel.openPerson(p,intent)});
      return desktopView;
    });
  }
  const panel = createPartyPanel(document.querySelector('#partyMount'), art, {
    opened:!mobile,
    onPortrait:(person,trigger)=>desktop(person,trigger,false),
    onDetails(container,person,messages){
      detail??=createPersonDetails(container,{sheet:()=>window.aleaPartyCharacters,inbox,onPeer:(p,intent)=>panel.openPerson(p,intent)});
      detail.select(person,messages);
    },
    onVisibility:full=>detail?.setVisible(full),
    onStatus(person) {
      person.status = (person.status + 1) % colours.length;
      person.colour = colours[person.status];
      person.statusLabel = statuses[person.status];
      notice.textContent = person.name + ' · ' + person.statusLabel;
    },
    onRead:(person,trigger,intent=true)=>desktop(person,trigger,intent),
  });
  let rows;
  function show(size) {
    count=size;
    nextRecipient=0;
    rows=panel.setPeople(people.slice(0,count));
    for (const button of sizes.querySelectorAll('button')) button.setAttribute('aria-pressed', String(Number(button.value)===count));
  }
  for (const li of document.querySelectorAll('li[data-lamp]')) {
    const img=new Image();
    img.src=art['LAMP_'+li.dataset.lamp];
    img.alt='';
    li.prepend(img);
  }
  for (const n of [1,3,4,5,8]) {
    const button = document.createElement('button');
    button.type = 'button'; button.value = n; button.textContent = n;
    button.onclick = () => show(n);
    sizes.append(button);
  }
  show(count);panel.setSharedUnread(channels.reduce((n,c)=>n+inbox.info(c).unread,0));
  document.querySelector('#send').onclick = () => {
    const i = nextRecipient++ % count;
    const p=people[i];
    letter(p,'Jag väntar vid kryptans port.');
    update(p); void detail?.refreshMail(); void desktopView?.refreshMail();
    notice.textContent = 'Ett nytt brev från ' + people[i].name + '.';
  };

}
start().catch(error => {notice.textContent = 'Spelarlistan kunde inte laddas. Ladda om sidan för att försöka igen.'; console.error(error);});
