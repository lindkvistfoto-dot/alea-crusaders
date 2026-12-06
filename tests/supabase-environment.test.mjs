import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../legacy/supabase-environment.js',import.meta.url),'utf8');
const appSource=readFileSync(new URL('../legacy/app.js',import.meta.url),'utf8');
function configFor(hostname){const window={location:{hostname}};runInNewContext(source,{window});return window.ALEA_SUPABASE_CONFIG}

describe('Cloudflare Pages Supabase environment selection',()=>{
  it('routes only the canonical production hostname to LIVE',()=>{
    const live=configFor('alea-crusaders.pages.dev');
    expect(live.name).toBe('live');
    expect(live.sessionKey).toBe('alea_supabase_session');
    expect(new URL(live.endpoint('/rest/v1/characters')).hostname).toBe(new URL(live.url).hostname);
  });
  it.each(['development.alea-crusaders.pages.dev','71a69220.alea-crusaders.pages.dev','f8d7f320.alea-crusaders.pages.dev','codex-feature.alea-crusaders.pages.dev'])('%s uses DEV for authenticated reads and writes',hostname=>{
    const dev=configFor(hostname);
    expect(dev.name).toBe('development');
    expect(dev.sessionKey).toBe('alea_supabase_session_dev');
    expect(new URL(dev.endpoint('/rest/v1/characters')).hostname).toBe(new URL(dev.url).hostname);
    expect(dev.endpoint('/rest/v1/characters')).toContain('/rest/v1/characters');
    const authenticatedWrite={method:'POST',url:dev.endpoint('/rest/v1/characters'),headers:{apikey:dev.key,Authorization:'Bearer test-user-session'}};
    expect(new URL(authenticatedWrite.url).hostname).toBe(new URL(dev.url).hostname);
    expect(authenticatedWrite.method).toBe('POST');
  });
  it('routes app auth, REST, and Storage requests through the selected project',()=>{
    expect(appSource).toContain('fetch(ALEA_SUPABASE_CONFIG.endpoint(path)');
    expect(appSource).toContain("ALEA_SUPABASE_CONFIG.endpoint('/storage/v1/'+path)");
  });
  it('uses DEV by default for unknown or local hosts',()=>{
    expect(configFor('localhost').name).toBe('development');
  });
});

describe('DEV header indicators',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const css=readFileSync(new URL('../features/home/topbar.css',import.meta.url),'utf8');
  const marker=html.match(/<script data-alea-environment-marker>([^<]+)<\/script>/)?.[1];
  function markerIsVisible(hostname,loadConfig=true){
    const window={location:{hostname}};
    const classList=new Set();
    classList.toggle=(name,state)=>state?classList.add(name):classList.delete(name);
    const context={window,document:{documentElement:{classList}}};
    if(loadConfig)runInNewContext(source,context);
    runInNewContext(marker,context);
    return classList.has('alea-dev-environment');
  }
  it.each(['alea-crusaders.pages.dev','lindkvistfoto-dot.github.io'])('does not mark %s as DEV',hostname=>{
    expect(markerIsVisible(hostname)).toBe(false);
  });
  it.each(['development.alea-crusaders.pages.dev','abc123.alea-crusaders.pages.dev'])('marks %s as DEV',hostname=>{
    expect(markerIsVisible(hostname)).toBe(true);
  });
  it('starts hidden without the environment config, including if loading the script fails',()=>{
    expect(markerIsVisible('alea-crusaders.pages.dev',false)).toBe(false);
    expect(css).toContain('html:not(.alea-dev-environment) .dev-environment-badge');
    expect(css).toContain('html.alea-dev-environment body::before');
    expect(css).not.toMatch(/^[ \t]*body::before\s*\{/m);
    expect(html.indexOf('legacy/supabase-environment.js')).toBeLessThan(html.indexOf('data-alea-environment-marker'));
  });
});
