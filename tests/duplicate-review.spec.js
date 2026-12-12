import {test,expect} from '@playwright/test';
test('重複整理は全記録を確認し、空データを勝手に変更しない',async({page})=>{
 for(const width of [320,390]){
 await page.setViewportSize({width,height:700});await page.goto('/?demo=1&ui=live&empty=1');
 await page.getByRole('navigation',{name:'主な画面'}).getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByRole('button',{name:'引っ越し準備',exact:true}).click();
 await page.getByRole('button',{name:'登録データ全体の重複整理',exact:true}).click();
 const audit=page.getByRole('region',{name:'登録データ全体の重複整理'});
 await expect(audit.getByRole('status')).toContainText('確認対象 0件');await expect(audit.getByText('該当する候補はありません。')).toBeVisible();
 await audit.getByRole('button',{name:'同一内容候補',exact:true}).click();await expect(audit.getByText('該当する候補はありません。')).toBeVisible();
 await audit.getByRole('button',{name:'引っ越し準備に戻る',exact:true}).click();await expect(page.getByRole('region',{name:'引っ越し準備チェックリスト'})).toBeVisible();
 }
});
