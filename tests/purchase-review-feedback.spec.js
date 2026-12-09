import {expect,test} from '@playwright/test';
async function selectProposals(page){
  await page.goto('/tests/purchase-review-feedback-fixture.html');
  await page.getByText('購入候補・仮予算の見直し',{exact:true}).click();
  const proposal={format:'newlife-purchase-review-v1',items:['A','B'].map(id=>({
    expected:{id,name:'架空品目'+id,category:'家具',product:'候補',store:'',estimatedPrice:100,status:'検討中',purchasePlanned:true},
    next:{product:'比較候補',store:'',estimatedPrice:200,offers:[]},reason:'架空の提案',
  })),additions:[]};
  await page.getByLabel('購入見直し提案JSON').setInputFiles({name:'review.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(proposal))});
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'更新可能な既存品目を選択'}).click();
  return dialog;
}

test('未反映なら確認画面で分かり、選択を残して同じ内容を再試行できる',async({page})=>{
  const dialog=await selectProposals(page);
  await dialog.getByRole('button',{name:/変更前の対象品目をバックアップ/}).click();
  const apply=dialog.getByRole('button',{name:'選択した提案を反映'});
  await apply.click();
  await expect(dialog.getByRole('alert')).toContainText('購入計画を反映できませんでした',{timeout:1500});
  await expect(dialog.getByRole('checkbox',{name:'架空品目A'})).toBeChecked();
  await expect(dialog.getByRole('checkbox',{name:'架空品目B'})).toBeChecked();
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('2件の購入計画を更新しました。');
});

test('別端末で変わった提案だけ選び直し、新しい対象でバックアップする',async({page})=>{
  const dialog=await selectProposals(page);
  await dialog.getByRole('button',{name:/変更前の対象品目をバックアップ/}).click();
  await page.evaluate(()=>window.dispatchEvent(new Event('purchase-fixture-peer-update')));
  const apply=dialog.getByRole('button',{name:'選択した提案を反映'});
  await expect(apply).toBeDisabled();
  await expect(dialog.getByRole('status')).toContainText('変更できなくなった選択が1件',{timeout:1500});
  await dialog.getByRole('button',{name:'変更できなくなった選択だけ解除'}).click();
  await expect(dialog.getByRole('checkbox',{name:'架空品目A'})).not.toBeChecked();
  await expect(dialog.getByRole('checkbox',{name:'架空品目B'})).toBeChecked();
  await expect(apply).toBeDisabled();
  await expect(page.getByTestId('attempts')).toHaveText('0');
  await dialog.getByRole('button',{name:/変更前の対象品目をバックアップ/}).click();
  await expect(apply).toBeEnabled();
});

for(const cancel of ['閉じる','中止ボタンを押す'])test('購入見直しの読み取り中に'+cancel+'と、遅いファイルが確認画面を勝手に開かない',async({page})=>{
  await page.setViewportSize({width:320,height:568});
  await page.goto('/tests/purchase-review-feedback-fixture.html');
  await page.evaluate(()=>{
    const original=File.prototype.text;
    File.prototype.text=function(){
      if(this.name!=='slow-first.json')return original.call(this);
      return new Promise(resolve=>{window.finishOldPurchaseRead=()=>original.call(this).then(resolve)});
    };
  });
  const proposal={format:'newlife-purchase-review-v1',items:[{
    expected:{id:'A',name:'架空品目A',category:'家具',product:'候補',store:'',estimatedPrice:100,status:'検討中',purchasePlanned:true},
    next:{product:'比較候補',store:'',estimatedPrice:200,offers:[]},reason:'架空の提案',
  }],additions:[]};
  const summary=page.getByText('購入候補・仮予算の見直し',{exact:true});
  const input=page.getByLabel('購入見直し提案JSON');
  const upload=name=>input.setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(proposal))});
  await summary.click();
  await upload('slow-first.json');
  await expect(input).toBeDisabled();
  if(cancel==='閉じる'){await summary.click();await expect(summary.locator('..')).not.toHaveAttribute('open','');}
  else await page.getByRole('button',{name:'提案JSONの読み取りを中止'}).click();
  await page.evaluate(async()=>{
    await window.finishOldPurchaseRead();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  if(cancel==='閉じる')await summary.click();
  await expect(input).toBeEnabled();
  await upload('new-review.json');
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox',{name:'架空品目A'})).toBeVisible();
  await expect(dialog.getByRole('button',{name:'選択した提案を反映'})).toBeDisabled();
  await expect(page.getByTestId('attempts')).toHaveText('0');
});
