import {test,expect} from 'vitest';
import {readFileSync} from 'node:fs';
test('the original character edit actions are in the sheet, not global navigation',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const header=html.slice(html.indexOf('<header'),html.indexOf('</header>'));
 const start=html.indexOf('<section id="view"');
 const toolbar=html.slice(start,html.indexOf('<div class="tabs">',start));
 for(const [id,action] of [['editBtn','toggleEdit()'],['cancelEditBtn','cancelGrundEdit()']]){
  expect(header).not.toContain('id="'+id+'"');
  expect(html.match(new RegExp('id="'+id+'"','g'))).toHaveLength(1);
  expect(toolbar).toContain('id="'+id+'"');
  expect(toolbar).toContain('onclick="'+action+'"');
 }
 expect(toolbar).toContain('class=roll-edit');
});
