import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {describe,expect,it,vi} from 'vitest';
import {createCampaignContentClient} from '../features/campaign-suite/campaign-content.js';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

function mountFixture(hasStaticTile,handler){
  const sections=[];
  const tile={onclick:handler};
  const getElementById=vi.fn(id=>id==='adminCampaignMaterials'&&hasStaticTile?tile:null);
  const detail={insertAdjacentElement:(where,node)=>{expect(where).toBe('beforebegin');sections.push(node);}};
  const document={
    getElementById,
    querySelector(selector){
      if(selector==='[data-admin-section="materials"]')return sections[0]||null;
      if(selector==='#admin .admin-detail')return detail;
      throw new Error('Legacy mount must not search a separate tile or onclick attribute.');
    },
    createElement(tag){expect(tag).toBe('section');return {dataset:{}};}
  };
  const window={};
  runInNewContext(read('features/material/storage.js'),{window,document});
  return {window,sections,tile};
}

describe('campaign-scoped Gimli entry',()=>{
  it('ships a single stable tile that the campaign suite can adopt before any module initializes',()=>{
    const source=read('index.html'), anchor=source.match(/<button[^>]*\bid="adminCampaignMaterials"[^>]*>/g)||[];
    expect(anchor).toHaveLength(1);
    expect(anchor[0]).toContain("onclick=\"openAdminSection('materials')\"");
    expect(source.indexOf(anchor[0])).toBeLessThan(source.indexOf('</section>',source.indexOf('id="adminOverview"')));
    expect(read('features/campaign-suite/admin-scope.js')).toContain("materials:'materials'");
  });

  it.each(['legacy','already adopted'])('mounts the original upload panel once if the tile is %s',()=>{
    const handler=vi.fn(), {window,sections,tile}=mountFixture(true,handler);
    window.gimliMountAdmin();
    window.gimliMountAdmin();
    expect(sections).toHaveLength(1);
    expect(sections[0].dataset.adminSection).toBe('materials');
    expect(sections[0].innerHTML).toContain('Ladda upp privat');
    expect(tile.onclick).toBe(handler);
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not inject a second or unscoped card if the page has no static tile',()=>{
    const {window,sections}=mountFixture(false,vi.fn());
    window.gimliMountAdmin();
    expect(sections).toEqual([]);
  });

  it('hides the duplicate legacy Bilbo entry only while the scoped suite is ready',()=>{
    const library=read('features/material/library.js');
    expect(library).toContain("nav.id='adminLegacyBilbo'");
    expect(library).toContain("getElementById('adminCampaignMaterials')||document.querySelector(");
    expect(library).toContain("back.onclick=()=>openAdminSection('library')");
    expect(read('features/campaign-suite/book.css')).toMatch(/html\[data-campaign-suite-ready\] #adminLegacyBilbo\{display:none!important\}/);
    expect(read('index.html')).toContain('onclick="openCampaignImageLibrary()"');
  });

  it('reads only selected campaign B and ignores unexpected rows from A',async()=>{
    const A='123e4567-e89b-42d3-a456-426614174000', B='123e4567-e89b-42d3-a456-426614174001';
    const user='123e4567-e89b-42d3-a456-426614174002', id='123e4567-e89b-42d3-a456-426614174003';
    const rest=vi.fn().mockResolvedValue([{campaign_id:A,id,title:'Hidden A'},{campaign_id:B,id,title:'Material B'}]);
    const client=createCampaignContentClient({scope:{id:B,mode:'admin',user},rest,verify:vi.fn()});
    const result=await client.list('materials');
    expect(rest).toHaveBeenCalledOnce();
    expect(rest.mock.calls[0]).toHaveLength(1);
    const url=new URL(rest.mock.calls[0][0],'https://test.invalid');
    expect(url.pathname).toBe('/campaign_materials');
    expect(url.searchParams.get('campaign_id')).toBe('eq.'+B);
    expect(url.searchParams.get('archived_at')).toBe('is.null');
    expect(result.rows.map(row=>row.title)).toEqual(['Material B']);
  });
});
