# 設計とFirebase構成

## アプリ

- Vite、React、Firebase公式 Web SDK で作る静的PWAです。Firebase Hosting、Authentication（Google）、標準 Firestore の無料枠を前提とします。画像は容量を制限してFirestoreに保存します。[Firestore の使用量と上限](https://firebase.google.com/docs/firestore/quotas) · [Firebase Hosting の無料枠](https://firebase.google.com/docs/hosting/usage-quotas-pricing)
- `src/schema.js` と `src/model.js` が入力・取込・予算計算を扱います。`src/firebase.js` が認証を初期化し、`src/store.js` が監視とトランザクションを担当します。
- 同じ Firebase Hosting オリジンを `authDomain` に設定し、通常はリダイレクト認証を使います。セッションストレージにアクセスできない場合はポップアップを使います。認証の永続化は IndexedDB、ローカル、セッション、メモリの順に利用可能な方式を使います。プライベートタブや機種変更では再認証で復元します。Googleにはアプリログイン用の標準スコープを使用します。[リダイレクト認証](https://firebase.google.com/docs/auth/web/redirect-best-practices) · [認証状態の永続化](https://firebase.google.com/docs/auth/web/auth-state-persistence)
- Firestoreキャッシュはメモリのみです。初回はサーバーが許可した同期を待ちます。開いた状態で切断した時は最後の同期内容を読み取り専用で表示します。Service Workerは自サイトの固定パスの公開HTML・JS・CSS・アイコンだけを保存し、認証ハンドラー、クエリ付きURL、Firebase API、バックアップJSONを処理対象から外します。
- 共有データはブラウザでの操作を起点に読み書きします。Firestore の利用状況は専用プロジェクトの Firebase Console で確認できます。間取りは表示時だけ別途購読することで、日々の一覧同期に画像を含めません。

## Firestore

| パス | 内容 |
| --- | --- |
| `newlifeGroups/shared` | プロジェクト管理者が設定する固定の `memberUids` 配列。ルールは異なる2つの文字列とGoogle認証を要求 |
| `newlifeGroups/shared/records/meta` | ノート名、入居日、確定フラグ、タイムゾーン、v1の追加情報 |
| `newlifeGroups/shared/records/floorplan` | PNG・JPEG・WebPのデータURL。450 KiB・1,600万画素まで |
| `newlifeGroups/shared/records/{分類}~{符号化ID}` | 分類ごとの項目。JSON内の原IDと未知のフィールドを保持 |

項目の改訂番号・最終更新UID・Firestoreサーバー時刻を保存します。クライアントは編集中の改訂番号を持ち、保存時にトランザクションで比較します。競合した際は編集フォームが保持され、最新項目を開き直せます。削除・復元は `deleted` を切り替える編集です。ルールは管理用ドキュメント、メンバーの追加、ハードデリート、他のパスへのクライアント書き込みを許可しません。

項目の内容は上限付きのJSON文字列で保存します。この形式で旧データの未知キーやネストした候補を保持できます。Firestoreルールはアクセス、文書の外枠、最大文字数、監査フィールドを検証します。JSON内部の種類別の型・UTF-8バイト上限と画像形式・寸法はアプリで検証します。JSONなど検索に使わないフィールドの単一フィールド索引は専用プロジェクトで無効にします。

## 入居日・集計・バックアップ

- 入居日の確定後、手続き・配送の相対期限から日付を算出します。固定日が設定されている場合は固定日を使用します。日付の基準は設定したタイムゾーンで、初期値は日本時間です。
- `estimatedPrice` と `actualPrice` は、旧v1も含めて税込・税別の区別を持たない**品目全体の円額**として読みます。数量で再乗算しません。支出見込みは実額と実額未入力分の仮予算の和です。既に持っている品目は原則除外し、旧v1の注文・受取・購入済みの状態と、新設の「今回の購入に含める」を優先します。見送りは除外します。旧v1の0円は未入力として扱い、画面から実額0円を保存した場合は0円の支出として計上します。旧版の実データと旧計算結果の照合は初回移行時に行います。
- v2の出力にはv1互換の `data`（全8分類、メタデータ、間取り、追加フィールド）と `trash` を含めます。監査時刻とメンバー設定は環境ごとに管理されます。バックアップは端末のファイルとして保存します。
- 取り込みはファイル1つあたり最大5 MB、450文書です。同じ分類・IDの項目を置き換え、存在しないIDを追加します。ファイルに含まれない既存項目は保持されます。1ファイル分を一括保存し、確認画面を開いてから対象が更新されていた場合は取り込み全体を中止します。大きなバックアップは複数ファイルに分けて出力します。復元時は全ファイルを順番に取り込んでください。現在の内容への混在を避けたい場合は、空のノートを用意して復元してください。

## FutariKakeiboとの統合案

現在の本番Firestoreのルール、家計簿のデータパス、認証のプロバイダ・承認済みドメイン、Hostingのサイトと予約パス、既存の索引・利用量は未取得です。現時点のセットアップ先は新生活ノート専用のSparkプロジェクトです。専用構成のアプリは既存家計簿のプロジェクトID `futarikakeibo-f281b` での起動を拒否します。

将来、同じFirebaseプロジェクトで運用する場合は、承認を得てから次を行います。

1. 現行のデータパス、Rules、Hosting、認証、索引と利用量を読み取りで確認し、ルールと構成の復旧用コピーを非公開で保管します。
2. `newlifeGroups/shared` が未使用であることと、既存のルールの再帰ワイルドカード、コレクショングループルールが新生活パスに一致しないことを確認します。Firestoreでは複数の `match` のいずれかで許可されるとアクセスできます。広いルールがある場合は、既存の家計簿の許可を維持できる具体的なパスへ絞れるか検討します。既存Rulesに本リポジトリの `firestore.rules` の内部の新生活用関数と `match` を統合した候補を作り、同じく `records` を使う既存索引への影響も調べます。[Firestore の重複する match](https://firebase.google.com/docs/firestore/security/rules-structure#overlapping_match_statements)
3. 実際の統合候補をFirestore Emulatorに読み込みます。既存家計簿の認可回帰と、新生活の未認証・未承認・承認済み2人・権限昇格・両方向の越境をテストします。`tests/rules.test.js` の家計簿パスは架空で、全パス許可が残っていると制限を上書きするケースも検証します。
4. 認証UID、承認済みドメイン、OAuth URIの影響を確認し、専用 Hosting サイトを第一候補とします。別サイトを採用する前に同一オリジン認証と無料枠を確認します。既存サイト内のパスを採用するには、Service Workerスコープ、既存ルーティング、Hosting設定の統合を改めて設計します。
5. 検証結果と差分について利用者の承認を得ます。統合には起動時のプロジェクト制限の変更も含めて別PRにします。

## 検証範囲

架空データでのモデルテスト、Firestore Emulatorの認可・移行・競合、iPhone相当の画面幅でのChromiumテスト、Service Workerの保存対象を確認します。実機Safari・Googleの本番OAuth・Firebase Hostingの本番ヘッダー・非公開の旧版JSONによる移行は初回セットアップ後に記録します。[実機チェック表](../README.md#実機チェック初回公開後に記録)
