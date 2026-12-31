// Reviewed, immutable offline scene. The map, textures and GM notes stay in
// the campaign. No model bytes, credentials or signed URLs in the DEV build.
export const mapId='e99ee62c-549b-48f8-942b-5a09d0dac175';
const length=23797574, blockSize=4*786432;
const expected='0b8887a1a34253a8a4323e032df6d397799bf6dbaf5e97bdb6c4b1a535da064d';
const policy=[
  "default-src 'none'", "base-uri 'none'", "form-action 'none'",
  "script-src 'sha256-hlBkWj4K1I1viwxpG8ZwJtQQKcVgLckcZDr/QdlzjS0=' 'sha256-nruiR/DvngUGMnGyz6z6X305cA7OvtMP/MN/qIQvIow='",
  "style-src 'unsafe-inline'",'img-src data: blob:', 'font-src data:', 'connect-src blob: data:'
].join('; ');
export function eligible({dev,manager,preview,user,campaign,site,maps}){
  return Boolean(dev&&manager&&!preview&&user&&campaign&&site&&
    maps?.some(m=>m.id===mapId&&m.campaign_id===campaign&&m.site_id===site));
}
export async function readBlock(request,block,bytes){
  let r=await request(block,'application/octet-stream');
  if(r.status===406)r=await request(block,'application/json');
  if(!r.ok)throw Error('Kartan är inte tillgänglig. Kontrollera din SL-behörighet.');
  if(r.headers.get('content-type')?.includes('application/json')){
    const hex=await r.json();
    if(typeof hex!=='string'||hex.length!==2+2*bytes||!/^\\x[0-9a-f]+$/i.test(hex))
      throw Error('Kartdelen är ofullständig.');
    const data=new Uint8Array(bytes);
    for(let i=0;i<bytes;i++)data[i]=parseInt(hex.slice(2+2*i,4+2*i),16);
    return data;
  }
  const data=new Uint8Array(await r.arrayBuffer());
  if(data.length!==bytes)throw Error('Kartdelen är ofullständig.');
  return data;
}
export async function openScene(request,signal,progress){
  const packed=new Uint8Array(length);
  let next=0,done=0;
  async function load(){
    while(next*blockSize<length){
      signal.throwIfAborted();
      const block=next++,offset=block*blockSize;
      const data=await readBlock(request,block,Math.min(blockSize,length-offset));
      packed.set(data,offset);
      done+=data.length;progress(Math.round(done/length*100));
    }
  }
  await Promise.all([load(),load()]);
  signal.throwIfAborted();
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',packed));
  if(Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')!==expected)
    throw Error('Kartans version kunde inte verifieras.');
  const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const html=await new Response(stream).text();
  signal.throwIfAborted();
  const start='<html lang="sv">';
  const pos=html.indexOf(start);
  if(pos<0)throw Error('Kartans format stöds inte.');
  const head=pos+start.length;
  return new Blob([html.slice(0,head),'<meta http-equiv="Content-Security-Policy" content="'+policy+'">',html.slice(head)],{type:'text/html;charset=utf-8'});
}
