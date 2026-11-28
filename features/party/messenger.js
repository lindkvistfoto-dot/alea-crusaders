// One mailbox per signed-in account and campaign. A Realtime revision is a wake-up,
// never a delivery or read receipt. A recipient acknowledges actual message payloads.
export const pageSize=35;
export function createMessenger(campaign,user,{request,changed,identity}) {
  const listeners=new Set(), rooms=new Map();
  let hydrated=false, closed=false, running, queued=false, timer, backoff=1000;
  function rpc(name,args) {
    if(closed) throw Error('Inkorgen är stängd.');
    return request('rpc/messenger_'+name,{method:'POST',body:JSON.stringify({c:campaign,...args})});
  }
  async function reconcile() {
    queued=true;
    if(running) return running;
    running=(async()=>{
      do {
        queued=false;
        const [summary,incoming]=await Promise.all([rpc('overview',{}),rpc('incoming',{})]);
        if(closed) return;
        hydrated=true;rooms.clear();
        for(const row of summary) rooms.set(row.kind==='DM'?row.peer:row.kind,row);
        changed();
        for(const callback of listeners) callback();
        if(incoming.length) {
          await rpc('ack',{ids:incoming.map(m=>m.seq),seen:false});
          if(incoming.length===100) queued=true;
        }
      } while(queued && !closed);
      backoff=1000;
    })().finally(()=>{running=null});
    return running;
  }
  function schedule(delay=80) {
    if(closed || timer) return;
    timer=setTimeout(()=>{timer=null;reconcile().catch(()=>{
      if(!closed){schedule(backoff);backoff=Math.min(30000,backoff*2)}
    });},delay);
  }
  return {
    identity, user,
    totalUnread:()=>Array.from(rooms.values()).reduce((sum,r)=>sum+Number(r.unread),0),
    sections:(offset,limit)=>rpc('sections',{page_offset:offset,page_limit:limit}),
    info:p=>rooms.get(p.owner), schedule,
    listen(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
    async ready(){if(!hydrated) await reconcile()},
    async history(p,{before,from,after,until,limit=pageSize}={}) {
      const room=rooms.get(p.owner);
      if(!room || closed) return [];
      const params=new URLSearchParams({thread_id:'eq.'+room.room,order:'seq.'+(after||from?'asc':'desc'),limit:String(limit)});
      if(before) params.append('seq','lt.'+before);
      if(after) params.append('seq','gt.'+after);
      if(from) params.append('seq','gte.'+from);
      if(until) params.append('seq','lte.'+until);
      const rows=await request('messenger_history_view?'+params);
      return rows.sort((a,b)=>a.seq-b.seq);
    },
    async mark(p,ids){if(ids.length){await rpc('ack',{ids,seen:true});schedule()}},
    async send(p,text,id){
      if(p.owner==='SYSTEM' || p.self) throw Error('Skrivskyddad konversation.');
      await rpc('send',{peer:p.owner==='GROUP'?null:p.owner,body_text:text,request:id});
      await reconcile();
    },
    close(){closed=true;clearTimeout(timer);rooms.clear();listeners.clear()}
  };
}
