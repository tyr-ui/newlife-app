// Generic optional starter checklist. A name match is a hint, not evidence
// of possession or a complete inventory. No automatic writes.
export const essentials=[
 ['寝具','マットレス',['マットレス','敷布団']],['寝具','掛け布団',['掛け布団','掛布団','掛けふとん']],['寝具','枕',['枕','まくら']],['寝具','シーツ',['シーツ','敷きパッド']],['寝具','掛け布団カバー',['掛け布団カバー','掛布団カバー','布団カバー','寝具カバー']],
 ['家具・家電','冷蔵庫',['冷蔵庫']],['家具・家電','洗濯機',['洗濯機']],['家具・家電','照明',['照明','シーリングライト']],['家具・家電','カーテン',['カーテン','ブラインド']],['家具・家電','電子レンジ',['電子レンジ','オーブンレンジ']],['家具・家電','炊飯器',['炊飯器','炊飯ジャー']],['家具・家電','テーブル',['テーブル','机']],['家具・家電','椅子',['椅子','チェア','いす']],
 ['調理器具','鍋',['鍋']],['調理器具','フライパン',['フライパン']],['調理器具','包丁',['包丁']],['調理器具','まな板',['まな板','まないた']],['調理器具','食器',['食器','皿']],['調理器具','箸',['箸','はし']],['調理器具','食器用洗剤',['食器用洗剤','台所用洗剤']],['調理器具','食器用スポンジ',['食器用スポンジ','台所用スポンジ']],
 ['日用品','トイレットペーパー',['トイレットペーパー']],['日用品','ティッシュ',['ティッシュ']],['日用品','ゴミ袋',['ゴミ袋','ごみ袋']],['日用品','洗濯用洗剤',['洗濯用洗剤','衣類用洗剤']],['日用品','ハンドソープ',['ハンドソープ','手洗い石鹸']],['日用品','タオル',['タオル']],['日用品','歯ブラシ',['歯ブラシ']],['日用品','シャンプー',['シャンプー']],['日用品','トイレ掃除用品',['トイレ掃除','トイレブラシ','トイレ用洗剤']],['日用品','浴室掃除用品',['浴室掃除','風呂掃除','浴室用洗剤']],['日用品','床掃除用品',['掃除機','フロアワイパー','床掃除']]
];
const normalize=s=>String(s??'').normalize('NFKC').toLocaleLowerCase('ja').replace(/[\s・、／/]/g,'');
// Conservative exclusions: an accessory must not conceal an unregistered main item.
// Name matching is still a hint; ambiguous bundles may need manual checking.
const accessoryNames={
 'マットレス':['マットレスカバー','マットレス用カバー','マットレスパッド','マットレスプロテクター','敷布団カバー'],
 '掛け布団':['掛け布団カバー','掛布団カバー','掛けふとんカバー','掛け布団用カバー'],
 '枕':['枕カバー','まくらカバー','枕用カバー'],
 '冷蔵庫':['冷蔵庫マット','冷蔵庫用マット','冷蔵庫下マット'],
 '洗濯機':['洗濯機台','洗濯機置き台','洗濯機用台','洗濯機ラック','洗濯機用ラック','洗濯機カバー'],
 'カーテン':['カーテンレール','カーテンフック','カーテンタッセル'],
 'テーブル':['テーブルクロス','テーブルマット','テーブル用マット'],
 '鍋':['鍋敷き','鍋つかみ','鍋蓋','鍋ふた','鍋のふた'],
 '包丁':['包丁スタンド','包丁研ぎ','包丁ケース'],
 '食器':['食器用洗剤','食器用スポンジ','食器洗剤','食器洗い','食器棚','食器ラック','皿立て'],
 '箸':['箸置き','箸ケース'],
 '床掃除用品':['掃除機フィルター','掃除機用フィルター','掃除機スタンド','掃除機紙パック']
};
const patterns=essentials.map(([category,name,aliases])=>({category,name,aliases:aliases.filter(a=>!['机','いす','はし'].includes(a)).map(normalize),exact:aliases.filter(a=>['机','いす','はし'].includes(a)).map(normalize),excluded:(accessoryNames[name]??[]).map(normalize)}));
export function essentialSuggestions(rows){
 const active=rows.filter(row=>row.kind==='items'&&!row.deleted).map(row=>({row,name:normalize(row.data.name)}));
 return patterns.map(({category,name,aliases,exact,excluded})=>({category,name,matches:active.filter(item=>!excluded.some(alias=>item.name.includes(alias))&&(exact.includes(item.name)||aliases.some(alias=>item.name.includes(alias)))).map(item=>item.row)}));
}
