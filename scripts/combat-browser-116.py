"""Bystrid 116A. From the repository root, after npm ci and Playwright install:
CHROMIUM=/path/to/chromium python scripts/combat-browser-116.py > /tmp/116.json

No accounts, Supabase or external requests. Real browser players and presentation
modules, synthetic moves, public faces and transport. One shared browser thread.
"""
import argparse
import json
import os
from pathlib import Path
import socket
import subprocess
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright


CLIENT = r"""async index => {
  const {prepareReplay}=await import('/src/features/dice/initiative/scene.js');
  const {liveDice,liveTravel,liveReader}=await import('/features/map/adventure-live.js');
  const {paintReplay,castAhead,rollSequence}=await import('/features/map/combat-replay.js');
  const {combatRollPublisher}=await import('/features/map/combat-roll-publisher.js');
  // Check GPU pose changes independently of CSS translation and labels.
  // Observe only the model-view matrix for the isolated dice canvas.
  const locations=new WeakSet();
  for(const api of [WebGLRenderingContext,WebGL2RenderingContext]){
    const proto=api.prototype,lookup=proto.getUniformLocation,set=proto.uniformMatrix4fv;
    proto.getUniformLocation=function(program,key){
      const loc=lookup.call(this,program,key);
      if(loc&&key==='modelViewMatrix')locations.add(loc);
      return loc;
    };
    proto.uniformMatrix4fv=function(loc,transpose,matrix,...args){
      if(locations.has(loc)&&this.canvas.parentElement?.classList.contains('combat-replay-dice')){
        const m=marks.at(-1);
        if(m?.stage==='rolling'){
          const direction=Math.atan2(matrix[1],matrix[0]);
          if(m.direction===undefined)m.direction=direction;
          else if(Math.abs(m.direction-direction)>.001)m.turned=true;
        }
      }
      return set.call(this,loc,transpose,matrix,...args);
    };
  }
  await prepareReplay();
  const now=()=>parent.performance.now();
  const layer=document.getElementById('layer');
  const roster=new Map(['Astrid','Evalin','Lyra','Skelettvakt'].map((name,i)=>[name,
    {id:name,name_snapshot:name,side:i===3?'enemies':'heroes',source_type:i===3?'monster':'character'}]));
  let movement;
  const travel=liveTravel({motion:()=>80,steady:true,recoverArrival:index!==0,
    onTravel:(id,start,duration,path)=>{
      // Ignore the short wait for a late route. A redraw must reuse the original clock.
      if(path.some(([x,y])=>x!==path[0][0]||y!==path[0][1]))
        movement={at:now()-performance.now()+start,duration};
    }});
  const grid={xPitch:60,rowPitch:52};
  let token,from,to,actor,round;
  const marks=[];
  function render(cell){
    const map=document.getElementById('map');
    map.innerHTML='<g transform="translate('+cell*60+' 30)"><g><circle cx="40" r="14" fill="#fe9"/></g></g>';
    token=map.firstChild.firstChild;
    travel.render([{id:actor,cell:[cell,0],token}],grid,round);
  }
  function position(){return token.getCTM().e/60;}
  const display=liveDice(layer,()=>false,(event,card)=>{
    if(!event)return;
    const {kind,stage,faces}=event.data;
    const mark={kind,stage,faces,at:now(),canvas:null};
    marks.push(mark);
    // Inspect the real replay canvas, not just the callback or result text.
    const host=card.parentElement.querySelector('.combat-replay-dice');
    function inspect(){
      if(!card.isConnected)return;
      const canvas=host?.querySelector('canvas.arcane-initiative-dice');
      if(!canvas?.getBoundingClientRect().width)return requestAnimationFrame(inspect);
      mark.canvas=now();
      mark.display=card.querySelector('.turn-value')?.textContent;
    }
    requestAnimationFrame(inspect);
  },paintReplay);
  const remote=rollSequence(display,()=>roster,()=>true,()=>performance.now(),()=>640);
  const reader=liveReader({
    available:()=>true,responsive:true,reload:()=>{throw Error('unexpected board');},
    read:async after=>parent.read(index,after),
    deliver:event=>event.kind==='move'?travel.move(event.actor,event.data):
      remote.show(event,roster,combatDicePresentation)
  });
  if(index)await reader.start();
  const publish=combatRollPublisher({id:'local',active:true},body=>parent.send([body]),true,null,
    bodies=>parent.send(bodies));
  const cast=castAhead(publish,display,()=>true,()=>false);
  window.client={
    reader,marks,get movement(){return movement;},
    history(){return [...layer.querySelectorAll('.combat-turn-roll:not(.turn-rolling)')]
      .map(row=>[row.querySelector('.turn-value')?.textContent,!!row.querySelector('canvas')]);},
    setup(n,id){
      movement=null;actor=id;round=n;from=n%2?0:3;to=3-from;
      if(index)remote.clear();else cast.clear();
      marks.length=0;
      render(from);
    },
    replace(){render(to);},
    async track(){
      const values=[];
      for(let i=0;i<180;i++){
        await new Promise(requestAnimationFrame);
        const progress=(position()-from)/(to-from);
        values.push({progress,at:now()});
        if(progress>.9999)break;
      }
      return values;
    },
    localMove(path){render(to);return travel.replay(actor,path);},
    roll(spec){
      for(const [kind,sides,value] of spec){
        const reverse=kind==='parry';
        const roller=roster.get(reverse?'Skelettvakt':actor);
        const target=roster.get(reverse?actor:'Skelettvakt');
        const d={roller,target,kind};
        cast(d,[{sides,value}],combatDicePresentation(d));
      }
    }
  };
}"""

RUN = r"""async ({rounds,delay})=>{
  const clients=Array.from(frames,w=>w.client);
  const now=()=>performance.now();
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const events=[],errors=[],log=[],operations=[],longTasks=[],intervals=[],gaps=[];
  const origin=now();
  let last,raf;
  function tick(t){
    if(last!=null){
      intervals.push(t-last);
      if(t-last>50)gaps.push([last-origin,t-last]);
    }
    last=t;raf=requestAnimationFrame(tick);
  }
  tick();
  const observer=new PerformanceObserver(list=>{
    for(const entry of list.getEntries())longTasks.push([entry.startTime-origin,entry.duration]);
  });
  observer.observe({entryTypes:['longtask']});
  window.read=(index,after)=>{
    if(after==null)return {revision:0,state:0,events:[]};
    operations.push({at:now()-origin,op:'read',index,after});
    return {revision:events.length,state:0,events:structuredClone(events.slice(after))};
  };
  async function transmit(batch){
    const record={at:now()-origin,op:batch[0].kind,count:batch.length};
    operations.push(record);
    await wait(delay);
    for(const raw of batch){
      const event={...raw,revision:events.length+1,previous:events.length,sentAt:Date.now()};
      events.push(event);
      // Player 1 gets direct pushes, 2 receives duplicates, 3 misses all
      // private pushes and must catch up via the ordinary ordered reader.
      for(const i of [1,2,2])clients[i].reader.push(structuredClone(event));
    }
    await wait(12);
    await Promise.all(clients.slice(1).map(c=>c.reader.refresh()));
    record.ms=now()-origin-record.at;
  }
  window.send=rows=>transmit(rows.map(row=>({actor:row.p_actor,target:row.p_target,kind:'dice',
    data:{kind:row.p_kind,faces:row.p_faces,stage:row.p_stage}})));
  const checks=(n,i,message,ok)=>{if(!ok)errors.push({round:n,client:i,message});};
  for(let n=1;n<=rounds;n++){
    const actor=['Astrid','Evalin','Lyra'][(n-1)%3];
    const spec=[
      [['attack',20,17]],
      [['attack',20,6],['parry',20,8]],
      [['magic',20,16]],
      [['attack',20,9],['body',20,10],['damage',8,5]]
    ][(n-1)%4];
    const path=[0,1,2,3].map(q=>[n%2?q:3-q,0]);
    clients.forEach(c=>c.setup(n,actor));
    const sequence=clients.map(c=>c.track());
    const start=now();
    if(n%2)clients.slice(1).forEach(c=>c.replace());
    checks(n,0,'local route refused',clients[0].localMove(path));
    await transmit([{actor,kind:'move',data:path}]);
    await wait(190);
    clients.forEach(c=>c.replace());
    const tracks=await Promise.all(sequence);
    const sent=now();
    clients[0].roll(spec);
    const done=()=>clients.every(c=>c.marks.length===2*spec.length&&c.marks.at(-1)?.canvas);
    while(!done()&&now()-sent<8500)await wait(30);
    const views=clients.map((client,i)=>{
      const points=tracks[i],first=points.find(p=>p.progress>0.001),end=points.at(-1);
      const intermediate=points.some(p=>p.progress>.15&&p.progress<.85);
      checks(n,i,'route missing or skipped',intermediate&&end.progress>.999);
      checks(n,i,'route timing or missing travel',client.movement?.duration===720&&end.at-client.movement.at>=695);
      checks(n,i,'route reversed',points.every((p,k)=>!k||p.progress>=points[k-1].progress-.05));
      const marks=client.marks;
      checks(n,i,'stage count',marks.length===spec.length*2);
      const history=client.history();
      checks(n,i,'turn history',history.length===spec.length&&history.every(([value,die],j)=>
        die&&value===String(spec[j][2])));
      spec.forEach(([kind,sides,value],j)=>{
        const a=marks[j*2],b=marks[j*2+1];
        checks(n,i,'incorrect stage order '+kind,a?.stage==='rolling'&&b?.stage==='result'&&a.kind===kind&&b.kind===kind);
        checks(n,i,'canvas or face missing '+kind,a?.canvas&&b?.canvas&&b.display===String(value)&&
          b.faces[0][0]===sides&&b.faces[0][1]===value);
        checks(n,i,'die never rotated '+kind,a?.turned);
        checks(n,i,'truncated flight '+kind,b?.at-a?.at>=635);
        if(j)checks(n,i,'short reading pause '+kind,a?.at-marks[j*2-1]?.at>=715);
      });
      return {moveStart:first?.at-start,moveEnd:end.at-start,moveFrames:points.length,
        rollStart:marks[0]?.canvas?marks[0].canvas-sent:null,
        stages:marks.map(m=>[m.kind,m.stage,m.at-sent,m.canvas?m.canvas-sent:null])};
    });
    log.push({round:n,actor,at:start-origin,cast:sent-origin,views});
    if(!done())break;
  }
  cancelAnimationFrame(raf);
  observer.disconnect();
  const stats=samples=>{
    const sorted=samples.filter(Number.isFinite).sort((a,b)=>a-b);
    const q=f=>sorted[Math.ceil(f*sorted.length)-1];
    return {count:sorted.length,p50:q(.5),p95:q(.95),max:q(1),over300:sorted.filter(x=>x>300).length};
  };
  const clientsStats=clients.map((_,i)=>({client:i,move:stats(log.map(r=>r.views[i].moveStart)),
    dice:stats(log.map(r=>r.views[i].rollStart))}));
  const players=log.flatMap(r=>r.views.slice(1));
  return {simulation:'Bystrid 116A • 4 frames, SwiftShader, mock RPC, no server or 3D combat scene',
    rounds:log.length,delay,errors,clientsStats,movement:stats(players.map(v=>v.moveStart)),
    rolling:stats(players.map(v=>v.rollStart)),events:events.length,
    fpsRAF:1000*intervals.length/intervals.reduce((a,b)=>a+b,0),
    intervals:stats(intervals),over50:gaps.length,gaps,longTasks,operations,log};
}"""


def run(url, args):
    html = """<link rel="stylesheet" href="/features/map/adventure-figures.css">
        <style>body{margin:0} #layer{position:relative;width:470px;height:300px;background:#42392a}
        #map{position:absolute;top:0;left:0}</style>
        <div id="layer"><svg id="map" width="460" height="90"></svg></div>"""
    errors = []

    def serve(route):
        if route.request.url == url + "fixture":
            route.fulfill(content_type="text/html", body=html)
        elif route.request.url.startswith(url):
            route.continue_()
        else:
            errors.append("Unexpected remote request")
            route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"),
                                     args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
        page = browser.new_page(viewport={"width": 1080, "height": 780}, service_workers="block")
        page.route("**/*", serve)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url + "fixture")
        page.set_content('<style>iframe{width:505px;height:335px}</style>' +
                         '<iframe src="/fixture"></iframe>' * 4)
        page.evaluate("window.read=()=>({revision:0,state:0,events:[]})")
        runtime = Path("features/combat/runtime.js").read_text()
        presentation = runtime[runtime.index("const COMBAT_ROLL_LABELS="):runtime.index("let combatDiceLanding=")]
        for i, frame in enumerate(page.frames[1:]):
            frame.add_script_tag(content=presentation)
            frame.evaluate(CLIENT, i)
        page.wait_for_timeout(1500)
        data = page.evaluate(RUN, vars(args))
        data["errors"].extend(errors)
        data["chromium"] = browser.version
        browser.close()
        return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=20)
    parser.add_argument("--delay", type=int, default=90, help="simulated delivery time in ms")
    args = parser.parse_args()
    if args.rounds < 1 or args.delay < 0:
        parser.error("Use positive rounds and nonnegative delay")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}/"
    vite = subprocess.Popen(["node_modules/.bin/vite", "--host", "127.0.0.1", "--port", str(port),
                             "--strictPort"], stdout=subprocess.DEVNULL)
    try:
        for _ in range(120):
            try:
                with urlopen(url + "features/map/adventure-live.js", timeout=1):
                    break
            except OSError:
                time.sleep(.2)
        else:
            raise TimeoutError("Vite did not start")
        data = run(url, args)
        print(json.dumps(data, ensure_ascii=False))
        if data["errors"] or data["rounds"] != args.rounds:
            raise SystemExit(1)
    finally:
        vite.terminate()
        vite.wait(timeout=10)


if __name__ == "__main__":
    main()
