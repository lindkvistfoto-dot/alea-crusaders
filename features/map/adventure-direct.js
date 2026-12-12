import {RealtimeClient} from '@supabase/realtime-js';

// One private, receive-only inbox per account and encounter. PostgreSQL decides
// who may see the cue. A socket failure must never disable the durable reader.
export function directChannel({url,key,token,user,id,receive,reconcile,receipt,decision,round,turn=()=>{},status=()=>{},Client=RealtimeClient}){
  const owner=user(),topic='alea-cues:'+id+':'+owner;
  let closed=false,lastToken=token();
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
  void socket.setAuth(lastToken).then(()=>{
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
    void socket.removeChannel(channel).catch(()=>{}).finally(()=>socket.disconnect());
    status('CLOSED');
  }
  return close;
}

// The RPC cursor belongs to the durable reader. Advancing it on a push would
// skip events lost in transit. Keep delivered revisions until a read covers them.
export function cueGate(deliver){
  let floor=null;
  const pushed=new Set();
  return {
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
