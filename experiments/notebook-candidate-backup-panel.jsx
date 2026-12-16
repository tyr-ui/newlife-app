import {useEffect,useRef,useState} from 'react';
import {LIMITS,validateNotebookBackup} from './notebook-candidate-backup.js';
const COOLDOWN_MS=60_000;
const cooldownKey='notebook-trial-backup-cooldown';
function readDeadline(){try{const n=Number(sessionStorage.getItem(cooldownKey));return Number.isFinite(n)&&n>Date.now()?Math.min(n,Date.now()+COOLDOWN_MS):0}catch{return 0}}
function saveDeadline(value){try{sessionStorage.setItem(cooldownKey,String(value))}catch{/* In-memory lock still works. */}}
const source={projectId:'demo-newlife-notebook-ui',groupPath:'newlifeGroups/shared',namespace:'notebookTrial'};
const filename=value=>'newlife-notebook-trial-'+value.exportedAt.replace(/[:.]/g,'-')+'.json';
// Only imported by the isolated emulator harness. No automatic export, no uploads.
export function NotebookBackupPanel({store}){
 const [confirmed,setConfirmed]=useState(false),[saveConfirmed,setSaveConfirmed]=useState(false),[busy,setBusy]=useState(false),[cooling,setCooling]=useState(()=>readDeadline()>Date.now()),[ready,setReady]=useState(null),[lastCount,setLastCount]=useState(null),[error,setError]=useState('');
 const access=useRef('pending'),[accessState,setAccessState]=useState('pending');
 const lock=useRef(false),deadline=useRef(readDeadline()),timer=useRef(null),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;if(deadline.current>Date.now())timer.current=setTimeout(()=>setCooling(false),deadline.current-Date.now());return()=>{mounted.current=false;clearTimeout(timer.current)}},[]);
 useEffect(()=>store.watchAccess(state=>{access.current=state;setAccessState(state);if(state!=='confirmed'){setReady(null);setLastCount(null);setConfirmed(false);setSaveConfirmed(false);if(state==='denied')setError('連絡帳へのアクセス権がありません。')}}),[store]);
 async function start(){
  if(access.current!=='confirmed'||!confirmed||lock.current||Date.now()<deadline.current)return;
  lock.current=true;deadline.current=Date.now()+COOLDOWN_MS;saveDeadline(deadline.current);setBusy(true);setError('');setReady(null);setSaveConfirmed(false);setConfirmed(false);
  try{
   const json=await store.exportBackup(2),value=validateNotebookBackup(json,source);
   const count={topics:value.topics.length,messages:value.topics.reduce((n,t)=>n+t.messages.length,0)};
   if(mounted.current&&access.current==='confirmed'){setReady({json,name:filename(value),count,bytes:new TextEncoder().encode(json).length});setLastCount(count)}
  }catch{if(mounted.current)setError('バックアップを取得できませんでした。権限・通信・上限を確認してください。ファイルは作成していません。')}
  finally{
   lock.current=false;deadline.current=Date.now()+COOLDOWN_MS;saveDeadline(deadline.current);
   if(mounted.current){setBusy(false);setCooling(true);timer.current=setTimeout(()=>{if(mounted.current)setCooling(false)},COOLDOWN_MS)}
  }
 }
 async function download(){
  if(!ready||!saveConfirmed||busy||lock.current||access.current!=='confirmed')return;
  lock.current=true;setBusy(true);
  let url,anchor;
  try{
   await store.checkAccess();if(!mounted.current||access.current!=='confirmed')return;
   url=URL.createObjectURL(new Blob([ready.json],{type:'application/json;charset=utf-8'}));
   anchor=document.createElement('a');anchor.href=url;anchor.download=ready.name;document.body.append(anchor);anchor.click();
   setReady(null);setSaveConfirmed(false);setError('');
  }catch{setError('ファイルの保存を開始できませんでした。')}
  finally{lock.current=false;if(mounted.current)setBusy(false);anchor?.remove();if(url)setTimeout(()=>URL.revokeObjectURL(url),1000)}
 }
 return <section className="panel" aria-label="連絡帳のバックアップ試作">
  <h2>バックアップ（隔離試験）</h2>
  <p>全テーマと全投稿をサーバーから読み直します。画面に表示済みの履歴だけではありません。</p>
  <p>{lastCount?'前回取得：'+lastCount.topics+'テーマ・'+lastCount.messages+'投稿（現在の件数は未確認）':'現在の件数は未確認です。追加の件数調査は行いません。'}</p>
  <p>出力上限：{LIMITS.topics}テーマ・{LIMITS.messages.toLocaleString('ja-JP')}投稿・5MiB。取得対象の上限は5,400文書（上限超過確認のページを含む）。実際の課金対象読み取り数は空ページ・権限確認・索引などにより前後し、費用の上限ではありません。</p>
  <p>取得中の新着は同一時点の内容になる保証がありません。本文と投稿者IDを含む暗号化していないJSONです。形式v2は変更後の名称・本文、更新番号・更新日時・削除状態を保持します。削除済みの投稿も復元に備えて元の本文を含みます。過去の編集前本文の履歴は含みません。復元機能は未提供です。</p>
  <label><input type="checkbox" checked={confirmed} disabled={busy||cooling||accessState!=='confirmed'} onChange={e=>setConfirmed(e.target.checked)}/> 全件読み取りと保存内容を確認した</label>
  <button type="button" className="button primary" disabled={!confirmed||busy||cooling||accessState!=='confirmed'} onClick={start}>バックアップを取得</button>
  {busy&&<p role="status">取得中…</p>}
  {cooling&&<p role="status">同じタブでは連続取得防止のため最大60秒間は再取得できません。別タブ・端末を含む厳密な制限ではありません。</p>}
  {ready&&<div aria-label="バックアップ取得結果" role="group">
   <p>取得完了：{ready.count.topics}テーマ・{ready.count.messages}投稿（{ready.bytes.toLocaleString('ja-JP')}バイト）</p>
   <p>削除済みの投稿の本文も含まれます。保存先は自分で管理してください。共有フォルダ・第三者への送信には注意してください。</p>
   <label><input type="checkbox" checked={saveConfirmed} onChange={e=>setSaveConfirmed(e.target.checked)}/> 平文のファイルを端末に保存することを確認した</label>
   <button type="button" className="button primary" disabled={!saveConfirmed||busy||accessState!=='confirmed'} onClick={download}>JSONを保存</button>
   <button type="button" className="button secondary" onClick={()=>{setReady(null);setSaveConfirmed(false)}}>取得結果を破棄</button>
  </div>}
  {error&&<p className="alert" role="alert">{error}</p>}
 </section>
}
