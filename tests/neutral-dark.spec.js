import {test,expect} from '@playwright/test';
test('通常新版相当: 中立ダークと320pxヘッダー',async({page})=>{
 await page.setViewportSize({width:320,height:700});
 await page.goto('/?demo=1&ui=live&theme=dark');
 const colors=await page.evaluate(()=>{const bg=getComputedStyle(document.documentElement).backgroundColor,card=getComputedStyle(document.querySelector('.concept-card')).backgroundColor,portal=getComputedStyle(document.querySelector('.portal-tile')).backgroundColor;return {bg,card,portal,overflow:document.documentElement.scrollWidth>innerWidth,header:getComputedStyle(document.querySelector('.brand h1')).whiteSpace}});
 for(const key of ['bg','card','portal']){const channels=colors[key].match(/\d+/g).map(Number).slice(0,3);expect(Math.max(...channels)-Math.min(...channels)).toBeLessThanOrEqual(12)}
 expect(colors.header).toBe('nowrap');expect(colors.overflow).toBe(false);
 await expect(page.getByRole('button',{name:'設定・バックアップ',exact:true})).toBeVisible();
 await expect(page.getByText('例：購入予算の見直し・準備の優先順位',{exact:true})).toBeVisible();
});
