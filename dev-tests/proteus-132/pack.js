// Treat the local 131 export only as data. Never load a document or evaluate its scripts.
export async function readPack(file){
 if(!file||file.size!==164518008)throw Error('Välj Lyra_131_Proteus.html ur 131-paketet.')
 const bytes=await file.arrayBuffer()
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
 if(digest!=='7f4a64eb845f58f00ec4c3477e34fc338eedcfe828e6b4b4ae6273cf8837088d')throw Error('Fel version av Lyra 131.')
 const src=new TextDecoder().decode(bytes)
 window.lyra=JSON.parse(src.match(/<script>window.lyra=(\{.*?\});window.binary=\{\}<\/script>/)[1])
 for(const name of ['small','rigData']){
  const start='<script>window.'+name+'=',at=src.indexOf(start)+start.length
  window[name]=JSON.parse(src.slice(at,src.indexOf('</script>',at)))
 }
 window.binary=Object.fromEntries(Array.from(src.matchAll(/<script>window.binary\["([^"]+)"\]="([a-zA-Z0-9+/=]+)"<\/script>/g),r=>[r[1],r[2]]))
 if(Object.keys(window.binary).length!==87)throw Error('Modellfilen är ofullständig.')
}
