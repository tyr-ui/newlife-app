import {expect,test} from '@playwright/test';
import {createListSearchMatcher} from '../src/list-search.js';

test('検索語を入力し直しても、未変更の項目は検索用正規化を再実行しない',()=>{
  const match=createListSearchMatcher();
  let reads=0;
  const rows=Array.from({length:80},(_,i)=>({
    name:'架空家具 '+i,
    offers:['ＡＢＣ'],
    get notes(){reads++;return '配送'},
  }));
  for(const terms of [['架空'],['架空','a'],['家具','abc','配送']]){
    expect(rows.filter(data=>match(data,'家具',terms))).toHaveLength(80);
  }
  expect(reads).toBe(80);
});

test('項目を編集したり分類名を変えたりすると、検索結果も更新する',()=>{
  const match=createListSearchMatcher();
  const row={name:'架空の棚',notes:'古いメモ'};
  expect(match(row,'家具',['家具','古い'])).toBe(true);
  expect(match(row,'収納',['家具'])).toBe(false);
  expect(match(row,'収納',['収納','古い'])).toBe(true);
  const edited={...row,notes:'新しいメモ'};
  expect(match(edited,'収納',['古い'])).toBe(false);
  expect(match(edited,'収納',['新しい'])).toBe(true);
});
