import {useEffect,useId,useRef,useState} from 'react';
import {checkScreenshotImage,recognizeScreenshotImage,screenshotImageAccept} from './screenshot-ocr.js';
import {openPaddleSession,paddleEnabled} from './paddle-ocr-loader.js';
import {OcrEngineChoice} from './ocr-engine-choice.jsx';
import {parseScreenshot,extractPriceHints} from './screenshot-intake.js';

export function ScreenshotIntake({kind,apply,disabled,onPending,itemValues}){
  const [engine,setEngine]=useState('standard');
  const [numberMode,setNumberMode]=useState(false);
  const [numericRecognition,setNumericRecognition]=useState(false);
  const [raw,setRaw]=useState('');
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState('');
  const [appliedRaw,setAppliedRaw]=useState('');
  const [retryHints,setRetryHints]=useState([]);
  const [retryImage,setRetryImage]=useState(null);
  const [chosenPrice,setChosenPrice]=useState('');
  const [priceTarget,setPriceTarget]=useState('');
  const pendingText=Boolean(raw.trim()&&raw!==appliedRaw);
  const hasPriceSelection=chosenPrice!==''||priceTarget!=='';
  const pendingChoice=Boolean(raw.trim()&&raw===appliedRaw&&hasPriceSelection);
  useEffect(()=>{onPending?.(busy||pendingText||pendingChoice||Boolean(retryImage))},[busy,pendingText,pendingChoice,retryImage,onPending]);
  const [message,setMessage]=useState('');
  const [imageError,setImageError]=useState('');
  const imageErrorId=useId(),rawId=useId();
  const textInput=useRef(null);
  function focusText(){
    const field=textInput.current;
    if(!field)return;
    field.focus({preventScroll:true});
    field.scrollIntoView({block:'center'});
  }
  const running=useRef(null),resultHeading=useRef(null),revealResults=useRef(false),retryRaw=useRef(null);
  useEffect(()=>{if(!busy&&revealResults.current){revealResults.current=false;resultHeading.current?.scrollIntoView({block:'start'});}},[busy,raw]);
  useEffect(()=>()=>{running.current?.abort();running.current=null},[]);
  function countRecognized(value,justPrice=false){
    if(justPrice)return Number(Boolean(extractPriceHints(value,{priceOnly:true}).length)||parseScreenshot('items',value).price===0);
    const fields=parseScreenshot(kind,value);
    if(fields.requiresBulk)return 1;
    return Number(kind==='contacts'
      ? Boolean(fields.name||fields.phone||fields.hours||fields.category||fields.reference||fields.url||fields.notes)
      : Boolean(fields.product||fields.price!=null||extractPriceHints(value).length));
  }
  async function read(file){
    if(!file||disabled||running.current)return;
    // Reject unsupported files before asking to replace any pending input.
    try{checkScreenshotImage(file)}catch(error){setImageError(error.message);return}
    // The explicit retry may replace only the unedited result of that same image without a second prompt.
    const unchangedRetry=file===retryImage?.file&&retryRaw.current===raw;
    const confirmText=pendingText&&!unchangedRetry;
    if((confirmText||hasPriceSelection)&&!window.confirm(confirmText?'未反映の認識テキストを新しい画像の読み取り結果に置き換えますか？':'選んだ金額・反映先を取り消して、新しい画像を読み取りますか？'))return;
    if(!confirmText&&!hasPriceSelection&&retryImage&&file!==retryImage?.file&&!window.confirm('再試行待ちの画像を破棄して、新しい画像を読み取りますか？'))return;
    setImageError('');
    setRetryImage(null);
    if(file!==retryImage?.file)retryRaw.current=null;
    const controller=new AbortController();
    running.current=controller;
    setProgress('');setBusy(true);setMessage('');
    let session;
    // This checkbox applies to newly picked files, not an image already in retry.
    // Keep the selected engine adjustable for standard-mode retries.
    const justPrice=file===retryImage?.file?retryImage.justPrice:kind==='items'&&numberMode;
    try{
      let alternate=[];
      const report=message=>{if(running.current===controller&&!controller.signal.aborted)setProgress(message)};
      let text;
      if(!justPrice&&paddleEnabled&&engine==='paddle'){session=openPaddleSession();text=(await session.recognize(file,controller.signal,report)).text;}
      else text=await recognizeScreenshotImage(file,controller.signal,report,{
        priceOnly:justPrice,
        countCandidates:justPrice?undefined:countRecognized,
        needsPriceRetry:kind==='items'?value=>{const p=parseScreenshot(kind,value);return Boolean(p.product)&&p.price==null&&!extractPriceHints(value).length}:undefined,
        onRetry:(_,value)=>{if(value)alternate=extractPriceHints(value)}
      });
      if(running.current===controller&&!controller.signal.aborted){
        retryRaw.current=null;
        revealResults.current=true;setRaw(text);setNumericRecognition(justPrice);setRetryHints(alternate);setChosenPrice('');setPriceTarget('');setAppliedRaw('');
        const parsedText=parseScreenshot(kind,text);
        if(!parsedText.requiresBulk&&!countRecognized(text,justPrice)&&!alternate.length){
          retryRaw.current=text;setRetryImage({file,justPrice});setMessage(justPrice?'金額候補を特定できませんでした。同じ画像で再試行するか、認識テキストを修正してください。':'登録できる項目を特定できませんでした。同じ画像で再試行するか、認識テキストを修正してください。');
        }else if(kind==='items'&&!justPrice&&!parsedText.requiresBulk&&parsedText.price==null&&!extractPriceHints(text).length&&!alternate.length){
          retryRaw.current=text;setRetryImage({file,justPrice});setMessage('商品情報は読み取れましたが、金額を特定できませんでした。同じ画像で再試行するか、金額を手入力してください。');
        }
      }
    }catch(error){if(running.current===controller){setRetryImage({file,justPrice});setImageError(error.message)}}
    finally{session?.close();if(running.current===controller){running.current=null;setBusy(false)}}
  }
  useEffect(()=>{setChosenPrice('');setPriceTarget('')},[raw]);
  const parsed=parseScreenshot(kind,raw);
  const priceOnly=kind==='items'&&(numericRecognition||!parsed.product);
  const hints=kind==='items'&&!parsed.requiresBulk&&(priceOnly||parsed.price==null)?[...new Map([...retryHints,...extractPriceHints(raw,{priceOnly:numericRecognition}),...(priceOnly&&parsed.price!=null?[{amount:parsed.price,uncertain:false}]:[])].map(h=>[h.amount,h])).values()].slice(0,12).map(h=>numericRecognition?{...h,uncertain:true}:h):[];
  const emptyOffers=(itemValues?.offers??[]).filter(o=>o.price==null||o.price==='');
  const atOfferLimit=(itemValues?.offers??[]).length>=20;
  const canNew=Boolean(String(itemValues?.product||itemValues?.name||'').trim())&&!atOfferLimit;
  const validTarget=priceTarget==='new'?canNew:emptyOffers.some(o=>o.id===priceTarget);
  const reviewed=chosenPrice!==''&&hints.some(h=>String(h.amount)===chosenPrice)?{...parsed,price:Number(chosenPrice)}:parsed;
  const fields=kind==='contacts'?[['name','連絡先名'],['phone','電話番号'],['hours','受付時間'],['category','分類'],['reference','参照'],['url','URL'],['notes','メモ（住所・メール・FAXなど）']]:[['name','商品名'],['category','分類'],['manufacturer','メーカー'],['product','商品名・型番'],['store','店舗'],['price','候補価格（円）'],['shipping','送料（円）'],['fees','設置費（円）'],['discount','値引き（円）'],['points','獲得予定ポイント'],['notes','購入候補の仕様・メモ']];
  const hasValue=key=>reviewed[key]!=null&&reviewed[key]!=='';
  const previewFields=kind==='contacts'?fields.filter(([key])=>['name','phone','hours'].includes(key)||hasValue(key)):fields.filter(([key])=>key==='product'||key==='price'
    ||(hasValue(key)&&(key!=='name'||reviewed.name!==reviewed.product)));
  return <details className="record">
    <summary>スクリーンショットから読み取る</summary>
    <p className="muted">JPEG・PNG・WebP、12MB以下。画像と認識全文は端末内だけで処理し、保存しません。誤認識や複数価格は手動で確認してください。</p>
    {kind==='items'&&<label className="check-field"><input type="checkbox" checked={numberMode} disabled={disabled||busy} onChange={e=>setNumberMode(e.target.checked)}/> 金額だけ読み取る（次に選ぶ画像）</label>}
    {kind==='items'&&numberMode&&<p className="muted">写真アプリで価格だけに切り取った画像を選んでください。数字だけでは数量・ポイントと区別できないため、原本を見て金額と反映先を選んでください。</p>}
    <OcrEngineChoice value={engine} onChange={setEngine} disabled={disabled||busy} priceOnly={kind==='items'&&numberMode}/>
    <label>画像を選ぶ<input type="file" accept={screenshotImageAccept} aria-describedby={imageError?imageErrorId:undefined} disabled={disabled||busy} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';void read(file)}}/></label>
    {imageError&&<><p id={imageErrorId} className="alert" role="alert">{imageError}</p><button type="button" className="button secondary" aria-controls={rawId} disabled={busy||disabled} onClick={focusText}>画像の代わりに文字を貼り付ける</button></>}
    {busy&&<><p role="status">{progress||'端末内で読み取り中…'}</p><button type="button" className="button secondary" onClick={()=>{running.current?.abort()}}>読み取りを中止</button></>}
    {retryImage&&!busy&&(imageError||!raw.trim())&&<button type="button" className="button secondary" disabled={disabled} onClick={()=>void read(retryImage.file)}>同じ画像で再試行</button>}
    {numericRecognition&&raw.trim()&&<div className="row"><p className="muted">現在は、金額だけを確認するモードです。商品ページの文字を貼り付けたときは、通常の候補に切り替えられます。</p><button type="button" className="button secondary" disabled={busy||disabled} onClick={()=>{setNumericRecognition(false);setRetryHints([]);setChosenPrice('');setPriceTarget('');setMessage('認識テキストを通常の方法で解析しました。');}}>入力した文字から商品も読み取る</button></div>}
    {raw.trim()&&<div className="ocr-result-first"><h3 ref={resultHeading} className="ocr-result-heading" tabIndex={-1}>読み取り候補</h3>
      {kind==='items'&&!parsed.requiresBulk&&<p className="bulk-quick-price"><strong>{hints.length&&!chosenPrice?hints.map(h=>h.amount.toLocaleString('ja-JP')+'円').join(' ／ '):reviewed.price!=null?Number(reviewed.price).toLocaleString('ja-JP')+'円':'金額未確認'}</strong> <span className="muted">{hints.length&&!chosenPrice?'金額候補（要確認）':'候補価格'}</span></p>}
      {retryImage&&!busy&&!imageError&&<button type="button" className="button secondary" disabled={disabled} onClick={()=>void read(retryImage.file)}>同じ画像で再試行</button>}
      {hints.length>0&&<label>商品に反映する価格（原本を確認）<select aria-label="商品に反映する価格（原本を確認）" value={chosenPrice} disabled={disabled||busy} onChange={e=>setChosenPrice(e.target.value)}><option value="">価格は未確認のまま</option>{hints.map(h=><option key={h.amount} value={h.amount}>{h.amount.toLocaleString('ja-JP')}円{h.uncertain?'（推定）':''}</option>)}</select></label>}
      {priceOnly&&hints.length>0&&<label>金額の反映先<select aria-label="金額の反映先" value={priceTarget} disabled={disabled||busy} onChange={e=>setPriceTarget(e.target.value)}><option value="">選択してください</option>{emptyOffers.map((o,i)=><option key={o.id} value={o.id}>{o.product||'購入候補'}{o.store?'（'+o.store+'）':''}・価格未入力 {i+1}</option>)}{canNew&&<option value="new">この品目の新しい購入候補</option>}</select></label>}
      {priceOnly&&hints.length>0&&!canNew&&!emptyOffers.length&&<p className="muted" role="status">{atOfferLimit?'購入候補が20件に達しています。新しい候補を追加するには、購入候補の一覧を整理してください。':'反映先がありません。下の基本情報で商品名を入力すると、新しい購入候補を選べます。'}</p>}
      {parsed.requiresBulk&&<><p className="alert" role="status">複数の{kind==='contacts'?'連絡先名':'商品の見出し'}があります。一括読み取りを使うか、認識テキストを1件分に絞ってください。</p><button type="button" className="button secondary" aria-controls={rawId} disabled={busy||disabled} onClick={focusText}>認識テキストを1件分に絞る</button></>}
      <button type="button" className="button secondary" disabled={disabled||busy||parsed.requiresBulk||(priceOnly&&(!chosenPrice||!validTarget))} onClick={()=>{const applied=apply(priceOnly?{...reviewed,priceOnlyTarget:priceTarget}:reviewed);if(applied){setAppliedRaw(raw);setRetryImage(null);setImageError('');setPriceTarget('');setChosenPrice('');}setMessage(applied?'編集欄に反映しました。内容を確認して保存してください。':'追加できる候補がありません。認識テキストを整えるか、編集欄へ手入力してください。')}}>{kind==='contacts'?'空欄へ取り込む':'購入候補へ取り込む'}</button>
      {!parsed.requiresBulk&&<ul className="ocr-result-fields">{previewFields.map(([key,label])=><li key={key}>{label}：{hasValue(key)?reviewed[key]:'未確認'}</li>)}</ul>}
    </div>}
    {pendingChoice&&<button type="button" className="button secondary" disabled={busy||disabled} onClick={()=>{setChosenPrice('');setPriceTarget('');setMessage('金額・反映先の選択を取り消しました。取り込み済みの編集内容は保持しています。')}}>選んだ金額・反映先を取り消す</button>}
    {pendingText&&<button type="button" className="button secondary" disabled={busy||disabled} onClick={()=>{
      const keepImage=retryImage?' 再試行待ちの画像は残しています。':'';
      if(!window.confirm('未反映の認識テキストを破棄しますか？ 編集欄の入力済み情報は残ります。'+(retryImage?' 再試行待ちの画像も残ります。':'')))return;
      retryRaw.current=null;
      setRaw('');setAppliedRaw('');setRetryHints([]);setNumericRecognition(false);setChosenPrice('');setPriceTarget('');setMessage('認識テキストを破棄しました。編集欄の内容は保持しています。'+keepImage);
    }}>未反映の認識テキストを破棄</button>}
    {retryImage&&!busy&&<button type="button" className="button secondary" disabled={disabled} onClick={()=>{setRetryImage(null);setImageError('');setMessage('再試行待ちの画像を破棄しました。認識テキスト・編集欄の内容は保持しています。')}}>再試行待ちの画像を破棄</button>}
    {message&&<p role="status">{message}</p>}
    <label>認識テキスト（手入力・貼り付けも可）<textarea id={rawId} ref={textInput} rows="5" maxLength={20000} value={raw} disabled={busy||disabled} onChange={e=>{setRaw(e.target.value);setRetryHints([]);setChosenPrice('');setMessage('')}}/></label>
    <p className="muted">{kind==='contacts'?'既存の連絡先情報は上書きしません。':'価格は購入候補にのみ追加し、仮予算や実額には反映しません。既存品目に候補を追記できます。'}保存ボタンを押すまで共有されません。</p>
  </details>;
}
