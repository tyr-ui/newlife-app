import {expect,test} from '@playwright/test';
import {parseScreenshot,intakePatch} from '../src/screenshot-intake.js';
import {parseBulkScreenshot} from '../src/bulk-screenshot.js';

const incomplete='会社名:\n電話番号: 03-0000-1000';
const known='会社名: 架空設備サービス';

test('一部の連絡先名が読めないとき、個別OCRで別の窓口名と電話を混ぜない',()=>{
 for(const raw of [incomplete+'\n'+known,known+'\n'+incomplete,
                   known+'\n会社名:\n03-0000-1000',known+'\n会社名:\n受付時間\n9:00〜17:00']){
  const parsed=parseScreenshot('contacts',raw);
  expect(parsed,raw).toEqual({requiresBulk:true});
  expect(intakePatch('contacts',{},parsed,'fixture')).toEqual({});
 }
 const repeated=parseScreenshot('contacts',known+'\n名称\n架空設備サービス\nTEL: 03-0000-2000');
 expect(repeated).toMatchObject({name:'架空設備サービス',phone:'03-0000-2000'});
});

test('一括OCRでは名称未読の窓口の情報を未分類に残し、前後の窓口に渡さない',()=>{
 const before=known+'\nTEL: 03-0000-2000';
 const after='窓口名: 架空清掃係\nTEL: 03-0000-3000';
 for(const raw of [before+'\n'+incomplete+'\n'+after,incomplete+'\n'+before+'\n'+after]){
  const result=parseBulkScreenshot(raw,'contacts');
  expect(result.candidates.map(({data})=>[data.name,data.phone])).toEqual([
   ['架空設備サービス','03-0000-2000'],['架空清掃係','03-0000-3000']
  ]);
  expect(result.unassigned.join('\n')).toContain('電話番号: 03-0000-1000');
 }
 const legitimate=parseBulkScreenshot('会社名:\n架空設備サービス\nTEL: 03-0000-2000','contacts');
 expect(legitimate.candidates[0].data).toMatchObject({name:'架空設備サービス',phone:'03-0000-2000'});
});

test('名称が読めない窓口の後でも、型番が明示された家電は独立候補にする',()=>{
 const raw=incomplete+'\n架空冷蔵庫 FR-812\n型番: FR-812\n販売価格: 25,000円';
 const {candidates,unassigned}=parseBulkScreenshot(raw,'auto');
 expect(candidates).toHaveLength(1);
 expect(candidates[0]).toMatchObject({kind:'items',data:{product:'FR-812',price:25000}});
 expect(unassigned.join('\n')).toContain('電話番号: 03-0000-1000');
});
