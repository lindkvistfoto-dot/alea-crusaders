import {it,expect} from 'vitest';
import {createHermesAleaClient} from '../features/hermes-alea/client.js';
import {verifiedHonorImageUrl} from '../features/honors/honors-image-resolver.js';
import '../features/hermes-alea/asset-resolver.js';
const target={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',image_revision:0,image_asset_id:null};
function harness(fail=''){
 const calls=[];let meta;
 const client=createHermesAleaClient({storage:null,targetPolicies:{definition:{},relief:{requireAlpha:true},weapon:{}},convert:async()=>new Blob(['webp'],{type:'image/webp'}),rpc:async(name,args)=>{
  calls.push(name);
  if(name==='hermes_alea_begin'){meta=args.request;return {id:target.id,state:'uploading',source_path:'user/job/original',output_path:'trophy/job.webp'};}
  if(name==='hermes_alea_finalize')return {id:target.id,state:'activated',result_revision:1};
  if(name==='hermes_alea_remove')return {state:'removed',result_revision:1};
 },request:async(path)=>{calls.push(path);return path.includes(fail)&&fail?Response.json({error:'TEST_FAILURE'},{status:500}):Response.json({verified:true});}});
 return {client,calls,getMeta:()=>meta};
}
it('creates intent, uploads both objects, verifies through the deployed verifier, then finalizes',async()=>{
 const h=harness();const result=await h.client.upload({targetKind:'definition',target,file:new Blob(['original'],{type:'image/png'})});
 expect(result.state).toBe('activated');expect(result.displayBlob).toBeUndefined();expect(h.calls).toEqual(['hermes_alea_begin','/storage/v1/object/hermes-alea-display/trophy/job.webp','/storage/v1/object/hermes-alea-originals/user/job/original','/functions/v1/hermes-alea','hermes_alea_finalize']);
 expect(h.getMeta().source_sha256).not.toBe(h.getMeta().output_sha256);
});
it('failed original upload never finalizes or changes caller target',async()=>{
 const h=harness('hermes-alea-originals');const t={...target,image_asset_id:'old'};
 await expect(h.client.upload({targetKind:'definition',target:t,file:new Blob(['source'],{type:'image/png'})})).rejects.toThrow();
 expect(h.calls).not.toContain('hermes_alea_finalize');expect(t.image_asset_id).toBe('old');expect(h.getMeta().operation).toBe('REPLACE');
});
it('failed server verification never finalizes or returns a published result',async()=>{
 const h=harness('/functions/v1/hermes-alea');
 await expect(h.client.upload({targetKind:'weapon',target,file:new Blob(['source'],{type:'image/png'})})).rejects.toThrow();
 expect(h.calls).not.toContain('hermes_alea_finalize');
});
it('repeated attempts reuse idempotency and REMOVE never sends storage requests',async()=>{
 const h=harness();const file=new Blob(['source'],{type:'image/png'});await h.client.upload({targetKind:'definition',target,file});const key=h.getMeta().idempotency_key;
 await h.client.upload({targetKind:'definition',target,file});expect(h.getMeta().idempotency_key).toBe(key);
 h.calls.length=0;await h.client.remove({targetKind:'definition',target});expect(h.calls).toEqual(['hermes_alea_remove']);
});
it('accepts only the dedicated signed display path while preserving old image resolver',()=>{
 const asset={asset_key:'hermes-alea:'+target.id,asset_path:'trophy/'+target.id+'.webp',publication_status:'published',hermes_alea_signed_path:'/object/sign/hermes-alea-display/trophy/'+target.id+'.webp?token=abc.xyz'};
 expect(verifiedHonorImageUrl(asset)).toContain('/storage/v1/object/sign/hermes-alea-display/');
 expect(verifiedHonorImageUrl({...asset,hermes_alea_signed_path:'https://evil.test/image.webp'})).toBeNull();
 expect(verifiedHonorImageUrl({asset_path:'hermes/system-asset/test/a.webp'})).toContain('/object/public/alea-hermes-public/');
});

it('rejects invalid output from an injected converter before creating a job',async()=>{
 const calls=[];
 const client=createHermesAleaClient({
  storage:null,targetPolicies:{definition:{},relief:{requireAlpha:true}},convert:async()=>new Blob(['not webp'],{type:'image/png'}),
  rpc:async name=>{calls.push(name);throw Error('unexpected rpc');},
  request:async()=>{throw Error('unexpected request');}
 });
 await expect(client.upload({targetKind:'definition',target,file:new Blob(['source'],{type:'image/png'})})).rejects.toThrow(/giltig WebP/);
 expect(calls).toEqual([]);
});
it('rejects profile violations before creating an upload intent',async()=>{
 const h=harness();
 await expect(h.client.upload({targetKind:'definition',target,file:new Blob(['source'],{type:'image/png'}),profile:{allowedMimeTypes:['image/jpeg']}})).rejects.toThrow(/bildprofilen/);
 expect(h.calls).toEqual([]);
});

it('rejects unregistered ALEA image target before RPC or storage',async()=>{
 const h=harness();
 await expect(h.client.upload({targetKind:'character_portrait',target,file:new Blob(['source'],{type:'image/png'})})).rejects.toThrow(/Spara posten/);
 await expect(h.client.remove({targetKind:'character_portrait',target})).rejects.toThrow(/Okänd bildplats/);
 expect(h.calls).toEqual([]);
});

it('adapter alpha requirement cannot be disabled by caller profile',async()=>{
 let passed;
 const client=createHermesAleaClient({
  storage:null,
  targetPolicies:{relief:{requireAlpha:true}},
  convert:async(_file,options)=>{passed=options;throw Error('TEST_STOP');},
  rpc:async()=>{throw Error('RPC_NOT_EXPECTED');},
  request:async()=>{throw Error('REQUEST_NOT_EXPECTED');}
 });
 await expect(client.upload({targetKind:'relief',target,file:new Blob(['x'],{type:'image/png'}),profile:{requireAlpha:false}})).rejects.toThrow('TEST_STOP');
 expect(passed.requireAlpha).toBe(true);
});
it('caller cannot widen adapter size or accepted MIME types',async()=>{
 const h=harness();
 await expect(h.client.upload({targetKind:'definition',target,file:new Blob(['1234'],{type:'image/png'}),profile:{maxBytes:2}})).rejects.toThrow(/bildprofilen/);
 expect(h.calls).toEqual([]);
 const calls=[];
 const client=createHermesAleaClient({
  storage:null,targetPolicies:{definition:{allowedMimeTypes:['image/png']}},
  convert:async()=>{calls.push('convert');throw Error('SHOULD_NOT_CONVERT');},
  rpc:async()=>{calls.push('rpc');throw Error('SHOULD_NOT_RPC');},
  request:async()=>{calls.push('request');throw Error('SHOULD_NOT_REQUEST');}
 });
 await expect(client.upload({targetKind:'definition',target,file:new Blob(['jpeg'],{type:'image/jpeg'}),profile:{allowedMimeTypes:['image/jpeg']}})).rejects.toThrow(/bildformat/);
 expect(calls).toEqual([]);
});

it('adapter output limits cannot be widened and are checked before upload intent',async()=>{
 const calls=[];
 const client=createHermesAleaClient({storage:null,targetPolicies:{weapon:{maxOutputBytes:2}},convert:async()=>new Blob(['large'],{type:'image/webp'}),rpc:async name=>{calls.push(name);throw Error('RPC_NOT_EXPECTED');},request:async()=>{throw Error('REQUEST_NOT_EXPECTED');}});
 await expect(client.upload({targetKind:'weapon',target,file:new Blob(['source'],{type:'image/png'}),profile:{maxOutputBytes:12_000_000}})).rejects.toThrow(/storleksgräns/);
 expect(calls).toEqual([]);
});

it('reports progress and completes only after verification and finalize',async()=>{
 const h=harness();const stages=[];
 await h.client.upload({targetKind:'definition',target,file:new Blob(['source'],{type:'image/png'}),onStatus:s=>stages.push(s)});
 expect(stages).toEqual(['preparing','uploading','verifying','activating','completed']);
});

it('resumes the caller\'s exact pending upload when a fresh intent hits staging quota',async()=>{
 const calls=[],requests=[];
 let meta;
 const pending={id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',state:'uploading',source_path:'user/pending/original',output_path:'trophy/pending.webp'};
 const client=createHermesAleaClient({
  storage:null,
  targetPolicies:{definition:{}},
  convert:async()=>new Blob(['webp'],{type:'image/webp'}),
  rpc:async(name,args)=>{
   calls.push(name);
   if(name==='hermes_alea_begin'){meta=args.request;throw Error('STAGING_QUOTA_EXCEEDED');}
   if(name==='hermes_alea_finalize')return {id:pending.id,state:'activated',result_revision:1};
   if(name==='hermes_alea_report_staging_block')throw Error('must not report a recoverable matching job');
   throw Error('UNEXPECTED_RPC_'+name);
  },
  request:async(path,options)=>{
   requests.push({path,options});
   if(path==='/auth/v1/user')return Response.json({id:'caller-user'});
   if(path.startsWith('/rest/v1/hermes_alea_jobs?')){
    const params=new URL('https://supabase.test'+path).searchParams;
    expect(params.get('requested_by')).toBe('eq.caller-user');
    expect(params.get('target_id')).toBe('eq.'+target.id);
    expect(params.get('state')).toBe('eq.uploading');
    expect(params.get('source_sha256')).toBe('eq.'+meta.source_sha256);
    expect(params.get('output_sha256')).toBe('eq.'+meta.output_sha256);
    return Response.json([pending]);
   }
   if(path.startsWith('/storage/v1/object/'))return new Response(null,{status:409});
   if(path==='/functions/v1/hermes-alea')return Response.json({verified:true});
   throw Error('UNEXPECTED_REQUEST_'+path);
  }
 });
 const result=await client.upload({targetKind:'definition',target,file:new Blob(['original'],{type:'image/png'})});
 expect(result).toMatchObject({state:'activated',id:pending.id});
 expect(calls).toEqual(['hermes_alea_begin','hermes_alea_finalize']);
 expect(requests.map(x=>x.path).filter(x=>x==='/functions/v1/hermes-alea')).toHaveLength(1);
 expect(requests.filter(x=>x.path.startsWith('/storage/v1/object/'))).toHaveLength(2);
});

it('signs the selected trophy display without loading the administration catalog',async()=>{
 const asset_path='trophy/'+target.id+'.webp';
 const signed='/object/sign/hermes-alea-display/'+asset_path+'?token=abc.xyz';
 const calls=[];
 let response=signed;
 const client=createHermesAleaClient({targetPolicies:{},request:async(path,options)=>{
  calls.push([path,options.method,JSON.parse(options.body)]);
  return Response.json({signedURL:response});
 }});
 const row={asset_key:'hermes-alea:'+target.id,asset_path};
 expect((await client.signDisplayAsset(row)).hermes_alea_signed_path).toBe(signed);
 expect(calls).toEqual([['/storage/v1/object/sign/hermes-alea-display/'+asset_path,'POST',{expiresIn:3600}]]);
 response=signed.replace(target.id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
 await expect(client.signDisplayAsset(row)).rejects.toThrow('Ogiltig signerad bildadress');
});
