// A stable fitting box saves camera tests and receiver writes even while the
// figures inside it animate. It does NOT mean their depth can be retained.
// Keep scalar snapshots: the camera and submitted poses can mutate in place.
export function shadowState(){
  const previous=[];
  const state={};
  let index,fit,dirty,frozen,wasFixed=false,wasMoving=false;
  function check(v){
    if(previous[index]!==v){fit=false;previous[index]=v;}
    index++;
  }
  function pose(v){
    if(previous[index]!==v){dirty=true;previous[index]=v;}
    index++;
  }
  function clock(v){
    if(previous[index]!==v){frozen=false;previous[index]=v;}
    index++;
  }
  return (items,rect)=>{
    const c=rect.cam,b=rect.roomBounds;
    index=0;
    fit=previous.length>0;
    dirty=false;
    frozen=wasFixed;
    check(rect.cx);check(rect.cy);check(rect.r);check(rect.room);check(b);
    check(b?.left);check(b?.right);check(b?.top);check(b?.bottom);check(b?.high);
    check(!!rect.room?.village?.floor);check(rect.w);check(rect.h);check(!!c);
    check(c?.cw);check(c?.ch);check(c?.D);check(c?.F);check(c?.mid);check(c?.s);
    check(c?.c);check(c?.tx);check(c?.tz);check(c?.ortho);check(c?.k);
    check(items.length);
    pose(rect.timeOfDay);pose(rect.cameraTheme);pose(c?.focus);pose(c?.face);
    pose(c?.near);pose(c?.fov);pose(c?.clipNear);pose(rect.principals);
    pose(rect.disableFooting);pose(rect.width);pose(rect.height);pose(rect.backdrop?.inspect);
    pose(rect.scenery?.terrain);pose(rect.scenery?.objects);
    const grass=rect.gaiaShadowTime??rect.gaiaTime;
    clock(grass);
    // Pixi 3D 0.2 ShadowRenderPassGpu binds each layer with clear:true
    // immediately before drawing all its casters. A terrain depth copy
    // made before that pass would also be cleared. Cache the whole layer
    // only for still architecture or a known, explicitly paused rig.
    let fixed=(!rect.room?.village?.floor||Number.isFinite(grass))&&
      (!rect.board?.image||rect.board.coinCount===0)&&!rect.coin&&!rect.shot&&!rect.blade&&!rect.wound;
    let moving=false;
    for(const p of items){
      check(p.shown);check(p.distant);check(p.x);check(p.y);check(p.scale);
      check(p.model);check(p.lift);check(p.terrainY);
      const d=p.data;
      if(p.active||p.moving||p.travel||p.gait||p.motion||p.cue||p.target||
        p.windup||p.incoming||p.brace||p.wound||p.t||p.hitZone||p.cameraZone||
        d?.charge||d?.preparation||d?.gait||d?.walk||d?.motion)moving=true;
      pose(p.id);pose(p.angle);pose(p.dx);pose(p.dy);pose(p.kit);pose(p.armed);
      pose(p.held);pose(p.preview);pose(d?.armed);pose(d?.mirror);pose(d?.clip);
      pose(p.kind);pose(p.defense);pose(p.weak);
      // Only a board rig whose entire shadow pass was already suppressed
      // can keep breathing without affecting the cached depth. Re-entry
      // or a new local shadow lamp restores its passes before this scan.
      const omitted=!rect.principals&&p.shadowOmitted===true;
      pose(omitted);
      if(omitted){clock(null);clock(null);continue;}
      // A living idle normally changes every tick. Only a fixed clock on
      // the principal (no background or asynchronous overview swaps) is
      // eligible for exact reuse with a model in view.
      if(!rect.principals||p.background||!Number.isFinite(p.life?.time)||
        !(p.model==='astrid'||p.model==='guard')||d||p.preview||p.held)fixed=false;
      clock(p.life?.time);clock(p.life?.after);
    }
    previous.length=index;
    state.fit=fit;
    state.dirty=dirty||!fit||moving||wasMoving||!items.length;
    state.frozen=fixed&&frozen&&fit&&!dirty&&!moving;
    wasFixed=fixed&&!moving;
    wasMoving=moving;
    return state;
  };
}
