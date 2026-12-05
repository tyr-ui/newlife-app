# OCR比較結果の再利用

Issue #65 の比較は同じ画像と正解を使う。既存の合成画像比較ログから、OCRを再実行せずに件数、候補・関連付け、p50/p95（nearest-rank）、初期化時間、取得可能ならHTTP応答本体サイズを集計できる。

```sh
gh run view 47110691469 --log > /tmp/ocr-benchmark.log
node scripts/summarize-ocr-benchmark.mjs /tmp/ocr-benchmark.log
```

認証済みgh CLIがある場合の例。集計スクリプト自身はネットワーク通信・OCR・AI呼び出し・本番アクセスを行わない。1回の合成画像ベンチマークのログまたはaggregate JSONを入力する。複数の集計行、重複ID、異なる完了済み画像集合は拒否する。失敗・未完了は完了と区別し、終了コード1を返す。欠けた通信量・時間はnullであり0ではない。

既存ログ 47110691469 の20枚では名称19/20,20/20,20/20、金額候補20/20（全方式）、位置関連付け0/10,10/10,10/10、不要候補10,0,0（Tesseract, PP-OCRv5, PP-OCRv6順）。p50 449/756/1214ms、p95 1019/2428/3969ms。過去のCI・合成画像であり現在のアプリ実測ではない。Paddleの初期化は別計測、Tesseractは各画像の処理に含む。応答本体サイズは実機の通信量・課金額ではない。

比較は画像集合・エンジンバージョン・実行環境・資材・前処理・正解定義の同一性も別途確認する。ID一致だけで画像同一性を保証しない。商品名の検出、価格候補、位置関連付けは確定保存の正しさを保証しない。重大な誤確定ゼロと実機精度は別評価。実画像や個人情報を公開リポジトリに保存しない。既存ベンチマークは変更せず、必要なときのみ実行する。

## 現行標準OCRの再計測

同じ20枚の合成画像・評価コードを再利用する `--standard` モード。Paddle依存・ORT資材を取得せず、外部HTTP(S)を遮断し、標準OCRと現在の価格候補・位置関連付けを測定する。比較用PRでは標準のみ実行、手動ワークフローは `standard` / `paddle-worker` / `full` を選択できる。後二者は隔離ディレクトリで既存の固定依存ロックを使用。旧比較の合成画像定義は変更しない。

```sh
npm ci --ignore-scripts
npm run prepare:ocr
npm exec -- playwright install chromium
node scripts/benchmark-paddle-ocr.mjs /tmp/newlife-ocr-standard --standard
```

Noto Sans CJK JPが必要。CI実行環境と同一条件での比較を優先する。標準モードは既存の比較と同じ認識関数の直接呼び出しであり、UI全体の再試行・保存・iPhoneの処理時間は評価対象外。結果はCI完了後に確認する。
