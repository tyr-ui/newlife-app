# 新生活ノート

2人で使う引っ越し準備のPWAです。買い物と所有品、手続き、採寸、配送、確認事項、連絡先、ネット・防犯、間取り、生活情報を共有します。

## 管理者の初回セットアップ

初回の公開と共有権限の登録は、利用者の確認を得てから実施してください。

1. Firebase Consoleで**新生活ノート専用**のプロジェクトを作成し、プランが **Spark** であることを確認します。Firestore Database の標準エディションでデフォルトのデータベースを作成し、本番モードで開始します。[Firebase Console](https://console.firebase.google.com/)
2. 同じ専用プロジェクトの **Authentication → Sign-in method** で Google を有効にします。サポートメールを選択し、**Settings → Authorized domains** に実際に開く Hosting のホスト名（例 `新生活用のプロジェクトID.web.app`）があることを確認します。Google Cloud Console の OAuth 2.0 クライアントで、そのホストの `https://ホスト名/__/auth/handler` が承認済みのリダイレクト URI に含まれていることも確認します。[リダイレクト認証の設定](https://firebase.google.com/docs/auth/web/redirect-best-practices#option1)
3. **プロジェクトの設定 → マイアプリ** でウェブアプリを登録し、`.env.example` を `.env.local` にコピーします。SDK 構成の `apiKey`・`projectId`・`appId` を対応する項目に入力します。`VITE_FIREBASE_AUTH_DOMAIN` には手順2で確認した **アプリを開くホスト名** を入力します。両者を同じオリジンに揃えてください。
4. Node.js 22.12 以上の入った端末でこのリポジトリを開き、次のコマンドを実行します。プロジェクトIDは手順1で作成したものに置き換え、事前に Hosting のサイトIDを確認してください。以下はデフォルトサイト（サイトID＝プロジェクトID）の場合です。

   ```sh
   npm ci
   npm exec -- firebase login
   export NEWLIFE_PROJECT_ID='ここを専用プロジェクトIDに置き換える'
   npm exec -- firebase hosting:sites:list --project "$NEWLIFE_PROJECT_ID"
   ```

   Firebase Consoleと一覧で対象が新生活ノート専用だと確認できたら公開します。

   ```sh
   test -n "$NEWLIFE_PROJECT_ID" &&
     test "$NEWLIFE_PROJECT_ID" != futarikakeibo-f281b &&
     grep -Fxq -- "VITE_FIREBASE_PROJECT_ID=$NEWLIFE_PROJECT_ID" .env.local &&
     npm run build &&
     npm exec -- firebase target:apply hosting newlife "$NEWLIFE_PROJECT_ID" --project "$NEWLIFE_PROJECT_ID" &&
     npm exec -- firebase deploy --config firebase.production.example.json --project "$NEWLIFE_PROJECT_ID" --only firestore:rules,firestore:indexes &&
     npm exec -- firebase deploy --config firebase.production.example.json --project "$NEWLIFE_PROJECT_ID" --only hosting:newlife
   ```

5. 2人とも公開URLをSafariで開いてGoogleログインし、アクセス案内の **管理者に伝える登録用UID** を開きます。管理者は専用プロジェクトの **Authentication → Users** で2人のUIDを確認します。
6. 専用プロジェクトの **Firestore Database → データ** にコレクション `newlifeGroups`、ドキュメントID `shared` を作り、`memberUids` を **array** 型で追加します。中身を2人分のUID（それぞれ **string** 型）に設定して保存してください。2人ともアプリで **アクセスを再確認** を押します。
7. 架空データで下の実機チェックを済ませます。旧版を移行する場合は、2人のうち1人が **その他 → 設定・バックアップ → 取り込むJSONを選ぶ** から手元の非公開 v1 JSON を選びます。プレビューの件数と置き換え対象を確認して **共有ノートに取り込む** を押してください。買い物74・手続き48・採寸36・配送12・確認事項21・連絡先15・ネット／防犯16・生活情報41が元ファイルの想定件数です。間取りとホームの予算も確認してください。

## iPhoneで始める

1. Safariで設定済みの正規の公開URLを開き、**Googleでログイン** を押します。
2. Safariの共有メニューから **ホーム画面に追加 → 追加** を押します。アイコンから開いて認証を求められたら、同じGoogleアカウントでログインします。
3. 保存前に画面上部の **同期済み** を確認してください。オフラインの間は、開いていた画面で同期済みの内容を閲覧できます。編集の保存は再接続後に行えます。初回表示やアプリの再起動後は通信が必要です。
4. **その他 → 設定・バックアップ** から、削除した項目の復元、非公開JSONの保存、ログアウトができます。

### 実機チェック（初回公開後に記録）

| 操作 | 確認すること | 結果 |
| --- | --- | --- |
| Safariの通常タブ | Google認証後にノートが開き、タブを開き直しても認証が保持される | 未実施 |
| Safariのプライベートタブ | 閉じて開き直し、同じアカウントで再認証すると共有データが復元する。保存領域が制限される場合は案内が出る | 未実施 |
| ホーム画面のアイコン | アイコンから起動して認証でき、画面下部と入力フォームを操作できる | 未実施 |
| 2台のiPhone | 架空の品目を追加・編集して相手に反映する。同じ品目の編集が競合したら下書きを保持し、通知を出す | 未実施 |
| 機内モードと再接続 | 画面に同期状態が出る。オフラインでは保存操作が無効になり、再接続後に保存できる | 未実施 |
| アクセス権とログアウト | 未承認アカウントで共有内容は表示されず、ログアウト後はログイン画面に戻る | 未実施 |

## 開発・検証

Node.js 22.12 以上、Java 21 以上を使用します。自動テストのプロジェクトIDは `demo-newlife` で、テストデータはすべて架空です。

```sh
npm ci
npm exec -- playwright install chromium
npm test
npm run test:rules
npm run test:ui
npm run build
npm audit --omit=dev --audit-level=moderate
```

本番構成・旧家計簿の統合条件・バックアップ仕様は設計文書を参照してください。[設計と統合手順](docs/ARCHITECTURE.md) · [今後の家計簿連携](docs/ROADMAP.md)

### スクリーンショット取り込み

買い物・連絡先の編集で「スクリーンショットから読み取る」を展開。端末内認識結果を確認し、編集欄へ取り込んでから保存します。画像は共有先へ送信しません。認識用資材は `npm run prepare:ocr` で取得し、`npm run build` でも準備されます。初回認識には同一配信元からの資材ダウンロードと端末の処理時間が必要です。価格.comのリンクは商品名・型番による検索です。登録済みの個別商品URLは変更しません。

### 購入候補の総額比較（2026-12-03）
商品代・送料・手数料・値引きがすべて確定した候補だけで最安と差額を表示します。同額最安は同じ扱いとし、未確定項目のある候補は別扱いにします。0円は確定値です。ポイントは現金支払額から控除せず、従来どおり別表示します。価格の自動取得・推奨候補の自動変更・仮予算/実額の変更は行いません。単体試験追加。CI・実機未確認。


## 生活系3アプリの開発状況（読み取り専用）
既にNode.jsとGitHub CLI（gh）が利用できる環境で、リポジトリ直下から `node scripts/development-status.mjs > status.json` を実行すると、3アプリのmain SHA・未完了PR・main CI・Hostingジョブの結果をJSONで確認できます。次回は `node scripts/development-status.mjs --previous status.json > status-next.json` とすると、同じmain/CI attemptで成功済みのHostingジョブ詳細を再利用します。出力先は前回ファイルと別にしてください。未取得はnull・errorsとして明記。認証情報・本番データ・リポジトリの書込・マージ・公開操作は行いません。GitHub CLIの既存認証でGETのみを利用し、未認証・権限不足はエラー扱いです。認証の追加や有料サービス導入を要求しません。キャッシュ済み情報は `hostingEvidence: previous-report`、当回のジョブ確認は `jobs` と区別します。公開成功ジョブは現在の公開サイトの実機確認や承認の代替ではありません。前回JSONは自分で取得した信頼できるもののみ使用し、公開・コミットは不要です。単体試験は `node --test scripts/development-status.test.mjs`、ネットワーク不要の未完了PRがないfixtureで初回12取得・同一成功attemptの再確認9取得を検証します。実運用のトークン・時間は未計測。

開発状況取得の拡張：前回からmain SHAが変化したリポジトリだけ比較APIを取得し、変更コミット数・比較状態・最大20件の変更ファイルを表示します。未完了のmain向け非draft PRがある場合のみ、リポジトリごとに直近100件のPR CIを1回取得し、PR番号・head SHA・base SHA・対象ワークフローが一致する結果を表示します。見つからない結果はnull、上限到達や取得失敗は明記。最新PRのマージ可否を保証する情報ではありません。変更なし・未完了PRなしの場合は従来の取得回数を維持。実際のGH CLI全体実行は未検証。


### 画像からまとめて登録：保存後の画面終了（2026-12-04）
登録成功後に未登録候補・未分類文字・未使用金額・未処理の追加入力がなければ自動で閉じ、元の画面に登録件数を表示する。実際の未登録内容があれば保持し、通常の閉じる操作の破棄確認を維持。候補がすべて保存済みなら「残りの未登録内容を破棄して終了」で明示的に終了でき、二重確認はしない。明示的に使用して保存した単独金額行は未登録から除外し、不明な文字や他の金額は残す。保存失敗時は候補を保持。個別編集の保存終了・同期・保存形式・認証・課金は変更しない。既存ブラウザ試験を更新し、保存後の自動終了と残件保護を検証。CI・iPhone実機未確認。


## CI内の検証ビルド再利用（2026-12-04）
CIの `npm run test:ui` は従来どおりビルド・OCR準備から実行するため、先行する重複した `npm run build` だけを省く。package.jsonは公開済み版と完全一致に戻し、公開ゲートを変更しない。ローカルの操作は変更しない。OCR準備、Rules、ブラウザ試験、監査、公開専用ジョブでの再ビルド・承認ゲートを維持する。CI内の検証ビルド呼出しは2回から1回になる。時間はCIの実測で比較し、未計測の削減率は断定しない。共通の開発・検証手順は [docs/DEVELOPMENT_WORKFLOW.md](docs/DEVELOPMENT_WORKFLOW.md) を参照。

#130のmain CIは成功したが、package.jsonの変更によりHostingゲートが公開を停止した。アプリ本体は変更されていない。今回の修正は既存ゲートを維持したままpackage.jsonを公開済み版へ戻し、全ブラウザ試験内のビルドを1回実行する。公開済み基準は実際の公開成功後にのみ更新する。


## OCR：登録後に残った金額・文字の置換保護（2026-12-04）
登録済み候補がなくても、未分類文字または未使用の追加読取金額があれば、読取対象変更・認識文字の置換・再抽出時に既存の破棄確認を表示する。取消時は残りの入力を保持。明示承認後は従来の置換処理を行う。未解析の文字入力中は追加警告を発生させない。保存後の自動終了・明示的終了は維持。既存E2Eを拡張。実機未確認。


## 検証ジョブの時間上限（2026-12-04）
PR #132の実行 #47263490030でPlaywright準備が15分以上継続し、実行中のログは取得できなかったため原因は未確定。検証ジョブに20分、Playwright準備に8分の上限を追加し、停止した検証の長時間消費を抑える。全検証と公開専用ジョブ、承認ゲートは維持。時間上限到達は成功と扱わず、原因確認後に再実行する。性能短縮の実測は未確認。

再検証 #47265643838 はPlaywright準備の8分上限に到達。ログでubuntu-latestがUbuntu 26.04を使用し、aptのフォント等の取得に数分ずつ要していたことを確認した。旧実行 #47263490030 は長時間後に成功した。依存取得の遅延対策として、献立の検証および既存公開ジョブと同じubuntu-24.04へ検証ランナーを固定する。OSが遅延の唯一の原因とは断定せず、全検証を再実行して確認する。時間上限・テスト・公開条件は維持。
