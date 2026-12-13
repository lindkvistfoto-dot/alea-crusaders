import {RealtimeClient} from '@supabase/realtime-js';

// One private, receive-only inbox per account and encounter. PostgreSQL decides
// who may see the cue. A socket failure must never disable the durable reader.
export function directChannel({url,key,token,user,id,receive,reconcile,receipt,decision,round,turn=()=>{},status=()=>{},Client=RealtimeClient}){
  const owner=user(),topic='alea-cues:'+id+':'+owner;
  let closed=false,lastToken=token(),signal,watch;
  const socket=new Client(url.replace(/^https:/,'wss:')+'/realtime/v1',{
    params:{apikey:key},accessToken:async()=>user()===owner?token():null
  });
  const channel=socket.channel(topic,{config:{private:true}});
  channel.on('broadcast',{event:'turn-control'},({payload})=>{
    if(!closed&&user()===owner&&token()&&payload?.fight===id)turn();
  });
  if(receipt)channel.on('broadcast',{event:'receipt'},({payload})=>{
    if(!closed&&user()===owner&&token()&&payload?.fight===id)receipt(payload);
  });
  if(round)channel.on('broadcast',{event:'kandra-round'},({payload})=>{
    if(!closed&&user()===owner&&token()&&payload?.fight===id)round(payload);
  });
  if(decision)channel.on('broadcast',{event:'kandra-decision'},({payload})=>{
    if(!closed&&user()===owner&&token()&&payload?.fight===id)decision(payload);
  });
  channel.on('broadcast',{event:'cue'},({payload})=>{
    if(!closed&&user()===owner&&token()&&payload?.fight===id)receive(payload);
  });
  // The SDK snapshots the JWT at subscribe time. An anonymous first join
  // would be rejected by the inbox policy even with a valid session.
  const authenticated=socket.setAuth(lastToken);
  void authenticated.then(()=>{
    if(closed||user()!==owner)return;
    channel.subscribe(state=>{
      if(closed)return;
      status(state);
      if(state==='SUBSCRIBED')void reconcile();
    });
  }).catch(()=>{if(!closed)status('FALLBACK');});
  const timer=setInterval(()=>{
    if(user()!==owner||!token()){close();return;}
    if(token()!==lastToken){
      const next=token();
      void socket.setAuth(next).then(()=>{lastToken=next;}).catch(()=>status('TOKEN_RETRY'));
    }
  },5000);
  function close(){
    if(closed)return;
    closed=true;clearInterval(timer);
    if(signal)void socket.removeChannel(signal).catch(()=>{});
    void socket.removeChannel(channel).catch(()=>{}).finally(()=>socket.disconnect());
    status('CLOSED');
  }
  // The GM can opt into the same row-policy-filtered revision feed as
  // the player on this socket. A revision only wakes the normal reader.
  close.watchState=onChange=>{
    if(closed||watch||!onChange)return;
    watch=onChange;
    void authenticated.then(()=>{
      if(closed||user()!==owner||!token())return;
      signal=socket.channel('encounter-state:'+id);
      signal.on('postgres_changes',{event:'UPDATE',schema:'public',table:'adventure_live_signals',
        filter:'encounter_id=eq.'+id},({new:row})=>{
        if(!closed&&user()===owner&&token()&&row?.encounter_id===id&&Number.isSafeInteger(row.state_revision))
          watch(row.state_revision);
      });
      signal.subscribe();
    }).catch(()=>{ /* The regular check is independent of this subscription. */ });
  };
  return close;
}

// The RPC cursor belongs to the durable reader. Advancing it on a push would
// skip events lost in transit. Keep delivered revisions until a read covers them.
export function cueGate(deliver){
  let floor=null;
  const pushed=new Set();
  return {
    // A row hint may cover a burst of already painted dice. A gap,
    // a refused cue or a long burst requires ordered reconciliation.
    contiguous(revision){
      if(floor===null||!Number.isSafeInteger(revision)||revision<=floor||revision-floor>64)return false;
      for(let n=floor+1;n<=revision;n++)if(!pushed.has(n))return false;
      return true;
    },
    needsRead(previous){return previous!=null&&floor!==null&&previous>floor&&!pushed.has(previous);},
    accept(event,source){
      const n=event.revision;
      if(!Number.isSafeInteger(n)||n<=0||floor===null||n<=floor||pushed.has(n))return;
      if(deliver(event,source)!==false)pushed.add(n);
    },
    commit(revision){
      floor=revision;
      for(const n of pushed)if(n<=floor)pushed.delete(n);
    },
    reset(){floor=null;pushed.clear();}
  };
}

// A bounded, local trace contains no names, rolls, tokens or map coordinates.
// A frame opportunity is a rendering proxy. Clock skew rules out interpreting
// sentAt as a one-way measurement without an independent clock calibration.
export function frameTrace(onFrame=()=>{},serverTime=()=>null){
  const samples=[];
  let status='CONNECTING';
  const api={snapshot:()=>({status,samples:samples.map(s=>({...s}))})};
  return {api,status:value=>{status=value;},record(event,source,received){
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(document.hidden)return;
      onFrame(event);
      const frame=Date.now();
      samples.push({serverFrame:serverTime(frame),cueId:event.cueId,kind:event.kind,revision:event.revision??null,logId:event.logId??null,
        source,sentAt:event.sentAt??null,received,frame});
      if(samples.length>200)samples.shift();
    }));
  }};
}
