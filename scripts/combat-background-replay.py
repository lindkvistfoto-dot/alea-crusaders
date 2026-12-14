"""Offline GM host and iframe. Compare 120 seconds of selected background reads.
The clock, Supabase replies and two journal refreshes per view are synthetic.
Pass the unoptimised Git revision as the first argument if it differs.
"""
from pathlib import Path
from subprocess import check_output
import os
import re
import sys
from playwright.sync_api import sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else '594506bbf0e619f1e95a2ba2f0a75e351c30bff7'
assert re.fullmatch('[a-f0-9]{7,40}', base)


def fixture(old):
    def part(file, start='', end=None):
        path = file + '.js'
        text = (check_output(['git', 'show', base + ':' + path]).decode()
                if old else Path(path).read_text())
        i = text.index(start)
        return text[i:text.index(end, i) if end else None].replace('export ', '')

    book = 'features/campaign-suite/'
    return '\n'.join([
        """
        const host=window.parent===window,centralReady=true,centralCampaignId=crypto.randomUUID();
        const supabaseSession={user:{id:crypto.randomUUID()}},activeUser=()=>({admin:true,id:supabaseSession.user.id});
        let now=0,tick,counts={};
        Date.now=()=>now;
        Object.defineProperty(performance,'now',{value:()=>now});
        window.setInterval=(cb,ms)=>{if(ms===12000)tick=cb};
        const dbJson=async(path,opts)=>{
          const name=path.split('?')[0];
          counts[name]=(counts[name]||0)+1;
          if(name==='rpc/battle_report'){
            if(JSON.parse(opts.body).p_action!=='next')throw Error('unexpected write');
            return null;
          }
          if(opts?.method)throw Error('unexpected request');
          return name==='campaigns'?[{id:centralCampaignId,name:'Demo'}]:[];
        };
        window.ALEA_SUPABASE_CONFIG={name:'production'};
        const campaignSuiteGate={tick(){},ready:()=>true};
        const readCampaignSuiteIdentity=()=>({user:supabaseSession.user.id,admin:true,environment:'live'});
        """,
        '' if old else 'if(!host){'+part('legacy/app','  window.aleaHostedCombatFrame=true;', '  campaignMaps=')+'}',
        part('features/map/adventure-encounter', 'let mounted;', 'const work=document.querySelector'),
        """
        mounted={view:{session:'session',campaign:centralCampaignId,encounter:'demo',ready:true},
          id:'demo',session:'session',frame:document.querySelector('iframe'),backgroundOwner:supabaseSession.user.id};
        """,
        part('features/chronicle/group-endings', 'if (window.top'),
        """
        const jAuth=()=>true,jCampaign=()=>centralCampaignId,jGet=id=>document.getElementById(id);
        const jState={scope:'same',visible:false},jScope=()=>jState.scope,jRender=()=>{};
        """,
        part('features/journal/journal', 'async function jRefresh' if old else 'function journalOnScreen', 'async function jRecord'),
        part(book + 'data', 'const UUID', 'const scope ='),
        part(book + 'admin-scope', '// Admin campaign', 'const globalKeys'),
        part(book + 'admin-scope', 'export const adminScope=', 'let createPanel;'),
        part(book + 'admin-scope', 'export function syncAdminPicker', '  const overview=')+'}',
        """
        {
          const entry={},dialog=null,currentScope=()=>({id:centralCampaignId}),autoPending=false;
          const syncPresentation=ctx=>syncAdminPicker(ctx);
        """,
        part(book + 'app', 'function sync() {', '\nsync();'),
        """
          window.runProbe=async()=>{
            const settle=async()=>{for(let i=0;i<16;i++)await Promise.resolve()};
            await settle();counts={};
            for(now=50;now<=120000;now+=50){
              if(now%350===0)sync();
              if(now%12000===0&&host)await tick();
              if(now%60000===0)await jRefresh();
              if(now%350===0)await settle();
            }
            const result=counts;counts={};
            if(host){
              await window.aleaGroupEndings.refresh();
              if(counts['rpc/battle_report']!==1)throw Error('delayed completion');
              mounted.paused=true;sync();await jRefresh();await settle();
              if((window.aleaCombatForeground&&!counts.campaign_admin_archive)||!counts.campaign_journal_entries)throw Error('missing recovery');
            }
            return result;
          };
        }
        """,
    ])


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'))
    for old in (True, False):
        context = browser.new_context(offline=True, service_workers='block')
        context.route('**/*', lambda route: route.abort())
        page = context.new_page()
        page.route('https://offline.invalid/', lambda r: r.fulfill(
            content_type='text/html', body='<main id="mapPage"><iframe></iframe></main>'))
        page.goto('https://offline.invalid/')
        reads = []
        for frame in page.frames:
            frame.evaluate("""()=>{
                for(const id of ['landing','admin','journalPage']){
                  const el=document.body.appendChild(document.createElement('section'));
                  el.id=id;el.classList.add('hidden');
                }
            }""")
            frame.add_script_tag(content=fixture(old))
            reads.append(frame.evaluate('()=>runProbe()'))
        print('base' if old else 'candidate', reads)
        assert len(reads) == 2
        if old:
            assert reads[0]['rpc/battle_report'] == 10
            assert all(row['campaign_admin_archive'] == row['campaigns'] == 6 for row in reads)
            assert all(row['campaign_journal_entries'] == 2 for row in reads)
        else:
            assert reads == [{'rpc/battle_report': 3}, {}]
        context.close()
    browser.close()
