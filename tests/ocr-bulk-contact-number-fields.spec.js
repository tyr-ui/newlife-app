import {expect,test} from '@playwright/test';
import {parseBulkScreenshot} from '../src/bulk-screenshot.js';

test('一括OCRでは明示されたFAXや識別番号を電話として扱わない',()=>{
 const name='会社名: 架空設備サービス';
 for(const entry of [
  'Ｆ Ａ Ｘ 番 号：\n03-0000-3000',
  'ファックス（代表）：\n03-0000-3000',
  'お客様番号: 03-0000-8000',
  '管理番号：\n03-0000-9000',
  '備考：夜間コード 03-0000-9000',
 ]){
  const {candidates}=parseBulkScreenshot(name+'\n受付時間: 9:00-17:00\n'+entry,'contacts');
  expect(candidates.map(({data})=>[data.name,data.phone]),entry).toEqual([['架空設備サービス','']]);
 }
 const identifierOnly=parseBulkScreenshot(name+'\nお客様番号: 03-0000-8000','contacts');
 expect(identifierOnly.candidates).toHaveLength(0);
 expect(identifierOnly.unassigned.join('\n')).toContain('お客様番号: 03-0000-8000');
 const labelled=parseBulkScreenshot(name+'\nTEL: 03-0000-2000 FAX番号: 03-0000-3000\n契約番号: 03-0000-8000','contacts');
 expect(labelled.candidates[0].data).toMatchObject({name:'架空設備サービス',phone:'03-0000-2000',notes:'FAX：03-0000-3000'});
 const noColon=parseBulkScreenshot(name+'\nTEL 0120-123-456 ファックス番号 03-0000-3000','contacts');
 expect(noColon.candidates[0].data.phone).toBe('0120-123-456');
 const inline=parseBulkScreenshot('会社名: 架空設備サービス 03-0000-2000 管理番号: 03-0000-8000','contacts');
 expect(inline.candidates[0].data.phone).toBe('03-0000-2000');
 const neighbouring=parseBulkScreenshot(name+'\nFAX番号:\n03-0000-3000\n窓口名: 架空清掃係\n電話番号:\n03-0000-4000','contacts');
 expect(neighbouring.candidates.map(({data})=>[data.name,data.phone])).toEqual([['架空設備サービス',''],['架空清掃係','03-0000-4000']]);
});
