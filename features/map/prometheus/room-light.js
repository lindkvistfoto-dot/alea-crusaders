// Take only local emitters already accepted by the lighting renderer. Torches,
// lamps, magic and hearths can light the elevated actors. The surface keeps
// its exact occlusion mask. Summons already have their own animated lights.
const height={fackla:1.75,lykta:1.3,eldstad:.68,magiskt:1.4};
export function roomLamp(light,origin,range){
  if(!Object.hasOwn(height,light.type)||!Array.isArray(origin)||!light.on||
     light.visible_to_players===false||light.player_visible===false||
     !/^#[a-f0-9]{6}$/i.test(light.color)||!Number.isFinite(light.intensity)||light.intensity<=0||
     !(range>0)||!Number.isFinite(range+origin[0]+origin[1]))return;
  return {x:origin[0],y:origin[1],h:height[light.type],range,
    power:light.intensity,color:parseInt(light.color.slice(1),16),
    period:light.type==='magiskt'?1250:light.type==='eldstad'?93:140,
    motion:Number.isFinite(light.motion)?light.motion:0};
}

export function lampFrame(lamp,{cx,cy,r},now){
  const flicker=1-lamp.motion*(1-Math.sin(now/lamp.period))/2;
  return {x:(lamp.x-cx)/r,y:lamp.h,z:(lamp.y-cy)/r,range:lamp.range/r,
    power:2.55*lamp.power*Math.max(0,flicker),color:lamp.color};
}

// The light texture follows the actual source on a Film board. Keep the
// compact editor preview and never upscale beyond the bitmap or device.
export function lightDensity(map,bitmap,deviceLimit,film){
  const longest=Math.max(map.width,map.height);
  if(!film)return Math.min(1,2048/longest);
  return Math.min(1,bitmap.width/map.width,bitmap.height/map.height,
    deviceLimit>0?deviceLimit/longest:1);
}
