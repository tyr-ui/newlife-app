// A deliberate inline action replaces the recurring native confirmation dialog.
export function AppUpdateNotice({safe,updating,error,onUpdate}){
 return <section className="app-update-note" aria-label="アプリの更新">
  <p>新しいバージョンがあります。</p>
  <p className="muted" id="app-update-help">{updating?'更新中です。':safe?'保存・同期が済んだ状態で更新します。':'編集を保存してホームに戻り、同期完了後に更新してください。'}</p>
  {error&&<p role="alert" id="app-update-error">{error}</p>}
  <button type="button" className="button secondary" disabled={!safe||updating} aria-describedby={'app-update-help'+(error?' app-update-error':'')} onClick={()=>void onUpdate()}>{updating?'更新中…':error?'更新を再試行':'今すぐ更新'}</button>
 </section>;
}
