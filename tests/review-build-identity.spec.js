import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';

test('公開用ビルドのデモは実際のチェックアウトの短縮SHAを表示する', async ({page}) => {
 const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim().slice(0,12);
 const remote=[];
 await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://localhost:4174')return route.continue();remote.push(route.request().url());return route.abort()});
 await page.setViewportSize({width:320,height:700});
 await page.goto('http://localhost:4174/?demo=1&concept=portal');
 await expect(page.locator('.review-demo-banner .review-build-id')).toHaveText('／ ビルド元：'+sha);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.getByRole('button',{name:'設定・バックアップ',exact:true}).click();
 await expect(page.locator('p.muted').filter({hasText:'ビルド元：'+sha}).filter({hasText:'アセット識別子：'})).toBeVisible();
 expect(remote).toEqual([]);
});

test('開発サーバーでは未ビルドの識別子を明示する', async ({page}) => {
 await page.goto('/?demo=1&ui=legacy');
 await expect(page.locator('.review-build-id')).toContainText('開発・識別子なし');
});
