// The MAX lens uses a separate rig for Lyra in the background. Rehearse
// the real cast change during Astrid's turn, then redraw time zero so
// the ordinary comparison poses start from the same camera state.
export const turnPoses=[8100,8350,8400,8450,8500,8700,0];

export function turnSample(){
  return {lyraReady:null,firstLyra:null,peakLens:null,ms:null};
}

export function observeTurn(row,t,data){
  if(data.lensTriangles>0)row.peakLens=Math.max(row.peakLens||0,data.lensTriangles);
  if(!data.lensCast||row.lyraReady)return;
  row.lyraReady=data.lensCast.some(p=>p.model==='lyra'&&p.background&&p.shown);
  if(row.lyraReady)row.firstLyra=t;
}

// Keep one local observation even if that interval drops out of the
// global twelve longest gaps. All timestamps are relative to the window.
export function turnTrace(duration,at=8450){
  const rows=[];
  for(let target=at;target<duration;target+=20000)
    rows.push({loop:rows.length+1,target,...turnSample()});
  let index=0,previousLens=null;
  function record(from,to,before,after,blocked,skipped,data){
    while(index<rows.length){
      const row=rows[index],target=row.target;
      if(to<target-650)break;
      if(from<=target+100&&to>=target-100&&to-from>row.ms){
        Object.assign(row,{from,to,ms:to-from,before,after,blocked,skipped,
          lensBefore:previousLens,lensAfter:data?.lensTriangles??null});
      }
      if(to<=target+700){
        if(data)observeTurn(row,to,data);
        break;
      }
      index++;
    }
    previousLens=data?.lensTriangles??null;
  }
  return {rows,record};
}
