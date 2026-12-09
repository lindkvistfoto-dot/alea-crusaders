import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

it('shows heroes and skeleton poses without local sheets or monster master access',async()=>{
 const ctx={aleaAdventureRuntimeKind:'prepared',
  SUPABASE_URL:'https://example.test',dbJson:async()=>[],
  Image:class{set src(value){this.onload();}},
  aleaArcanePaperDollAssets:{load:async()=>({
   systemArt:{'arcane-hero-class-astrid':'hero'},
   assets:[{id:'hero',verified:true,src:'/astrid.webp'}]
  })}
 };
 for(const path of ['ui/arcane-paper-doll-pose-resolver','combat/paper-doll-resolver','combat/paper-doll-map'])
  runInNewContext(readFileSync(new URL('../features/'+path+'.js',import.meta.url),'utf8'),ctx);
 const art=ctx.aleaCombatPaperDollMap;
 await art.loadMapTokens();
 expect(art.renderAdventureToken({side:'heroes',source_type:'character',source_id:'a',
  encounterArt:{hero_key:'astrid'}},100)).toContain('/astrid.webp');
 const path='hermes/battle-pose-cutout/'+'a'.repeat(36)+'/'+'b'.repeat(64)+'.webp';
 const actor={side:'enemies',source_type:'monster',source_id:'m',name_snapshot:'Skelettvakt'};
 expect(art.renderAdventureToken(actor,100)).toContain('>S</text>');
 expect(art.renderAdventureToken({...actor,encounterArt:{poses:{standard:path}}},100)).toContain(path);
 expect(art.renderAdventureToken({...actor,encounterArt:{poses:{standard:'https://other.invalid/private'}}},100)).toContain('>S</text>');
});
