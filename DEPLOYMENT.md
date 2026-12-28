# GitHub Actions による鍵なし公開（初回設定）
対象: `shinseikatsu-a8922` / `tyr-ui/newlife-app` のみ。別アプリ、家計簿、課金設定は変更しません。

1. PRの差分と既存CIを確認してmainにマージします（この時点では公開されません）。
2. Firebase ConsoleでSpark、Webアプリ1個、既定のFirestore、Google認証、承認済みドメインを確認します。既存の本番Rulesとインデックスに必要な差分がないか確認してください。CLI公開はRulesを置き換えます。
3. 管理者のGoogleアカウントでCloud Shellを開き、`scripts/setup-github-wif.sh` をダウンロード/アップロードして `bash setup-github-wif.sh` を実行。表示されたプロジェクトを確認し SETUP と入力。Google Cloudの認証や承認が必要な場合のみ本人操作。請求が有効または不明なら中止し、Blazeへ変更しないでください。IAM APIは無料ですが、実プロジェクトで設定可能かは未検証です。
4. 出力された数字をGitHub Actionsの repository variable `FIREBASE_PROJECT_NUMBER` として登録するか、Run workflow の project_number に入力します（秘密ではありません）。
5. Actions → Firebase production (manual) → Run workflow、main、deploy は未チェックで認証・構成確認。成功後、公開を明示的に了承した場合だけ deploy にチェックして再実行します。既存Rulesを上書きする点に注意。本人の確認なく本番データやアクセス権を削除しないでください。
6. README.md の2人のUID登録と実機確認を行います。

OIDCは対象リポジトリの数値ID、所有者数値ID、main、特定ワークフロー、手動起動に限定。サービスアカウントは専用、秘密鍵は発行しません。Hosting管理、Rules管理、インデックス管理、CLI用APIキー閲覧、DBメタデータ一覧のみ付与する設計です。Rules管理権限は間接的にデータアクセスを変更し得るため、mainの変更とマージを慎重に管理してください。自動起動は初回実機確認まで導入しません。権限不足時にOwner/Editorを付けて回避しないでください。
停止したい場合はGoogle Cloud IAMで当該プロバイダを無効化し、専用サービスアカウントへのWorkload Identity User付与を解除します。途中失敗時は設定済みリソースを確認してから再実行してください。既存の別設定を上書きしません。
公式: https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines / https://firebase.google.com/docs/cli / https://firebase.google.com/docs/projects/iam/roles-predefined-product
実環境IAM、実際の公開、SparkでのAPI有効化は未検証。既存CI以外の動作保証はしません。

## 継続公開の運用
- 既存の本番公開ワークフローを main から手動で起動し、通常 project_number は空欄でよい。優先順は明示入力、FIREBASE_PROJECT_NUMBER 変数、設定済みの非秘密プロジェクト番号。初期設定時や移行時のみ必要に応じて上書きする。
- deploy 未チェックは構成確認、チェックありは明示的な本番公開。既存CI成功を確認してから公開する。公開直前に main の現在SHAと実行SHAを比較し、一致しない場合は停止する（確認後にmainが進む競合を完全に排除する保証ではない）。
- Firebaseの既存WIFは main の deploy-firebase.yml かつ workflow_dispatch に限定。今回変更しない。完全自動公開は別途、利用者による認証条件変更の承認、成功したmain CIのSHA固定、権限/スキーマ/依存/ワークフロー変更時の手動承認、停止スイッチ、失敗通知・復旧手順が必要。未有効化。
- 本番の認証・データ・料金設定変更なし。手動公開経路は維持。ワークフローは本番で実行するまで認証・公開動作未検証。

## 自動 Hosting 公開（段階導入）
- 初期状態は無効（hosting-approved-base ブランチなし）。既存の手動公開用 WIF と公開ワークフローは変更しない。別のプール github-hosting-auto と専用サービスアカウントを使用し、Firebase Hosting 管理および CLI に必要な API メタデータ権限に限定。Firestore Rules、インデックス、実データ、認証設定、料金を操作する権限は付与しない。
- 管理者は3プロジェクト共通の newlife-app/scripts/setup-auto-hosting-wif.sh をレビュー後、Cloud Shellで一度実行。プロジェクト番号と課金無効・既存APIを事前確認し、異なる既存の認証条件・権限を上書きしない。既存手動公開の確認後に、レビュー済みmainのSHAから hosting-approved-base を作る。
- main への push で既存CIが成功したときだけ、承認基準コミットからの累積差分を検査する。初期の許可対象は既存の src/style.css の変更と既知のドキュメント変更のみ。JS/TS、認証、データ構造、Rules、依存関係、CI、公開設定、ファイル追加/削除等は手動公開。ドキュメントだけの変更は公開不要。npm lockfileが存在しない場合も停止。
- 公開されたFirebase Web設定のプロジェクト番号・ID等を検証し、静的Hosting設定だけを生成する。既存ヘッダーを維持し、CLIでは --only hosting のみ使用する。mainと承認基準SHAを公開直前に再確認し、手動公開と同一の排他グループを使用する。直前確認後の更新競合までは完全には排除できない。パス判定はコードの意味や安全性の証明ではなくmainへ入れる変更自体のレビューは必要。
- 一時停止は hosting-approved-base ブランチの削除（またはCIワークフローの自動公開ジョブを無効化）。認証失敗・CI失敗・未承認変更は手動公開へ。手動公開が成功したことを確認してから、承認基準をそのレビュー済みmain SHAへ更新する。復旧は既存手動公開経路またはFirebase Hostingのリリース履歴を利用。既存の承認基準を未公開の重要変更へ自動で進めない。
- 本番認証・初回自動公開・スマートフォン実機は未検証。自動公開が有効になるまで従来の手動操作を維持。

## レビュー済み機能変更のHosting限定公開
CSS限定の自動公開条件は維持する。非CSS差分がある場合に限り、`hosting-approved-release` が指すコミットのGit treeとmainの実行コミットのGit treeが完全一致する場合に、既存CI成功後のHosting限定公開を許可する。承認基準ブランチの存在・祖先関係・lockfileを引き続き要求し、公開直前にmain、基準、承認refとtreeを再確認する。レビュー済みPRの最新headでCIが成功し、基準からの累積差分をレビューした後にのみ承認refを設定する。squash統合でもtreeが一致すれば有効、無関係な差分が混入すれば停止。Rules/インデックスの変更が必要なリリース、権限・認証・課金変更はこの経路で公開しない。承認refは自動更新しない。既存の専用WIFとHostingのみの権限を維持する。公開成功のログを確認してから基準を公開済みSHAに進め、承認refを削除または次のレビュー済みtreeへ変更する。パス判定やtree一致は内容の安全性を証明しない。GitHub main/refの更新権限を信頼する設計。停止は基準refの削除。CI・初回機能公開・実機は検証後に記録する。

## Hosting自動公開の保護範囲拡充（#562）
状態：2026-12-18に独立レビューとCI成功を確認し、main `868ddffb` へ統合。公開済み基準 `fbfe7289` からのHosting限定公開・main CIの確認は別工程。

- exact tree承認があっても、既存保護パスに加え全`.github`配下、`scripts`配下、既知の保存/スキーマ/接続モジュール、認証・権限・移行関連名（`auth`/`oauth`/`session`/`token`/`credential`/`login`等で始まる要素、`*-schema`/`*-migration`名を含む）、`.env*`、`test-config*`、依存設定（npmrc・shrinkwrap・Git属性/サブモジュール・Yarn/pnpm/Bun設定とlockfile、別階層の`package.json`/`package-lock.json`）、Firebase・Rules・Vite設定名の変更は自動公開不可とする。ルート`package.json`/`package-lock.json`の既存exact blob例外、CSS限定・基準祖先・exact tree確認は変更しない。
- 名称/パス判定は最低限の機械判定であり、未知のコードの安全性を保証しない。ゲートは現行checkoutから動くため、判定自体を削除する変更をこの自己検査だけで防げるとは主張しない。workflow/ゲート変更の独立承認と、累積差分のレビューを必須とする。
- 検証：架空gitで、承認tree一致でも保護対象の変更・追加・削除・改名を拒否し、通常UI/CSSの既存経路と承認後の混入停止が維持されることを否定試験で確認する。実際のref・Workflow・権限・公開設定・Rules・本番データは変更しない。
- 未採用の別案：承認履歴の分岐対策として、旧承認refと独立レビュー済みheadを親に持ち、そのheadのtreeを正確に保持する承認記録commitをfast-forwardで設定する案がある。架空git回帰では検証済みだが、承認者の本人性・レビュー証跡・同時更新の管理が別途必要なため、実際のref更新手順への採用は保留する。

## 連絡帳の本番Rules照合（読み取り専用、候補）
- #540公開の前に、現行本番の既定Firestore Rulesと追加前の固定コミット 5add92e3094c3fd399857244ac2dc9a33a376c4c を照合する。公開後は現行mainのfirestore.rules（HEAD）と照合する。
- Firebase Rules REST APIのreleases.get / rulesets.getだけを使用し、対象projectを固定。既定releaseの旧形式/明示形式が両方あれば一致を要求する。取得前後のrelease確認、単一firestore.rulesファイル、UTF-8全文一致を要求。空白や改行を勝手に正規化しない。結果は一致可否・SHA256・Ruleset IDのみ、アクセストークンや本文は出さない。
- 認証済みで既存の読み取り権限があるCloud Shell等、対象リポジトリと固定コミットが取得済みの環境から実行する。シェルのxtraceは無効のまま。認証の追加・IAM変更・課金・データ変更を行わない。

```sh
node --test scripts/check-notebook-rules.test.mjs
gcloud auth print-access-token | node scripts/check-notebook-rules.mjs --before
```

- match:true（終了0）かつ取得時点の一致を確認した場合だけ、別途レビュー・正式CI・既存の公開手続きへ進む。不一致（終了2）・権限/通信/形式の失敗（終了1）は停止。公開直前に再照合し、公開後は --after で確認する。照合と公開の間の競合を完全には排除しない。旧Rules本文とRuleset IDは管理者が保管し、必要なら旧Rulesを再適用、投稿は削除しない。照合ツール自体は公開しない。
- 公式API: https://firebase.google.com/docs/reference/rules/rest/v1/projects.releases/get 、https://firebase.google.com/docs/reference/rules/rest/v1/projects.rulesets/get 。本番API実行は未実施。現在のコネクタからは実行できないため、既存の認証済み環境での照合結果が必要。追加権限で回避しない。

- 2026-12-18 再同期時：固定した比較元のRules blobが最新mainおよび #540の候補headのRules blobとそれぞれ完全一致することを確認した。これはGit上の一致であり本番Rulesの一致とは区別する。

- 既存の main 限定手動workflow「Firebase production (manual)」に読み取り専用の `notebook_rules_check` 入力を追加する（候補）。`before` / `after` のときは project_number を空欄、deploy/hosting_only を両方falseとする。混在入力や別projectは認証前に拒否する。既存WIFサービスアカウント・権限・公開ステップを維持し、gcloudの既存認証による短命トークンを標準入力で照合ツールへ渡す。Rules読み取りに失敗した場合は権限を増やさず停止。通常の公開経路は `none`（既定）を使用する。実際のworkflowからのAPI読取は未確認。

## 連絡帳公開前のFirestoreインデックス読み取り専用照合
- `notebook_rules_check=indexes` は既存main限定WIFで、deploy/hosting_only=false・project_number空欄のときだけ実行する。追加IAMなし。固定`shinseikatsu-a8922/(default)` の管理APIへのGETのみで、ドキュメント取得・変更・デプロイを行わない。
- 全ページの複合・明示除外・TTL・管理操作とデータベース既定index設定を照合。複合0、recordsの5つの明示空除外のみ、TTL0、進行中操作0、既定昇順/降順/配列のcollection scopeのみを要求。一覧に明示されたDB全体の既定フィールドを再利用し、一覧にない場合だけ専用GETで取得（欠落を既定値と推定しない）。未知の結果・権限不足・不完全取得・状態不一致は停止し、件数・一致可否または固定段階名とHTTPステータス等の安全な診断のみを出力。応答本文やトークンはログ出力しない。collectionGroups/- の一覧のみ既定pageSizeで取得。HTTP 400の場合に限り同じ既存WIFのgcloudによる全DB読み取り専用一覧（indexes composite list / indexes fields list / fields ttls list）を代替として使用。固定project・database・JSON形式・設定件数上限10001に達しない完全応答のみを受理し、同一条件で照合する。401/403その他の失敗は代替せず停止。gcloud標準エラーや生の一覧は出力しない。代替利用の有無は件数とともに出力。既定フィールドの一覧仕様：https://docs.cloud.google.com/sdk/gcloud/reference/firestore/indexes/fields/list 。公式REST仕様：https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases.collectionGroups.fields/list 、https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases.collectionGroups.indexes/list 、https://docs.cloud.google.com/firestore/docs/reference/rest/v1/projects.databases.operations/list 。
- `node --test scripts/check-notebook-indexes.test.mjs scripts/check-notebook-rules.test.mjs` で架空レスポンスと入力ガードを検証する。実行時の権限・デフォルト設定の実際の応答形式は実地照合まで未検証。match:trueはその瞬間の定義と確認済み状態の一致であり、CLIのno-op保証、将来の競合防止、復旧経路の確定、Rules公開承認の代替ではない。#383の公開直前/事後照合・復旧条件を維持。

## 連絡帳の復旧証拠の読み取り専用照合（#383、#585の補助）
- `notebook_rules_check=recovery` は既存main限定WIFで、deploy/hosting_only=false・project_number空欄のときのみ行う。プロジェクトを固定し、公開中の旧Rules本文と不変Ruleset IDを照合し、2種類の既定release名の片方だけが存在すること、更新時刻を含む再GETの一致を要求する。旧Rules本文やcredentialはログに出さない。既に存在するRulesetのGET以外にRules APIへの操作なし。
- Resource Managerの [projects.testIamPermissions](https://docs.cloud.google.com/resource-manager/reference/rest/v3/projects/testIamPermissions) に固定4権限（release get/update、ruleset get/create）を照会する。HTTP POSTだが権限の読み取り照会であり、IAM付与、Policy書換え、Ruleset作成、release更新は一切行わない。既存OAuthスコープが不足、API未有効、拒否、未知応答、部分一致なら停止し、自動有効化や権限追加をしない。本文不一致時は権限照会も行わない。
- 成功は一時点の旧版・既存権限の証拠に限る。個別release更新の成功、並行変更の原子的防止、復旧実行成功を保証しない。出力のwriteAuthorizedは常にfalse。実行器追加・#540本番公開は別判断であり、本modeの成功で#383の残ゲートを外さない。インデックスの直前/事後照合も別途維持。

## ToDo期限当日のWeb Push通知（FCM、無料枠）
期限（固定期限、なければ確定入居日＋相対日数）が当日の未完了ToDoを、本人ごとに1回だけ通知する。Cloud Functions・Blaze・カード登録は使わない。送信はGitHub Actions `todo-push.yml`（07:00 JSTと3時間おき22:00 JSTまで、遅延あり）が鍵なしWIFで実行し、通知済みclaim（`pushNotificationLog`）で重複を防ぐ。購読情報（`pushDevices`）はRulesで本人だけ読み書きでき、相手のトークンは見えない。未設定でもアプリは通常どおり動く（設定画面に「通知の設定がまだ完了していません」と出る）。

初回設定（管理者の本人操作）:
1. Firebase Console → プロジェクトの設定 → Cloud Messaging → Web configuration → Web Push certificates → Generate Key Pair。表示された公開鍵をコピーする（秘密鍵はFirebase側に保持され、こちらで扱わない）。
2. GitHub → tyr-ui/newlife-app → Settings → Secrets and variables → Actions → Variables に `FIREBASE_VAPID_PUBLIC_KEY` として公開鍵を登録する（公開情報なのでSecretではなくVariable。リポジトリには置かない）。
3. Cloud Shellで `scripts/setup-todo-push-wif.sh` を実行し、表示を確認して SETUP と入力する。専用サービスアカウント `github-todo-push` と、このworkflowのmain実行だけに限定したWIF、カスタムロール（FCM送信＋Firestoreエンティティの取得・一覧・作成・削除）を作る。秘密鍵は発行しない。請求が有効・不明なら中止する。
4. 本番公開は既存の手動workflow「Firebase production (manual)」をmainで実行し、deploy=true、hosting_only=false、notebook_rules_check=none（RulesとHostingの両方を公開する。hosting_onlyでは購読保存がRulesで拒否される）。
5. 2人とも、ホーム画面に追加したアプリを開き、設定 → ToDoの通知 →「通知を許可」を押す（iOSはホーム画面のアプリ内でのタップでのみ許可画面が出る）。
6. 動作確認は Actions → ToDo due-date push → Run workflow で dry_run=true（件数のみ表示、送信なし）。実送信は期限当日のToDoがある状態で dry_run=false、または翌朝7時の定期実行で確認する。

停止したい場合は、Actionsで `todo-push.yml` を無効化するか、Google Cloud IAMで `github-todo-push` プールのプロバイダを無効化する。各端末では設定画面の「この端末の通知を止める」で購読を削除できる。実機（iPhone）での受信は未検証。
