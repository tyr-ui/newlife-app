import {test,expect} from '@playwright/test';

for(const movesFocus of [false,true])test(movesFocus?'ゴミ箱の復元処理中に移動したフォーカスを奪わない':'キーボードでゴミ箱から復元すると結果にフォーカスする',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/trash-restore-focus-fixture.html');
 await page.getByRole('button',{name:'ゴミ箱（1件）を開く',exact:true}).click();
 const restore=page.getByRole('button',{name:'復元',exact:true});
 await restore.focus();
 await page.keyboard.press('Enter');
 await expect(page.getByRole('status').filter({hasText:'復元中です'})).toBeVisible();
 const toggle=page.getByRole('button',{name:/ゴミ箱（\d+件）を閉じる/});
 if(movesFocus)await toggle.focus();
 await page.evaluate(()=>window.finishFixtureRestore());
 await expect(restore).toHaveCount(0);
 const result=page.getByRole('status').filter({hasText:'「架空の手続き」を復元しました。'});
 await expect(result).toBeVisible();
 await expect(movesFocus?toggle:result).toBeFocused({timeout:2500});
 if(!movesFocus)await expect(result).toBeInViewport();
});

test('ポインタでゴミ箱から復元すると一覧上部へフォーカスを移さない',async({page})=>{
 await page.setViewportSize({width:390,height:568});
 await page.goto('/tests/trash-restore-focus-fixture.html');
 await page.getByRole('button',{name:'ゴミ箱（1件）を開く',exact:true}).click();
 const restore=page.getByRole('button',{name:'復元',exact:true});
 // Some browsers focus a button on pointer activation; keep that condition under WebKit too.
 await restore.focus();
 await restore.dispatchEvent('click',{detail:1});
 await expect(page.getByRole('status').filter({hasText:'復元中です'})).toBeVisible();
 await page.evaluate(()=>window.finishFixtureRestore());
 const result=page.getByRole('status').filter({hasText:'「架空の手続き」を復元しました。'});
 await expect(result).toBeVisible();
 await expect(result).not.toBeFocused();
});

test('キーボードで復元に失敗しても行内の復元ボタンから再試行できる',async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/trash-restore-focus-fixture.html');
 await page.getByRole('button',{name:'ゴミ箱（1件）を開く',exact:true}).click();
 const restore=page.getByRole('button',{name:'復元',exact:true});
 await restore.focus();
 await page.keyboard.press('Enter');
 await expect(restore).toBeDisabled();
 await page.evaluate(()=>window.finishFixtureRestore(false));
 await expect(page.getByRole('alert')).toContainText('「架空の手続き」を復元できませんでした。');
 await expect(restore).toBeFocused({timeout:2500});
 await expect(restore).toBeEnabled();
 await page.keyboard.press('Enter');
 await expect(restore).toBeDisabled();
 await page.evaluate(()=>window.finishFixtureRestore());
 await expect(page.getByRole('status').filter({hasText:'「架空の手続き」を復元しました。'})).toBeFocused();
});

for(const keyboard of [true,false])test('一括復元後のフォーカスを操作方法で分ける：'+(keyboard?'キーボード':'タッチ'),async({page})=>{
 await page.setViewportSize({width:320,height:568});
 await page.goto('/tests/trash-restore-focus-fixture.html?multi');
 await page.getByRole('button',{name:'ゴミ箱（2件）を開く',exact:true}).click();
 await page.getByRole('button',{name:'複数選択・復元',exact:true}).click();
 await page.getByRole('checkbox',{name:'表示中の項目をすべて選択'}).check();
 await page.getByRole('button',{name:'選択した2件を復元',exact:true}).click();
 const modal=page.getByRole('dialog',{name:'選択した項目をまとめて復元'});
 const apply=modal.getByRole('button',{name:'2件を復元',exact:true});
 if(keyboard){await apply.focus();await page.keyboard.press('Enter');}else await apply.tap();
 await expect(apply).toBeDisabled();
 await page.evaluate(()=>window.finishFixtureBatch());
 await expect(modal).toHaveCount(0);
 const result=page.getByRole('status').filter({hasText:'2件を復元しました。'});
 await expect(result).toBeVisible();
 if(keyboard){await expect(result).toBeFocused({timeout:1800});await expect(result).toBeInViewport();}
 else await expect(result).not.toBeFocused();
});
