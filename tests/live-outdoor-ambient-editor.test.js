import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {expect,it} from 'vitest';
const source=path=>readFileSync(new URL('../features/map/'+path,import.meta.url),'utf8');

it('shows no ambient darkness outdoors without discarding the indoor setting',()=>{
 const editor=source('kartakademin.js');
 const start=editor.indexOf('  function syncDarknessControl()');
 const end=editor.indexOf('\n  }',start);
 const input={},state={config:{darkness:.73,environment:'indoor'}};
 const sync=runInNewContext(editor.slice(start,end+4)+'; syncDarknessControl;', {darknessInput:input,state});
 sync();expect(input).toMatchObject({value:73,min:'60',disabled:false});
 state.config.environment='outdoor';sync();
 expect(input).toMatchObject({value:0,min:'0',disabled:true});
 expect(state.config.darkness).toBe(.73);
 state.config.environment='underground';sync();
 expect(input).toMatchObject({value:73,min:'60',disabled:false});
 const renderer=source('kartakademin-renderer.js');
 const from=renderer.indexOf('const darkness = config.environment');
 const to=renderer.indexOf('ambient.clear()',from);
 const shade=config=>runInNewContext(renderer.slice(from,to)+'level;', {config});
 expect(shade({environment:'outdoor',darkness:.73})).toBe(255);
 expect(shade({environment:'indoor',darkness:.73})).toBe(69);
 expect(shade({darkness:.73})).toBe(69);
});
