// Server timestamps are compared only with calibrated frame times. A receipt
// says the visible document had a frame opportunity, never that a human saw it.
export const cueKey=e=>e.revision?'r'+e.revision:e.logId?'l'+e.logId:e.cueId;
export function frameReports(now=Date.now){
  const pending=new Map(),reads=[];
  let reported=-Infinity,previousStatus=null;
  let boardOK=false,offset=null,best=Infinity,calibrated=0,last=0,connected=false,joins=0,healthy=false;
  return {
    board(ok){boardOK=ok;},
    status(s){connected=s==='SUBSCRIBED';if(connected)joins++;},
    frame(e){const key=cueKey(e);if(key)pending.set(key,now());if(pending.size>200)pending.delete(pending.keys().next().value);},
    request(){reads.push(now());while(reads[0]<now()-60000)reads.shift();},
    get healthy(){return healthy&&now()-last<16000;},
    fail(){healthy=false;reported=-Infinity;},
    serverTime(local){return offset===null?null:Math.round(local+offset);},
    prepare(){
      while(reads[0]<now()-60000)reads.shift();
      const start=now(),frames=[...pending].slice(0,64).map(([key,t])=>({key,at:offset===null?null:Math.round(t+offset)}));
      // An idle read needs no database broadcast. Leave enough margin for
      // the next five-second safety read before the GM marks a client stale.
      const status=[connected,boardOK,joins].join('/');
      const send=frames.length||status!==previousStatus||start-reported>=6500;
      const report=send?{frames,connected:connected&&boardOK,rejoins:Math.max(0,joins-1),requests:reads.length}:null;
      return {report,finish(batch){
        if(!Number.isFinite(batch?.clock))return;
        const end=now(),rtt=end-start;
        if(rtt>=0&&(rtt<best||end-calibrated>60000)){
          best=rtt;offset=batch.clock-(start+end)/2;calibrated=end;
        }
        healthy=true;last=end;
        if(report&&batch.accepted){
          reported=start;previousStatus=status;
          for(const {key} of frames)pending.delete(key);
        }
      }};
    }
  };
}

// Group only receipts for the same cue. A late or uncalibrated viewer
// must not disappear from the denominator when their connection goes stale.
function deliverySummary(events,viewers){
  const summary={};
  for(const [key,e] of events){
    if(!e.expected.size||!['dice','turn','move','loss'].includes(e.kind))continue;
    const row=summary[e.kind]??={total:0,complete:0,late:0,max:null};
    row.total++;
    let last=0;
    for(const id of e.expected){
      const at=viewers.get(id)?.frames.get(key);
      if(!Number.isFinite(at)||!Number.isFinite(e.sent)||at<e.sent){last=null;break;}
      last=Math.max(last,at-e.sent);
    }
    if(last===null)continue;
    row.complete++;
    if(last>300)row.late++;
    row.max=Math.max(row.max??0,last);
  }
  return summary;
}

export function healthMonitor(now=Date.now,diagnostics=false){
  const viewers=new Map(),events=new Map(),samples=[];
  let connected=false,connecting=true;
  function expire(){
    while(samples.length&&now()-samples[0].time>60000)samples.shift();
    for(const [key,e] of events)if(now()-e.time>60000)events.delete(key);
    for(const [id,p] of viewers)if(now()-p.last>120000)viewers.delete(id);
  }
  return {
    status(s){connecting=false;connected=s==='SUBSCRIBED';},
    timing(kind,ms){
      if(!diagnostics||!['queue','roll','damage'].includes(kind)||!Number.isFinite(ms)||ms<0)return;
      samples.push({kind,ms,time:now()});
      if(samples.length>600)samples.shift();
    },
    cue(e){
      expire();const key=cueKey(e);if(!key||events.has(key))return;
      events.set(key,{time:now(),kind:e.kind,sent:e.sentAt,expected:new Set([...viewers].filter(([,p])=>now()-p.last<16000).map(([id])=>id))});
      if(events.size>200)events.delete(events.keys().next().value);
    },
    receipt(p){
      expire();if(!p?.user||!Array.isArray(p.frames))return;
      const prev=viewers.get(p.user),frames=prev?.frames||new Map();
      for(const f of p.frames)frames.set(f.key,f.at);
      while(frames.size>200)frames.delete(frames.keys().next().value);
      viewers.set(p.user,{...p,last:now(),frames});
    },
    snapshot(){
      expire();
      const players=Array.from(viewers,([id,p])=>{
        let ms=null,missing=0,late=0,unresolved=false,latest=0;
        for(const [key,e] of events){
          if(p.frames.has(key)){
            latest=e.time;
            const t=p.frames.get(key),delta=t-e.sent;
            ms=Number.isFinite(t)&&delta>=0?delta:null;
            if(ms>300)late++;
          }else if(e.expected.has(id)&&now()-e.time>7000)missing++;
        }
        for(const [key,e] of events)if(e.time>=latest&&e.expected.has(id)&&now()-e.time>7000&&!p.frames.has(key))unresolved=true;
        const stale=now()-p.last>16000;
        return {id,ms,missing,late,requests:p.requests,rejoins:p.rejoins,stale,
          problem:!connected||stale||!p.connected||unresolved||ms>300};
      });
      if(!diagnostics)return {connected,connecting,players};
      const local={};
      for(const {kind,ms} of samples){
        const row=local[kind]??={count:0,max:0,late:0};
        row.count++;
        row.max=Math.max(row.max,Math.round(ms));
        if(ms>300)row.late++;
      }
      return {connected,connecting,players,local,delivery:deliverySummary(events,viewers)};
    },
    clear(){samples.length=0;events.clear();viewers.clear();connected=false;connecting=true;}
  };
}

// A full ID manifest handles late commits, edits, undo and disappearing rows.
export function mergeIndicators(previous,{tags,changed}){
  const rows=new Map(previous.map(row=>[String(row.id),row]));
  for(const row of changed)rows.set(String(row.id),row);
  return Object.keys(tags).sort((a,b)=>Number(a)-Number(b)).map(id=>{
    if(!rows.has(id))throw Error('Ofullständig skadehistorik');
    return rows.get(id);
  });
}
