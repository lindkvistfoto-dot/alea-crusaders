import { createHermesAleaClient } from '../hermes-alea/client.js?v=direct-storage-315';
import { renderHonorsAdmin } from './honors-admin.js?v=20261209-ending';
import { createHonorImageResolver, verifiedHonorImageUrl } from './honors-image-resolver.js';
function browserImageClient(){
  return createHermesAleaClient({
    targetPolicies:{definition:{requireAlpha:false},relief:{requireAlpha:true}},
    environment:window.ALEA_SUPABASE_CONFIG?.name==='live'?'LIVE':'DEV',
    rpc:(name,args)=>window.dbJson('rpc/'+name,{method:'POST',body:JSON.stringify(args)}),
    request:(path,options={})=>window.authFetch(path,{...options,headers:{Authorization:'Bearer session',...(options.headers||{})}})
  });
}
window.aleaHermesAleaImages={
  resolve:verifiedHonorImageUrl,
  loadAssets:async()=>{
    const client=browserImageClient();
    try{await client.capabilities();}catch{return [];}
    return client.loadAssets(window.dbJson);
  }
};
let instance;
let openSequence=0;

const definitionFields='id,name,type,category,description,requirement_text,tier_criteria,badge_frame_assets,frame_family,preview_variant_id,published_variant_id,visibility,grant_mode,status,campaign_id,adventure_id,image_asset_id,created_by,created_at,updated_at';
const grantFields='id,honor_id,character_id,granted_by,granted_at,reason,source_event_id,revoked_at,revoked_by,revocation_reason,earned_gold_stars';
const legacyGrantFields='id,honor_id,character_id,granted_by,granted_at,reason,source_event_id,revoked_at,revoked_by,revocation_reason';
const variantFields='id,honor_id,name,material,image_asset_id,status,allow_overhang,created_by,created_at,updated_at';
const characterFields='id,name,campaign_id';
const assetFields='asset_key,label,asset_path,app_sha256,app_bytes,width,height,alpha_preserved';

function canManage(user) {
  return Boolean(user && (user.admin || user.gm || user.isGM || user.role === 'gm'));
}
function setNotice(mount,message){
  mount.replaceChildren();
  const notice=document.createElement('p');
  notice.className='honors-load-status';
  notice.setAttribute('role','status');
  notice.textContent=message;
  mount.append(notice);
}
async function patchDefinition(id, fields) {
  return window.dbJson('honor_definitions?id=eq.'+encodeURIComponent(id),{
    method:'PATCH',body:JSON.stringify({...fields,updated_at:new Date().toISOString()})
  });
}

window.openArcaneHonorsAdmin = async () => {
  const admin=document.getElementById('admin');
  const panel=document.getElementById('adminHonors');
  const mount=document.getElementById('arcaneHonorsMount');
  if (!admin || !panel || !mount) return;

  admin.querySelectorAll('.admin-detail').forEach(el=>el.classList.add('hidden'));
  document.getElementById('adminOverview')?.classList.add('hidden');
  panel.classList.remove('hidden');
  const title=document.getElementById('adminPageTitle');
  if(title) title.textContent='ARCANE HONORS';
  const subtitle=document.getElementById('adminPageSubtitle');
  if(subtitle) subtitle.textContent='Medaljer, utmärkelser, badges och mottagare';
  document.getElementById('adminOverviewBtn')?.classList.remove('hidden');

  const sequence=++openSequence;
  instance?.destroy();
  instance=null;

  const user=window.activeUser?.();
  if (!canManage(user)) {
    setNotice(mount,'Du behöver administratörs- eller SL-behörighet för att öppna Honors-registret.');
    return;
  }
  if (typeof window.dbJson!=='function') {
    setNotice(mount,'Databaskopplingen är inte tillgänglig. Ladda om sidan och försök igen.');
    return;
  }

  setNotice(mount,'Laddar Honors-registret…');
  try {
    let earnedStarsAvailable=true;
    let awardTiersAvailable=true;
    const loadGrants=async()=>{
      const read=fields=>window.dbJson('honor_grants?select='+fields+'&order=granted_at.desc');
      try { return await read(grantFields+',award_tier'); }
      catch(error) {
        if (!/award_tier|earned_gold_stars/.test(String(error?.message||error))) throw error;
        awardTiersAvailable=false;
      }
      try { return await read(grantFields); }
      catch(error) {
        if (!String(error?.message||error).includes('earned_gold_stars')) throw error;
        earnedStarsAvailable=false;
        return read(legacyGrantFields);
      }
    };
    const [definitions,grants,characters,imageAssets,variants]=await Promise.all([
      window.dbJson('honor_definitions?select='+definitionFields+'&order=name.asc'),
      loadGrants(),
      window.dbJson('characters?select='+characterFields+'&order=name.asc'),
      window.dbJson('arcane_system_assets?select='+assetFields+'&order=asset_key.asc'),
      window.dbJson('honor_relief_variants?select='+variantFields+'&order=created_at.asc')
    ]);
    if(sequence!==openSequence) return;
    const client=browserImageClient();
    let pilotEnabled=false, pilotInstalled=false;
    try{const cap=await client.capabilities();pilotInstalled=true;pilotEnabled=Boolean(cap?.enabled);}catch{/* Not installed or disabled: existing interface remains available. */}
    const assetRows=Array.isArray(imageAssets)?imageAssets:[];
    if(pilotInstalled){
      const [defs,reliefs]=await Promise.all([
        window.dbJson('honor_definitions?select=id,image_revision'),
        window.dbJson('honor_relief_variants?select=id,image_revision')
      ]);
      for(const row of [...(definitions||[]),...(variants||[])]){
        const revision=[...defs,...reliefs].find(r=>r.id===row.id);row.image_revision=revision?.image_revision||0;
      }
      // The admin can be used as soon as its registry rows are ready. HERMES
      // signed-preview URLs are hydrated in the background so slow Storage
      // signing cannot leave the whole page stuck on its loading state.
      client.loadAssets(window.dbJson).then(managed=>{
        if(sequence!==openSequence) return;
        for(const row of managed){
          const index=assetRows.findIndex(asset=>asset.asset_key===row.asset_key);
          if(index<0) assetRows.push(row); else assetRows[index]=row;
        }
        instance?.refresh?.();
        window.dispatchEvent(new CustomEvent('hermes-alea:image-change'));
      }).catch(error=>{
        console.warn('Honors ALEA image previews could not be loaded',error);
      });
    }
    const applyImageResult=async(kind,target,file,onStatus)=>{
      const result=file?await client.upload({targetKind:kind,target,file,onStatus:stage=>{
        const labels={preparing:'Förbereder bilden…',uploading:'Laddar upp bilden…',verifying:'Kontrollerar bilden…',activating:'Sparar bildkopplingen…'};
        if(labels[stage]) onStatus?.(stage);
      }}):await client.remove({targetKind:kind,target});
      // Apply the committed pointer first. A signing/readback failure must not pretend activation failed.
      target.image_asset_id=result.state==='removed'?null:'hermes-alea:'+result.id;
      target.image_revision=result.result_revision;
      delete target.image_preview_pending;
      let managed=[];
      try{managed=await client.loadAssets(window.dbJson);}catch{target.image_preview_pending=true;}
      for(const row of managed){const index=assetRows.findIndex(a=>a.asset_key===row.asset_key);if(index<0)assetRows.push(row);else assetRows[index]=row;}
      window.dispatchEvent(new CustomEvent('hermes-alea:image-change'));
      return target;
    };
    const imageResolver=definition=>createHonorImageResolver(assetRows)(definition);

    const save=async data=>{
      const payload={...data};
      const id=payload.id;
      delete payload.id;
      if(pilotEnabled && id)delete payload.image_asset_id;
      for(const key of ['campaign_id','adventure_id','image_asset_id']){
        if(payload[key]==='') payload[key]=null;
      }
      if(payload.status==='draft') payload.grant_mode='manual';
      payload.updated_at=new Date().toISOString();
      if(id){
        return window.dbJson('honor_definitions?id=eq.'+encodeURIComponent(id),{
          method:'PATCH',body:JSON.stringify(payload)
        });
      }
      payload.created_by=user.id;
      return window.dbJson('honor_definitions',{
        method:'POST',body:JSON.stringify(payload)
      });
    };
    const removeDraft=async definition=>{
      if(definition.status!=='draft') throw Error('Endast utkast får tas bort.');
      if(grants.some(g=>String(g.honor_id)===String(definition.id))) throw Error('Utkast med tilldelningar får inte tas bort.');
      if(variants.some(v=>String(v.honor_id)===String(definition.id))) throw Error('Utkast med reliefvarianter får inte tas bort.');
      return window.dbJson('honor_definitions?id=eq.'+encodeURIComponent(definition.id)+'&status=eq.draft',{method:'DELETE'});
    };
    const saveVariant=async data=>{
      const payload={...data,image_asset_id:String(data.image_asset_id||'').trim()||null,created_by:user.id};
      return window.dbJson('honor_relief_variants',{method:'POST',body:JSON.stringify(payload)});
    };
    const deleteEmptyVariant=async variant=>{
      if (!variant?.id || variant.image_asset_id) throw Error('Endast tomma reliefvarianter får återställas.');
      return window.dbJson('honor_relief_variants?id=eq.'+encodeURIComponent(variant.id)+'&image_asset_id=is.null',{method:'DELETE'});
    };
    const selectBadgeFrame=async(definition,variantId,assetKey)=>{
      const asset=assetRows.find(row=>row.asset_key===assetKey&&row.asset_path);
      if(assetKey&&!asset)throw Error('Ramen saknar verifierad HERMES-publicering.');
      const frames=Object.fromEntries(Object.entries(definition.badge_frame_assets||{}).filter(([key])=>!['bronze','silver','gold'].includes(key)));
      if(assetKey)frames[variantId]=assetKey;else delete frames[variantId];
      await patchDefinition(definition.id,{badge_frame_assets:frames});
      definition.badge_frame_assets=frames;
    };
    const previewVariant=async (definition,variantId)=>{
      const variant=variants.find(v=>String(v.id)===String(variantId));
      if(!variant||String(variant.honor_id)!==String(definition.id)||variant.status==='archived') throw Error('Ogiltig förhandsvisningsvariant.');
      return patchDefinition(definition.id,{preview_variant_id:variant.id});
    };
    const publishVariant=async (definition,variant)=>{
      if(String(variant.honor_id)!==String(definition.id)) throw Error('Reliefvarianten tillhör en annan utmärkelse.');
      const asset=assetRows.find(row=>row.asset_key===variant.image_asset_id&&row.asset_path&&(row.alpha_preserved===true||variant.allow_overhang===false));
      if(!asset) throw Error('Bilden saknar publicerad transparensverifiering.');
      const updated=await window.dbJson('honor_relief_variants?id=eq.'+encodeURIComponent(variant.id),{
        method:'PATCH',body:JSON.stringify({status:'published',updated_at:new Date().toISOString()})
      });
      await patchDefinition(definition.id,{published_variant_id:variant.id});
      return updated;
    };
    const archiveVariant=async (definition,variant)=>{
      if(!variant||variant.status==='archived') return;
      const pointers={};
      if(getCategory(definition)==='badge'&&definition.badge_frame_assets?.[variant.id]){
        const frames={...definition.badge_frame_assets};delete frames[variant.id];
        pointers.badge_frame_assets=frames;definition.badge_frame_assets=frames;
      }
      if(String(definition.preview_variant_id)===String(variant.id)) pointers.preview_variant_id=null;
      if(String(definition.published_variant_id)===String(variant.id)) pointers.published_variant_id=null;
      if(Object.keys(pointers).length) await patchDefinition(definition.id,pointers);
      return window.dbJson('honor_relief_variants?id=eq.'+encodeURIComponent(variant.id),{
        method:'PATCH',body:JSON.stringify({status:'archived',updated_at:new Date().toISOString()})
      });
    };
    const campaign=typeof centralCampaignId==='string'?centralCampaignId:null;
    const endingScopes=[];
    if(campaign){
      const [session]=await window.dbJson('game_sessions?campaign_id=eq.'+encodeURIComponent(campaign)+'&status=eq.active&select=id,title&limit=1').catch(()=>[]);
      if(session){
        endingScopes.push({id:session.id,session:session.id,label:'Spelmöte · '+session.title});
        const fights=await window.dbJson('combat_instances?campaign_id=eq.'+encodeURIComponent(campaign)+'&session_id=eq.'+encodeURIComponent(session.id)+'&status=in.(active,paused)&select=id,name&order=started_at.desc').catch(()=>[]);
        for(const f of fights)endingScopes.push({id:f.id,session:session.id,fight:f.id,label:'Strid · '+f.name});
      }
    }
    if(sequence!==openSequence)return;
    const grant=async ({honorId,characterId,reason,earned_gold_stars,award_tier,endingScope})=>{
      const definition=(Array.isArray(definitions)?definitions:[]).find(d=>String(d.id)===String(honorId));
      if(!definition) throw Error('Utmärkelsen finns inte i ditt behörighetsområde.');
      if(definition.status!=='active') throw Error('Endast aktiva utmärkelser kan tilldelas.');
      if(definition.grant_mode==='automatic') throw Error('Automatiska utmärkelser kan inte tilldelas manuellt.');
      const isBadge=definition.category==='badge';
      const isAward=definition.category==='award';
      if(isAward && !awardTiersAvailable) throw Error('Databasstödet för valörer väntar på migreringen.');
      if(isAward && !window.ArcaneAwardRenderer.AWARD_TIERS.includes(award_tier)) throw Error('Välj utdelad valör.');

      if(isBadge&&!earnedStarsAvailable) throw Error('Databasstödet för uppnådda stjärnor väntar på migreringen.');
      const stars=Number(earned_gold_stars||0);
      if(isBadge&&(!Number.isInteger(stars)||stars<0||stars>3)) throw Error('Välj 0–3 uppnådda guldstjärnor.');
      const scope=endingScopes.find(item=>item.id===endingScope);
      if(endingScope&&(!scope||centralCampaignId!==campaign||!characters.some(c=>c.id===characterId&&c.campaign_id===campaign)))
        throw Error('Välj en rollperson och ett avslut från samma kampanj.');
      return window.dbJson('honor_grants',{
        method:'POST',body:JSON.stringify({
          honor_id:honorId,character_id:characterId,granted_by:user.id,
          ...(scope?{ending_session_id:scope.session,ending_combat_id:scope.fight||null}:{}),
          reason:String(reason||'').trim()||null,
          ...(isBadge?{earned_gold_stars:stars}:{}),
          ...(isAward?{award_tier}:{})
        })
      });
    };

    instance=renderHonorsAdmin(mount,{
      endingScopes,
      definitions:Array.isArray(definitions)?definitions:[],
      grants:Array.isArray(grants)?grants:[],
      characters:Array.isArray(characters)?characters:[],
      imageAssets:assetRows,
      variants:Array.isArray(variants)?variants:[],
      resolveImage:imageResolver,
      imagePilotEnabled:pilotEnabled,
      onUploadImage:(kind,target,file,onStatus)=>applyImageResult(kind,target,file,onStatus),
      onRemoveImage:(kind,target)=>applyImageResult(kind,target,null),
      onSave:save,
      onDelete:removeDraft,
      onSaveVariant:saveVariant,
      onDeleteEmptyVariant:deleteEmptyVariant,
      onPreviewVariant:previewVariant,
      onPublishVariant:publishVariant,
      onArchiveVariant:archiveVariant,
      onSelectBadgeFrame:selectBadgeFrame,
      earnedStarsAvailable, awardTiersAvailable,
      onGrant:grant
    });
  } catch(error) {
    if(sequence!==openSequence) return;
    setNotice(mount,'Kunde inte läsa Honors-registret: '+(error?.message||'okänt databasfel'));
  }
};
