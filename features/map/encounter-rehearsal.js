// DEV 116. Anonymous, per-view counters. No extra animation loop, readback,
// storage or request. The transport adds the authenticated account separately.
const numbers=['seconds','frames','fps','p95','longest','gaps','busy','cameraFrames','cameraFps',
  'attacks','closeups','wounds','rolls','moves','requests','errors','rpcMax','receiveMax',
  'serverMax','late','measured','longTasks','taskMax'];
const positive=n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const decimal=n=>Math.round(n*10)/10;
const maxMs=(m,d)=>Number.isFinite(d)&&d>=0?Math.max(m??0,Math.round(d)):m;
function cadence(map){
  let last,ms=0,n=0,gaps=0,longest=null;
  const bins=map?new Uint32Array(1001):null;
  return {
    add(now){
      const dt=now-last;last=now;
      if(!(dt>0))return;
      ms+=dt;n++;
      if(map){
        if(dt>50)gaps++;
        longest=maxMs(longest,dt);
        bins[Math.min(1000,Math.ceil(dt))]++;
      }
    },
    break(){last=undefined;},
    fps:()=>ms?decimal(1000*n/ms):null,
    intervals(){
      let p95=null;
      if(n){
        let left=Math.ceil(.95*n);
        for(let i=1;i<bins.length;i++)if((left-=bins[i])<=0){p95=i;break;}
      }
      return {p95,longest,gaps};
    }
  };
}

// A resolution can occupy hundreds of frames. Keep only a small bounded
// deduplication window. Action references never leave this function.
function unique(){
  const keys=new Set();let total=0;
  return {add(id){
    if(!id||keys.has(id))return;
    if(keys.size>=256)keys.delete(keys.values().next().value);
    keys.add(id);total++;
  },count:()=>total};
}
function strike(counter,cue,items){
  if(cue?.row?.action_type==='attack')counter.add(cue.row.id);
  for(const p of items)if(p.cue?.resolution)counter.add(p.cue.rowId);
}

export function rehearsalMeter({now=()=>performance.now(),tab=crypto.randomUUID()}={}){
  const map=cadence(true),camera=cadence(false),attacks=unique(),closeups=unique(),wounds=unique();
  let since=null,elapsed=0,seq=0;
  const c={frames:0,busy:0,cameraFrames:0,rolls:0,moves:0,requests:0,errors:0,rpcMax:null,
    receiveMax:null,serverMax:null,late:0,measured:0,longTasks:null,taskMax:null};
  function snapshot(){
    return {...c,hidden:since===null,seconds:Math.floor((elapsed+(since===null?0:now()-since))/1000),
      fps:map.fps(),...map.intervals(),cameraFps:camera.fps(),
      attacks:attacks.count(),closeups:closeups.count(),wounds:wounds.count()};
  }
  return {
    visible(show){
      if(show===(since!==null))return;
      if(show)since=now();
      else{elapsed+=now()-since;since=null;map.break();camera.break();}
    },
    interrupt(){map.break();camera.break();},
    secondBreak:camera.break,
    map(now,cue,items){
      if(since===null)return;
      c.frames++;map.add(now);strike(attacks,cue,items);
    },
    camera(now,motion,cue,items,wound){
      if(since===null)return;
      c.cameraFrames++;
      if(motion)camera.add(now);else camera.break();
      if(items){strike(closeups,cue,items);wounds.add(wound?.id);}
    },
    blocked(){if(since!==null)c.busy++;},
    move(){if(since!==null)c.moves++;},
    roll(){if(since!==null)c.rolls++;},
    firstFrame(received,server){
      if(since===null)return;
      c.receiveMax=maxMs(c.receiveMax,received);
      if(Number.isFinite(server)&&server>=0){
        c.serverMax=maxMs(c.serverMax,server);
        c.measured++;if(server>300)c.late++;
      }
    },
    request(){c.requests++;},
    rpc(ms,error){c.rpcMax=maxMs(c.rpcMax,ms);if(error)c.errors++;},
    observing(){c.longTasks??=0;},
    task(start,duration){
      if(since===null||start<since||!(duration>=50))return;
      c.longTasks=(c.longTasks??0)+1;c.taskMax=maxMs(c.taskMax,duration);
    },
    snapshot,
    packet(){return {tab,seq:++seq,...snapshot()};}
  };
}

function clean(p){
  if(!p||typeof p.tab!=='string'||!uuid.test(p.tab)||!positive(p.seq)||!p.seq||
     typeof p.hidden!=='boolean'||!positive(p.seconds)||!positive(p.frames))return;
  const data={hidden:p.hidden};
  for(const k of numbers){
    const value=p[k];
    if(value!=null&&(!Number.isFinite(value)||value<0||value>2147483647))return;
    data[k]=value??null;
  }
  return data;
}

// One account can have two simultaneous windows. Ordering is per window.
// Ordinary health remains per account and compatible with older clients.
export function rehearsalRoom(now=Date.now){
  const clients=new Map();
  return {
    receive(user,p){
      if(!user)return;
      const data=clean(p);if(!data)return;
      const key=user+'/'+p.tab;
      if(p.seq<=(clients.get(key)?.seq??0))return;
      clients.set(key,{id:user,seq:p.seq,at:now(),data});
      if(clients.size>64){
        let oldest;
        for(const [k,row] of clients)if(!oldest||row.at<clients.get(oldest).at)oldest=k;
        clients.delete(oldest);
      }
    },
    read(fight,round,id,own){
      const devices=[{id,gm:true,stale:false,age:0,data:own}];
      const time=now();
      for(const [key,c] of clients){
        const dt=Math.max(0,time-c.at);
        if(dt>120000){clients.delete(key);continue;}
        devices.push({id:c.id,gm:false,stale:dt>16000,age:Math.floor(dt/1000),data:c.data});
      }
      return {fight,round,devices};
    },
    clear(){clients.clear();}
  };
}
