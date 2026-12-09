# 固定費連携：同一origin Google再認証候補（2026-12-09）
実機でポップアップ経路が45秒でタイムアウト。Firebaseの別プロジェクト・別originでの認証が成立しないため、新生活の既存同一originリダイレクトを使う候補へ変更する。根因はブラウザ実機未調査のため断定しない。
- 新生活のログイン済み利用者に明示操作でGoogle再認証。sessionStorageには期限10分のUID付き意図のみ、トークンは記録しない。帰着時に再認証結果・本人・verifiedを確認し、GoogleプロバイダのIDトークン（新生活Firebase IDトークンではない）だけをメモリ内で一度家計簿のFirebase認証に交換。2分で使用不可。家計簿の既存member検査・同一メール確認・Rules・メモリセッション・閲覧限定を保持。
- 新生活OAuth Web client IDの家計簿Google provider external client ID safelistが必要な場合、管理者が自身のプロジェクトの正確なIDだけを確認・許可。クライアントシークレットは共有しない。既存ログイン設定やルールを置換しない。設定変更は未実施・承認待ち。
- 公式: https://firebase.google.com/docs/auth/web/redirect-best-practices ; https://firebase.google.com/docs/auth/web/google-signin ; https://support.google.com/firebase/answer/6401008
- 受入: 新生活通常ログイン/ログアウト回帰、誤UID・期限切れ・意図なし・再利用拒否、iPhone Safari/ホーム画面、家計簿の本人・未承認拒否、月年払い取得。認証設定変更と本番公開の承認、実機試験まではdraftのまま。データ書込・追加課金なし。
