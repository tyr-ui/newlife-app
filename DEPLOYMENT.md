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

## Hosting自動公開の保護範囲拡充候補（2026-12-17）
- exact tree承認があっても既存保護パスに加え全.github配下、scripts配下、既知の保存/スキーマ、認証・権限・移行関連名、Firebase・Rules・Vite設定名の変更は自動公開不可とする。依存の既存exact blob例外は変更しない。CSS限定・基準祖先・exact tree確認を維持。名称/パスは最低限の機械判定であり、未知のコードの安全性を保証しない。独立レビューと累積差分の確認は必要。
- 架空gitリポジトリで承認tree一致でも保護変更・追加・削除・改名を拒否、通常UIとCSSの既存経路維持、承認後の混入停止を検証する。ゲート自身も保護対象のため本候補は通常UIと分け、手動の安全性レビュー・別途承認後に統合する。実際のref・Workflow・権限・公開設定・Rules・本番データは変更しない。新CI未確認。

- 追加監査：共用固定費の接続モジュールはFirebase再認証とrunTransaction、編集ストアは取引書込を行う。接続/モード/redirect intent/読書きストア、model/snapshot decoder、連絡帳の候補ストア/アーカイブ/Rules断片も明示保護に追加し、各パスをexact承認付きの否定試験に含める。新規名称・実行時の挙動は独立レビューで補う。ゲートは現行checkoutから動くため、意図的に判定自体を削除した変更をこの自己検査だけで防げるとは主張しない。workflow/ゲート変更の独立承認を必須とする。

- 承認履歴の分岐対策候補：旧承認refと独立レビュー済みheadを親に持ち、そのheadのtreeを正確に保持する承認記録commitをfast-forwardで設定する案。実際のgateを呼ぶ架空git回帰でsquash後の分岐、古いexpected ref拒否、exact tree一致時の許可、未レビュー混入とRules変更の拒否を検証する。承認者の本人性・レビュー証跡・同時更新の管理は別途必要。実際のref更新手順の採用はMuseレビューとCI成功まで保留、ゲート条件やworkflow/権限に変更なし。

- 依存設定の追加監査：階層を問わず npmrc、shrinkwrap、Git属性・サブモジュール設定、Yarn/pnpm/Bun設定・lockfile、および別階層のpackage.json/package-lock.jsonを保護する。ルートpackage/lockの既存exact blob例外は維持。実gateを用いた架空gitの5操作×13パスと通常UI/CSS対照を追加。最新mainへの同期・正式CI・独立レビュー・公開は未完。
