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
