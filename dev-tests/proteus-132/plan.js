export const steps=[
 ['BAS','bas','off',0],
 ['3D','pixi','off',0],
 ['Dubbelvy','pixi','maxi',0],
 ['MAX','maxi','maxi',0],
 ['Auto 60','pixi','maxi',60]
]
export function valid(row){
 return !row.software&&!row.aborted&&row.elapsed>=60000&&row.frames>=61&&
  row.drawn[0]===8&&(!row.dual||row.drawn[1]===1)&&row.intervals?.n===row.frames-1
}
export function status(row){
 if(row.aborted)return 'Avbrutet'
 if(row.software)return 'Mjukvarurendering'
 if(!valid(row))return 'För få bilder'
 return row.fps>=57&&row.intervals.p95<=18.5&&row.long<=.01*(row.frames-1)?'Nära 60 fps':'Under målet'
}
export function nextStep(results,tiers){
 const order=['bas','pixi','maxi']
 const dir=i=>results[i]?order.indexOf(results[i].to)-order.indexOf(tiers[i]):0
 return [0,1].find(i=>dir(i)<0)??[1,0].find(i=>dir(i)>0)
}
