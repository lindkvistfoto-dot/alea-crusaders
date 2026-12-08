import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {it,expect,vi} from 'vitest';

const source=readFileSync(new URL('../features/chronicle/sessions.js',import.meta.url),'utf8');
function panel(){
 const ctx={centralCampaignId:'a',manager:true,activeUser:()=>({id:'sl'}),esc:s=>s,dbJson:vi.fn()};
 ctx.canManage=()=>ctx.manager;
 vm.runInNewContext(source.slice(source.indexOf('function renderSessionStats('),source.indexOf('function renderSession(session,')),ctx);
 const button={dataset:{sessionStats:'meeting'},nextElementSibling:{textContent:''}};
 return {ctx,button,output:button.nextElementSibling};
}
it('hides the control and skips the request for a player',async()=>{
 const {ctx,button}=panel();ctx.manager=false;
 expect(ctx.renderSessionStats('meeting')).toBe('');
 await ctx.loadSessionStats(button);
 expect(ctx.dbJson).not.toHaveBeenCalled();
});
it('requests the selected meeting and discards results after a campaign switch',async()=>{
 const {ctx,button,output}=panel();
 ctx.dbJson.mockResolvedValue([{participants:3,skill_checks:1,spells:2,free_dice_rolls:1,attacks:4,parries:2}]);
 await ctx.loadSessionStats(button);
 expect(JSON.parse(ctx.dbJson.mock.calls[0][1].body)).toEqual({p_session_id:'meeting'});
 expect(output.textContent).toContain('4 attacker');
 const pending=ctx.loadSessionStats(button);ctx.centralCampaignId='b';
 await pending;
 expect(output.textContent).toBe('');
 expect(button.disabled).toBe(false);
});
