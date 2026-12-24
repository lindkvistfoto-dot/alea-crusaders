// One recorded impact, trimmed to attack within 6 ms of contact. The mixer
// consumes mono 24 kHz samples. Never fetch, decode or await at touchdown.
let loading,samples;
export function warmBronze(){
  return loading??=fetch(new URL('./bronze-106.bin',import.meta.url))
    .then(res=>res.ok?res.arrayBuffer():null)
    .then(bytes=>{
      if(bytes?.byteLength!==59520)throw Error('Missing bronze sample');
      samples=Float32Array.from(new Int16Array(bytes),v=>v/32768);
    }).catch(()=>{loading=undefined;});
}
export function bronzeImpact(){return samples;}
