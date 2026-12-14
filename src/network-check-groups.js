// Display-only grouping. Ambiguous or unknown records remain reachable without changing their data.
export function networkCheckGroups(rows){
 const groups=[{id:'connection',name:'ネット回線',rows:[]},{id:'security',name:'防犯・安全設備',rows:[]},{id:'other',name:'その他の住まい確認',rows:[]}];
 for(const row of rows){
  if(row.kind!=='network'||row.deleted||row.data.checked)continue;
  const key=[row.data.title,row.data.area].filter(Boolean).join(' ').normalize('NFKC').toLowerCase();
  const connection=/ネット|インターネット|wi[- ]?fi|ルーター|通信|回線|光ファイバー|lan(?:端子|ポート|コンセント)/.test(key);
  const security=/防犯|セキュリティ|オートロック|鍵|施錠|カメラ|インターホン|火災報知|警報|非常口/.test(key);
  groups[connection===security?2:connection?0:1].rows.push(row);
 }
 return groups;
}
