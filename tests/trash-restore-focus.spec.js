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
