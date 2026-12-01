// Generic optional starter checklist. A name match is a hint, not evidence
// of possession or a complete inventory. No automatic writes.
export const essentials=[
 ['寝具','マットレス',['マットレス','敷布団']],['寝具','掛け布団',['掛け布団','掛布団','掛けふとん']],['寝具','枕',['枕','まくら']],['寝具','シーツ・カバー',['シーツ','布団カバー','寝具カバー']],
 ['家具・家電','冷蔵庫',['冷蔵庫']],['家具・家電','洗濯機',['洗濯機']],['家具・家電','照明',['照明','シーリングライト']],['家具・家電','カーテン',['カーテン','ブラインド']],
 ['調理器具','鍋・フライパン',['鍋','フライパン']],['調理器具','包丁・まな板',['包丁','まな板']],['調理器具','食器・箸',['食器','皿','箸']],['調理器具','食器用洗剤',['食器用洗剤','台所用洗剤']],['調理器具','食器用スポンジ',['食器用スポンジ','台所用スポンジ']],
 ['日用品','トイレットペーパー',['トイレットペーパー']],['日用品','ティッシュ',['ティッシュ']],['日用品','ゴミ袋',['ゴミ袋','ごみ袋']],['日用品','洗濯用洗剤',['洗濯用洗剤','衣類用洗剤']],['日用品','ハンドソープ',['ハンドソープ','手洗い石鹸']],['日用品','タオル',['タオル']],['日用品','歯ブラシ',['歯ブラシ']],['日用品','シャンプー',['シャンプー']],['日用品','トイレ掃除用品',['トイレ掃除','トイレブラシ','トイレ用洗剤']],['日用品','浴室掃除用品',['浴室掃除','風呂掃除','浴室用洗剤']],['日用品','床掃除用品',['掃除機','フロアワイパー','床掃除']]
];
const normalize=s=>String(s??'').normalize('NFKC').toLocaleLowerCase('ja').replace(/[\s・、／/]/g,'');
export function essentialSuggestions(rows){
 const active=rows.filter(row=>row.kind==='items'&&!row.deleted);
 return essentials.map(([category,name,aliases])=>({category,name,matches:active.filter(row=>aliases.some(alias=>normalize(row.data.name).includes(normalize(alias))))}));
}
