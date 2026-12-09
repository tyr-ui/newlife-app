# 固定費連携：同一origin Google再認証候補（2026-12-09）
実機でポップアップ経路が45秒でタイムアウト。Firebaseの別プロジェクト・別originでの認証が成立しないため、新生活の既存同一originリダイレクトを使う候補へ変更する。根因はブラウザ実機未調査のため断定しない。
- 新生活のログイン済み利用者に明示操作でGoogle再認証。sessionStorageには期限10分のUID付き意図のみ、トークンは記録しない。帰着時に再認証結果・本人・verifiedを確認し、GoogleプロバイダのIDトークン（新生活Firebase IDトークンではない）だけをメモリ内で一度家計簿のFirebase認証に交換。2分で使用不可。家計簿の既存member検査・同一メール確認・Rules・メモリセッション・閲覧限定を保持。
- 新生活OAuth Web client IDの家計簿Google provider external client ID safelistが必要な場合、管理者が自身のプロジェクトの正確なIDだけを確認・許可。クライアントシークレットは共有しない。既存ログイン設定やルールを置換しない。設定変更は未実施・承認待ち。
- 公式: https://firebase.google.com/docs/auth/web/redirect-best-practices ; https://firebase.google.com/docs/auth/web/google-signin ; https://support.google.com/firebase/answer/6401008
- 受入: 新生活通常ログイン/ログアウト回帰、誤UID・期限切れ・意図なし・再利用拒否、iPhone Safari/ホーム画面、家計簿の本人・未承認拒否、月年払い取得。認証設定変更と本番公開の承認、実機試験まではdraftのまま。データ書込・追加課金なし。

## 2026-12-09 接続確認と編集有効化候補
#296 は main 8e9e0f33、PR・統合後CI成功、手動Hosting限定公開 48297615785 成功。利用者から外部OAuthクライアント許可設定追加と新認証方式での実機接続成功の報告あり（設定の直接確認、相手側の実機は未確認）。
編集モードへの変更を準備する。既存の二人の実機確認条件を満たすまでdraft・未公開とする。Firestore Rules・本番データ・認証設定・GASは変更しない。新規登録と編集は明示確認後のトランザクションのみ。旧確定費の対応付けは名称・金額・周期の一意一致候補を本人が確認し、元記録は保持する。自動移行・削除・合算なし。
有効化後の実機確認は日常利用で意図して行う登録・編集を家計簿と新生活の両方から照合する。実データへの無断の試験書込は行わない。相手側の閲覧確認、PR CI、main CI、Hosting公開SHAの一致を確認する。異常時はread-onlyに戻すPR・CI・Hosting公開で復旧（既存固定費は巻き戻さない）。
