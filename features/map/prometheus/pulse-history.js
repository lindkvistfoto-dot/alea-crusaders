// The two renderers can live in different windows. All times here come
// from the meter owner. Store numbers only. Keep the peaks and the totals
// after the rolling percentile window has wrapped.
export function pulseHistory(series,origin){
  const starts=series(),board=series(),lens=series(),mapDone=series(),lensDone=series();
  const worst=[],receipts=[],totals={short:0,long:0,waitingMap:0,waitingLens:0,waitingBoth:0,
    waitingOther:0,overlapped:0,missedLens:0,limitedMotion:0,limitedRest:0,recovered:0};
  let mode;
  function keep(list,f,ms){
    if(!(ms>0)||list.length===6&&ms<=list[5].ms)return;
    list.push({f,ms});
    list.sort((a,b)=>b.ms-a.ms);
    if(list.length>6)list.pop();
  }
  function submit(f,second,sample){
    // Use the time just before registering the fence, not a later DOM
    // update. Skip this metric on renderers without a submission stamp.
    if(Number.isFinite(sample.submittedAt)){
      const dt=sample.submittedAt-f.now;
      if(second)f.second=dt;
      else f.first=dt;
    }
  }
  function close(f,lastPair){
    if(f.mode)mode=mode&&mode!==f.mode?'mixed':f.mode;
    starts.add(f.start-f.now);
    if(f.board)board.add(f.first);
    if(f.lens)lens.add(f.second);
    if(f.cameraBusy)totals.missedLens++;
    if(f.queue){
      if(f.maps&&f.lenses)totals.waitingBoth++;
      else if(f.maps)totals.waitingMap++;
      else if(f.lenses)totals.waitingLens++;
      else totals.waitingOther++;
    }
    if(f.retry&&f.board&&f.lens)totals.recovered++;
    if(f.board&&f.overlap)totals.overlapped++;
    if(f.board&&f.lens&&lastPair!=null){
      const dt=f.now-lastPair;
      if(dt>=25){
        if(dt>50)totals.long++;
        else totals.short++;
        keep(worst,f,dt);
      }
    }
  }
  function entry({f,ms}){
    return {pulse:f.index,at:f.now-origin,ms,start:f.start-f.now,board:f.first,lens:f.second,
      mapDone:f.mapDone,lensDone:f.lensDone,retry:!!f.retry};
  }
  return {
    close,submit,
    slots(f,state,policy){
      if(!f)return;
      if(['serial','overlap','split','separate'].includes(policy))f.mode=policy;
      if(!state)return;
      if(!f.retry){f.maps=state.maps;f.lenses=state.lenses;}
      f.overlap=state.overlap&&state.lenses===1&&!state.maps&&!state.reserve;
    },
    limited(motion){if(motion)totals.limitedMotion++;else totals.limitedRest++;},
    answer(f,bit,now){
      if(!f)return;
      if(bit===1)f.mapDone=now-f.now;
      else f.lensDone=now-f.now;
      if(f.board&&f.lens&&f.mapDone!=null&&f.lensDone!=null){
        mapDone.add(f.mapDone);lensDone.add(f.lensDone);
        keep(receipts,f,Math.max(f.mapDone,f.lensDone));
      }
    },
    read:()=>({...totals,mode,starts:starts.read(),mapSubmit:board.read(),lensSubmit:lens.read(),
      mapDone:mapDone.read(),lensDone:lensDone.read(),worst:worst.map(entry),receipts:receipts.map(entry)})
  };
}
