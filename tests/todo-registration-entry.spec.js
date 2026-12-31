import {test,expect} from '@playwright/test';

const compact='/?demo=1&ui=live&home-layout=split&home-variant=daily&screens-density=compact';

test('クイック追加の結果から期限設定へ直行でき、期限欄にフォーカスする',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto(compact);
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 const form=page.getByRole('form',{name:'ToDoの直接追加'});
 await form.getByLabel('やることを入力').fill('架空の病院を予約する');
 await form.getByRole('button',{name:'追加',exact:true}).click();
 const receipt=page.getByRole('region',{name:'ToDoの追加結果'});
 await expect(receipt).toBeVisible();
 await receipt.getByRole('button',{name:'期限を設定',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await expect(dialog).toBeVisible();
 const due=dialog.getByLabel('固定の期限',{exact:true});
 await expect(due).toBeFocused();
 await due.fill('2027-02-01');
 await dialog.getByRole('button',{name:'保存',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.locator('.todo-state-row .concept-line').filter({hasText:'架空の病院を予約する'})).toContainText('02/01');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('新規ToDoは入口によらず状況が未着手で題名にフォーカスし、細かい分類は詳細設定に畳まれる',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto(compact);
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'ToDo',exact:true}).click();
 await page.getByText('詳細追加',{exact:true}).click();
 // 手続き入口（従来は状況が未設定で開いていた）
 await page.getByRole('button',{name:'手続きを追加',exact:true}).click();
 let dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('手続き名',{exact:true})).toBeFocused();
 await expect(dialog.getByLabel('状況',{exact:true})).toHaveValue('未着手');
 let stage=dialog.getByLabel('分類（任意・未分類でよい）',{exact:true});
 await expect(stage).toBeHidden();
 await dialog.locator('summary').filter({hasText:'詳細設定'}).click();
 await expect(stage).toBeVisible();
 await expect(stage).toHaveValue('');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toHaveCount(0);
 // 自由ToDo入口も同じ初期値・フォーカス
 await page.getByRole('button',{name:'自由なToDo（詳細入力）を追加',exact:true}).click();
 dialog=page.getByRole('dialog');
 await expect(dialog.getByLabel('ToDo名',{exact:true})).toBeFocused();
 await expect(dialog.getByLabel('状況',{exact:true})).toHaveValue('未着手');
 stage=dialog.getByLabel('分類（任意・未分類でよい）',{exact:true});
 await expect(stage).toBeHidden();
 await dialog.locator('summary').filter({hasText:'詳細設定'}).click();
 await expect(stage).toBeVisible();
 await expect(stage).toHaveValue('');
 await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(dialog).toHaveCount(0);
});

test('新規購入品は商品名にフォーカスする',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto('/?demo=1&ui=live&empty=1');
 const nav=page.getByRole('navigation',{name:'主な画面'});
 await nav.getByRole('button',{name:'記録',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByRole('button',{name:'購入品を登録',exact:true}).click();
 await expect(dialog.getByLabel('商品名',{exact:true})).toBeFocused();
});
