import { expect, test } from 'vitest';
import { personArt, personNews, skeletonVillageNewsCampaign } from '../features/home/chronicle-person-art.js';
const art = 'data:image/webp;base64,AAAA';
const story = 'arcane-hero-class-evalin';
const evalin = { _dbId:'known', identity:{namn:'Evalin Hugger'}, figureImages:{base:art, armored:'wrong'}, combatIconPath:'wrong' };

test('person art is the roster-approved current equipment base, never a battle portrait', () => {
  expect(personArt(story, [evalin])).toBe(art);
  expect(personArt(story, [{...evalin, figureImages:{armored:art}}])).toBeNull();
  expect(personArt(story, [{...evalin, figureImages:{base:'https://example.test/portrait.webp'}}])).toBeNull();
  expect(personArt(story, [{...evalin, _dbId:undefined}])).toBeNull();
  expect(personArt(story, [evalin, {...evalin, _dbId:'different sheet'}])).toBeNull();
  expect(personArt(story, [])).toBeNull();
});

test('Personer takes only the reviewed text from the exact authorized campaign character',()=>{
 const story='arcane-hero-class-astrid';
 const astrid={_dbId:'e8b28cfa-98ac-4e70-b610-1062685e7b94',identity:{namn:'Astrid Eldhjärta'},
   figureImages:{base:art},newsText:'Vägen hem\r\n\r\nHon hade ett löfte.',background:'Privat bakgrund',lifeGoal:'Hemligt mål'};
 expect(personNews(story,skeletonVillageNewsCampaign,[astrid])).toEqual({headline:'Vägen hem',paragraphs:['Hon hade ett löfte.']});
 expect(personArt(story,[astrid])).toBe(art);
 for(const rows of [[],[{...astrid,_dbId:'annan'}],[{...astrid,isNpc:true}],[{...astrid,newsText:''}],[astrid,astrid]]) {
   expect(personNews(story,skeletonVillageNewsCampaign,rows)).toBeNull();
 }
 expect(personArt(story,[{...astrid,_dbId:'annan'}])).toBeNull();
 expect(personNews(story,'annan-kampanj',[astrid])).toBeNull();
});
