# 初期データ互換仕様（旧版 schemaVersion: 1）
実際の非公開JSONを調べ、キーと型のみ記載した。実データはGitHubに登録しない。以下の str は文字列、int は数値（整数）、bool は真偽値。空文字や null を適切に扱い、未知のフィールドを破棄しない。既存IDを維持。全コレクションのバックアップ・復元と往復テストを行う。
- schemaVersion: 1
- meta: title:str, moveInDate:str, moveInConfirmed:bool, floorplanDataUrl:str, timezone:str, source:str, notes:str
- items (74件): id, category, name, phase, store, status, product, delivery, check, url, notes (str); qty, estimatedPrice, actualPrice (int); owned, completed (bool); candidates (配列、空配列を許容)
- tasks (48件): id, stage, phase, title, assignee, status, due, contact, detail (str); dueOffsetDays (int または null); completed (bool)
- measurements (36件): id, area, title, answer, unit, when, impact, notes (str); checked (bool)
- questions (21件): id, to, title, current, answer, when, impact (str); checked (bool)
- delivery (12件): id, target, method, date, location, condition, status, notes (str); dueOffsetDays, cost (int、欠損も許容)
- contacts (15件): id, category, name, phone, hours, reference, url, notes (str); checked (bool)
- network (16件): id, area, title, current, provider, answer, impact (str); checked (bool)
- guides (41件): id, topic, title, detail, url (str); amount (int)
間取り画像は meta.floorplanDataUrl に含まれる。安全な画像形式・サイズを検証し、非公開データとして保存する。Firestore文書のサイズ制限も検証。価格の単価/合計の意味は実装時に明示し、旧データの予算集計が維持されることを確認する。既存の候補配列・未知の状態値も欠落させず、型や内容が不明なものは架空データで検証し、実データで確認するまで未検証扱いとする。


## 変更前照合付き整理計画 v1

通常のバックアップは同じIDを置き換えるため、取得後から取り込み前までの変更を上書きする可能性がある。整理計画は対象だけを照合し、追加・修正・ゴミ箱移動を一括反映する別形式。実データの作成・保管・送受信は非公開で行い、GitHubには架空例だけを置く。

```json
{"type":"newlife-cleanup-plan","version":1,"operations":[
  {"kind":"tasks","before":{"id":"example-task","title":"架空の確認","completed":true,"status":"完了"},"after":{"id":"example-task","title":"架空の確認","completed":false,"status":"未着手"},"deleted":false,"reason":"架空の誤登録訂正"},
  {"kind":"questions","before":{"id":"example-question","title":"架空の重複","checked":false},"after":{"id":"example-question","title":"架空の重複","checked":false},"deleted":true,"reason":"架空の重複整理"},
  {"kind":"items","before":null,"after":{"id":"example-item","name":"架空の不足品"},"deleted":false,"reason":"架空の不足追加"}
]}
```

- 1〜100操作、5,000,000 bytes以下。同じkindとIDは1回のみ。追加はbefore=null、修正は同じIDの変更前全データ、ゴミ箱移動はbeforeとafterが同じでdeleted=true。既存のゴミ箱項目を復元する形式ではない。
- 未知のトップレベル・操作欄を拒否。既存データの未知欄は値を変えずに保持できるが、追加・変更・削除は不可。項目スキーマに基づく変更欄制限がある。写真・旧候補配列・家事履歴、家計簿連携済み固定費、改善要望、設定・間取りは整理計画の変更対象外。通常バックアップの互換性は別扱い。
- 設定の「取り込むJSONを選ぶ」でファイルを選択。対象・件数・理由・変更欄・復元案内を確認し、明示確認チェック後に反映する。変更後の全データ・削除状態が完全一致する項目は反映済みとして除外（更新しない）。全件一致なら再取り込み不要と表示し、共有データを書き込まない。それ以外の変更前照合が1件でも不一致なら全件を中止。確認後の編集競合も保存時のrevision照合で全件中止する。
- 反映前に最新バックアップを保存する。ゴミ箱移動は設定から復元可能。修正や追加の取消は別の確認・操作が必要であり、ゴミ箱からの復元だけで計画全体が巻き戻るわけではない。失敗時に古い計画を無条件で再適用しない。

- 取り込みと端末内の形式確認を別カードに分離し、形式確認は初期状態で閉じる。整理計画を形式確認欄で選択した場合は取り込み欄を案内する。整理計画の確認・反映済み表示にファイル名と件数を表示する。複数ファイル間の一括原子性はなく、各ファイルの未反映分のみをトランザクションで反映する。
