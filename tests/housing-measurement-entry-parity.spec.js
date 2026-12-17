import {test,expect} from '@playwright/test';

// Check the same synthetic records without removing any existing route.
test('標準暮らしの住まい・準備・ToDoで採寸の完了状態と結果を共有する',async({page})=>{
 for(const [width,theme] of [[320,'dark'],[390,'light']]){
  await page.setViewportSize({width,height:844});
  await page.goto('/?demo=1&empty=1&theme='+theme);
  const nav=page.getByRole('navigation',{name:'主な画面'});
  const living=page.getByRole('region',{name:'暮らしのメニュー'});
  const house=page.getByRole('dialog',{name:'住まい',exact:true});
  const prep=page.getByRole('region',{name:'引っ越し準備チェックリスト'});
  const openHouse=async(label)=>{
   await nav.getByRole('button',{name:'暮らし',exact:true}).click();
   if(!await living.getByRole('button',{name:/^住まい(?: 暮らしに非表示)?$/}).count())await living.getByRole('button',{name:/すべての機能を見る/}).click();
   await living.getByRole('button',{name:/^住まい(?: 暮らしに非表示)?$/}).click();
   await house.getByRole('button',{name:label}).click();
   await expect(house).toHaveCount(0);
  };
  const first='架空の寝室採寸',second='架空の居室採寸';
  await openHouse(/引っ越し準備の未完了項目を見る/);
  await expect(prep).toBeVisible();
  for(const [title,answer] of [[first,'90'],[second,'120']]){
   await prep.getByText('＋ 準備項目を追加',{exact:true}).click();
   await prep.getByLabel('追加する準備の種類').selectOption('measurements');
   await prep.getByRole('button',{name:'追加する',exact:true}).click();
   const editor=page.getByRole('dialog');
   await editor.getByLabel('採寸箇所',{exact:true}).fill(title);
   await editor.getByLabel('採寸結果',{exact:true}).fill(answer);
   await editor.getByLabel('単位',{exact:true}).fill('cm');
   await editor.getByRole('button',{name:'保存',exact:true}).click();
   await expect(editor).toHaveCount(0);
   await expect(prep.getByRole('button',{name:title,exact:true})).toBeVisible();
   await prep.getByText('＋ 準備項目を追加',{exact:true}).click();
  }
  await expect(prep.getByText('未完了・未確認 2件 ／ 完了・確認済み 0件',{exact:true})).toBeVisible();
  await prep.getByRole('button',{name:first+'の準備チェック',exact:true}).click();
  await expect(prep.getByText('未完了・未確認 1件 ／ 完了・確認済み 1件',{exact:true})).toBeVisible();
  await openHouse(/引っ越し準備の完了項目を見る/);
  await expect(prep.getByRole('button',{name:first,exact:true})).toBeVisible();
  await expect(prep.getByRole('button',{name:second,exact:true})).toHaveCount(0);
  await expect(prep.getByRole('button',{name:first+'の準備チェック',exact:true})).toHaveAttribute('aria-pressed','true');
  await openHouse(/確認済みの採寸結果を見る/);
  await expect(page.getByLabel('状態',{exact:true})).toHaveValue('done');
  await expect(page.getByRole('button',{name:second,exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:first,exact:true}).click();
  const editor=page.getByRole('dialog');
  await expect(editor.getByLabel('採寸箇所',{exact:true})).toHaveValue(first);
  await expect(editor.getByLabel('採寸結果',{exact:true})).toHaveValue('90');
  await expect(editor.getByLabel('単位',{exact:true})).toHaveValue('cm');
  await expect(editor.getByLabel('確認済み',{exact:true})).toBeChecked();
  await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await expect(page.getByRole('button',{name:second+'を完了',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:first+'を完了',exact:true})).toHaveCount(0);
  await openHouse(/引っ越し準備の未完了項目を見る/);
  await expect(prep.getByRole('button',{name:second,exact:true})).toBeVisible();
  await expect(prep.getByRole('button',{name:first,exact:true})).toHaveCount(0);
  await expect(prep.getByText('未完了・未確認 1件 ／ 完了・確認済み 1件',{exact:true})).toBeVisible();
  // The hidden tile must remain accessible through the full directory.
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await living.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
  const prefs=living.getByRole('group',{name:'暮らしの表示設定'});
  await prefs.getByRole('checkbox',{name:'住まい',exact:true}).uncheck();
  await living.getByRole('button',{name:'編集を閉じる',exact:true}).click();
  await expect(living.getByRole('button',{name:/^住まい(?: 暮らしに非表示)?$/})).toHaveCount(0);
  await living.getByRole('button',{name:/すべての機能を見る/}).click();
  const hiddenHousing=living.getByRole('button',{name:'住まい 暮らしに非表示',exact:true});
  await expect(hiddenHousing).toBeVisible();
  await hiddenHousing.click();
  await house.getByRole('button',{name:/引っ越し準備の未完了項目を見る/}).click();
  await expect(prep.getByRole('button',{name:second,exact:true})).toBeVisible();
  await expect(prep.getByText('未完了・未確認 1件 ／ 完了・確認済み 1件',{exact:true})).toBeVisible();
  // Complete the second entry in ToDo, then read both original results.
  await nav.getByRole('button',{name:'ToDo',exact:true}).click();
  await page.getByRole('button',{name:second+'を完了',exact:true}).click();
  await expect(page.getByRole('button',{name:second+'を完了',exact:true})).toHaveCount(0);
  await openHouse(/引っ越し準備の完了項目を見る/);
  await expect(prep.getByText('未完了・未確認 0件 ／ 完了・確認済み 2件',{exact:true})).toBeVisible();
  for(const title of [first,second])await expect(prep.getByRole('button',{name:title+'の準備チェック',exact:true})).toHaveAttribute('aria-pressed','true');
  await openHouse(/確認済みの採寸結果を見る/);
  for(const [title,answer] of [[first,'90'],[second,'120']]){
   await page.getByRole('button',{name:title,exact:true}).click();
   await expect(editor.getByLabel('採寸結果',{exact:true})).toHaveValue(answer);
   await expect(editor.getByLabel('単位',{exact:true})).toHaveValue('cm');
   await expect(editor.getByLabel('確認済み',{exact:true})).toBeChecked();
   await editor.getByRole('button',{name:'閉じる',exact:true}).click();
  }
  await nav.getByRole('button',{name:'暮らし',exact:true}).click();
  await living.getByRole('button',{name:'表示・並び順を編集',exact:true}).click();
  await prefs.getByRole('checkbox',{name:'住まい',exact:true}).check();
  await living.getByRole('button',{name:'編集を閉じる',exact:true}).click();
  await expect(living.getByRole('button',{name:/^住まい(?: 暮らしに非表示)?$/})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 }
});
