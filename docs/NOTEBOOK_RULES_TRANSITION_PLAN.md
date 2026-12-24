# 連絡帳 #540 Rules-only 遷移計画（実行不可・比較候補）
Refs #383 #540 #578。旧Rules／候補Rulesの変更、workflow変更、公開、認証変更は**この差分では行わない**。本書・純粋計画関数・架空応答試験のみ。実行器、アクセストークンの受領、ネットワーク呼出、コマンド実行を持たない。すべての書込計画の `execute` は false。承認済み#540の本文に限定し、追加のRules本文は対象外。
 
## 経路の選別
- [Firebase公式のRules単独公開](https://firebase.google.com/docs/rules/manage-deploy)は `firebase deploy --only firestore:rules` を示す。ただしこのリポジトリの固定バージョン [v15.37.0 prepare.ts](https://github.com/firebase/firebase-tools/blob/v15.37.0/src/deploy/firestore/prepare.ts) は、Rules-onlyでも必要APIの確認/有効化処理とDB不存在なら作成する処理を実行する。[ensureApiEnabled.ts](https://github.com/firebase/firebase-tools/blob/v15.37.0/src/ensureApiEnabled.ts)／[rulesDeploy.ts](https://github.com/firebase/firebase-tools/blob/v15.37.0/src/rulesDeploy.ts) にはAPI有効化、quota発生時の確認付き旧Ruleset削除・再試行の経路がある。CLIの一時configからindex/Hosting指定を除くだけではこれらを排除できないため不採用（現在の既存公開方法は変更しない）。
- 代案は同じ既存WIFで Firebase Rules API の既存release GET・Ruleset GET・[Ruleset create](https://firebase.google.com/docs/reference/rules/rest/v1/projects.rulesets/create)・[release PATCH](https://firebase.google.com/docs/reference/rules/rest/v1/projects.releases/patch) に限定する。createは本文の構文/意味エラーを拒否する。別の権限、独自キー、料金変更、IAM変更、API有効化、DB作成、Ruleset削除、index、Hosting、実データ操作は行わない。既存WIFの復旧readbackでは要求4権限の一致を確認したが、`writeAuthorized:false` は書込実行の許可を意味しない。write経路は未実行・未検証。必要権限が不足する場合は停止し追加しない。
- [projects.test](https://firebase.google.com/docs/reference/rules/rest/v1/projects/test) は実際のテストケースを実行すると本番リソースを使用し費用が発生し得る。実テストは既存の架空エミュレータCIを維持し、新しい本番テスト呼出は計画に含めない。

## 正本と前提
- project `shinseikatsu-a8922` (648692031563)、既定Firestore、既存repo数値ID 1474403092、既存手動workflow `.github/workflows/deploy-firebase.yml`、mainだけ。いつか運用化する場合でも、通常deploy/hosting_only/project_overrideとの混在不能を認証前に確認し、承認済みの正確な候補・復旧操作に限定する。
- 固定比較元 `5add92e3094c3fd399857244ac2dc9a33a376c4c:firestore.rules` (Git blob `089adedd3f261d3d686b61b945d7a2317cb2dbaf`) と候補 `6b11632f05fda1a4cde674c8999bb603e8da68b6:firestore.rules` (`1faf7894352790f48c8d98da24098cc87c87b572`) に一致するUTF-8本文のみ。比較元は自由入力のファイル名やrefを受けない。正式CI成功最新mainのSHAと実行checkoutを照合し、mainのRulesも候補blobと一致が必要。実際に実行できる段階まで作業が進んでから、CI結果やGit値はAPI/リポジトリから取得する。任意のworkflow入力やユーザー文字列を証拠として信頼しない。
- GET：既定releaseの旧形式 `cloud.firestore` と明示 `cloud.firestore/(default)` の両方を取得 → 片方200・もう片方404の場合だけ進む。両200（同一IDでも）、片方認証失敗、未知形式、別project、updateTime不明は停止。immutable Ruleset GETで名前・単一ファイル名・本文全文一致を確認→両releaseを再GETしIDとupdateTime一致。従来のreadbackは両形式同一IDを許すが、書込対象の一意性のため本候補では厳しく拒否する。2026-12-21追記: 本番の読み取り専用復旧照合 [run 50718155095](https://github.com/tyr-ui/newlife-app/actions/runs/50718155095) では両GETが200で、正規名・Ruleset ID・更新時刻が一致した（match:true）。これは読み取り時の同一性を示すが、PATCH対象の一意性や原子的競合防止を証明しない。現行計画はこの観測形を拒否するため、本番公開も明示復旧も実行不可のまま。片方404を期待して再試行したり、GETに成功したaliasをPATCH先に転用したりしない。
- 現行indexの読み取り照合（全一覧と5除外・既定状態・TTLなし・保留操作なし・match:true）を毎回要求。以前の成功結果だけを再利用しない。旧Ruleset ID、旧releaseのsuffix、updateTime、main SHA、検証結果のみを別途保管し、本文/tokenはログに出さない。

## 候補遷移（いずれも未実行）
1. **公開**：上の証拠で現在の旧本文・旧ID、候補blob、最新main、CI、index一致を検証した時だけ、固定projectの `POST /v1/projects/{project}/rulesets` に単一の候補ファイルを送る計画。create応答のIDと本文を検証し、同じIDをGETして同一内容を確認する。未知/拒否/quota/途中失敗なら公開中止、再試行・削除なし。
2. 公開releaseをもう一度二重GET方式で読み取り、その名前・ID・updateTimeが公開操作開始前と一致し、旧Rulesetが現存して正確な旧本文であり、mainとindexも依然一致する場合のみ、既存の一意なreleaseに `PATCH /v1/{release.name}`、body `{release:{name,rulesetName},updateMask:"rulesetName"}` を送る計画。createされた未公開Rulesetが残っても自動削除・再利用・再試行しない。
3. 直後（応答が不明でも）既存releaseとRuleset、indexを改めて読み取り、候補ID・本文一致を確認。正しい応答＋事後照合がそろわなければ成功扱いしない。状況分類は「候補状態確認」「候補状態らしいが確認要」「旧状態を観測し要確認」「不明」に限り、追加書込みを指示しない。エラー応答の詳細、取得した本文、資格情報は外に出さない。
4. **明示復旧**：公開前に保管した旧immutable Ruleset IDが存在し旧本文と同一か確認し、現在のreleaseが候補本文に一致、index/最新main確認、新たな復旧判断が明示された場合だけ、その既存旧IDへのPATCH計画を作る。新Rulesetを作成しない。新規連絡帳データがあっても削除しない（旧Rulesへ戻すと連絡帳へのアクセスは止まり得る）。自動復旧しない。未知の第三Rules状態、不明応答、旧ID消失は停止。
 
## 実行不可とした理由・残余リスク
[Release resource](https://firebase.google.com/docs/reference/rules/rest/v1/projects.releases)には名前・Ruleset名・作成/更新時刻しか記載がなく、PATCH公式仕様の更新対象はrulesetNameのみ。updateTimeやETagによる原子的比較更新条件は確認できない。直前GETで競合確率を下げてもGET～PATCH間の第三者の変更を排除できない。既存のworkflow concurrencyもConsole等の外部操作は遮断しない。このため実行器を追加せず、PATCH対象の確定方法、既存権限の範囲、復旧IDの再照合、競合対策・許容リスク・#383の公開安全条件が確認されるまで未有効化とする。仮に運用化を検討する場合も、この計画関数の入力は信頼できる取得器から構成する必要があり、関数内の一致は本番状態の証明そのものではない。POST/PATCHの成功応答形式、本番CI経路も未検証。
 
## 検証
`node --test scripts/notebook-rules-transition-plan.test.mjs` で完全な架空sourceと管理APIレスポンスのみ使用し、正常計画、認証境界に必要な入力の不一致、混在、main/CI/固定blob、index/TTL、releaseの競合・多重・不完全性、旧/新Ruleset ID/本文、quota/拒否などの曖昧応答、明示復旧と事後分類を検証する。既存のCIコマンドへテストのimportだけを追加。実際の書込は存在せず、ネットワークを呼ばない。
