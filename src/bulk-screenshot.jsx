import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {CategorySelect,Modal,useUnsavedClose} from './editor.jsx';
import {checkScreenshotImage,recognizeScreenshotImage,screenshotImageAccept} from './screenshot-ocr.js';
import {openPaddleSession,paddleEnabled} from './paddle-ocr-loader.js';
import {OcrEngineChoice} from './ocr-engine-choice.jsx';
import {OcrPasteGuide} from './ocr-paste-guide.jsx';
import {parseBulkScreenshot,previewBulk,bulkSignature,bulkChanges,savedBulkBaseline,BULK_LIMIT,purchaseTargetChoices} from './bulk-screenshot.js';
import {extraFields} from './bulk-extra.js';
import {extractPriceHints} from './screenshot-intake.js';
import {offerBudget} from './offers.js';
import {includesPurchase} from './model.js';
import {hasParallelProductHeadings,spatialPriceHints} from './ocr-spatial-price.js';
const labels={method:'受取方法',date:'配送日（YYYY-MM-DD）',location:'場所',condition:'受取条件',cost:'配送料（円）',topic:'生活情報の分類',amount:'金額（円）',stage:'手続きの分類',phase:'時期',assignee:'担当',due:'固定の期限（YYYY-MM-DD）',contact:'窓口',detail:'手続きメモ',area:'場所',answer:'採寸結果',unit:'単位（mm/cm/m）',when:'測る時期',impact:'搬入・設置の確認事項',name:'名前',category:'分類',phone:'電話番号',hours:'受付時間',reference:'参照',url:'URL',notes:'メモ（住所・メール・FAXなど）',manufacturer:'メーカー',product:'商品名・型番',store:'購入先',price:'候補価格（円）',shipping:'送料（円）',fees:'設置費（円）',discount:'値引き（円）',points:'獲得予定ポイント'};
const keys={...extraFields,contacts:['name','category','phone','hours','reference','url','notes'],items:['name','category','manufacturer','product','store','price','shipping','fees','discount','points','notes']};
const fieldLabel=(kind,key)=>kind==='guides'&&key==='detail'?'生活情報の詳細':kind==='items'&&key==='notes'?'購入候補の仕様・メモ':labels[key];
const nonemptyLines=text=>text.split(/\r?\n/).filter(line=>line.trim());
const parseForMode=(text,mode)=>mode==='price'?{candidates:[],unassigned:nonemptyLines(text)}:parseBulkScreenshot(text,mode);
const hasLoosePrice=(text,mode)=>['auto','items','price'].includes(mode)&&extractPriceHints(text,{priceOnly:mode==='price'}).length>0;
const loosePriceNotice='金額候補があります。元の画像・ページと照合して、使う金額を選んでください。';
const missingExtraPrice='金額を判別できませんでした。商品候補は保持しています。';
const candidatePriceHints=c=>c.kind==='items'&&(c.data.price==null||c.data.price==='')&&!c.priceOnly&&!c.parallelLayout&&!c.priceEvidenceDetached?extractPriceHints(c.evidence??''):[];
const displayKind=kind=>({contacts:'連絡先',items:'購入候補',tasks:'手続き',measurements:'採寸',delivery:'配送',guides:'生活情報'}[kind]);

export function BulkScreenshot({rows,enabled,busy,saveBatch,close,initialMode='auto',itemCategories=[],onSavedItems,hideRetired=false}){
  const [raw,setRaw]=useState(''),[mode,setMode]=useState(initialMode),[candidates,setCandidates]=useState([]),[unassigned,setUnassigned]=useState([]),[baseRows,setBaseRows]=useState(rows),[selected,setSelected]=useState([]),[reading,setReading]=useState(false),[saving,setSaving]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const [saveIssue,setSaveIssue]=useState('');
  const [lastSavedItems,setLastSavedItems]=useState([]);
  const [engine,setEngine]=useState('standard');
  const [rawPending,setRawPending]=useState(false);
  // A partially saved batch retains its original text as evidence, not as a fresh import.
  const [rawContainsRegistered,setRawContainsRegistered]=useState(false);
  const [extraText,setExtraText]=useState('');
  const [progress,setProgress]=useState('');
  const registerButton=useRef(null),resultHeading=useRef(null),batchRetryControls=useRef(null),readError=useRef(null),revealResults=useRef(false);
  const rawInput=useRef(null),extraInput=useRef(null);
  const priceReviewId=useId();
  // The shopping entrance already selects items. Keep advanced controls optional here only.
  const shoppingEntry=initialMode==='items';
  const manualFocus=useRef(null);
  useEffect(()=>{
    if(manualFocus.current===null)return;
    const detail=document.getElementById(priceReviewId+'-manual-'+manualFocus.current)??document.getElementById(priceReviewId+'-edit-'+manualFocus.current);
    manualFocus.current=null;
    if(!detail)return;
    if(detail.tagName==='DETAILS')detail.open=true;
    const input=detail.querySelector('input');
    input?.focus({preventScroll:true});
    input?.scrollIntoView({block:'center'});
  },[candidates,priceReviewId]);
  function showPasteInput(){
    // With existing candidates, use the append field rather than clear the review.
    const input=extraInput.current??rawInput.current;
    if(!input)return;
    const section=input.closest('details');
    if(section)section.open=true;
    input.focus({preventScroll:true});
    input.scrollIntoView({block:'center'});
  }
  useEffect(()=>{
    if(reading||!revealResults.current)return;
    const target=revealResults.current==='retry-batch'?batchRetryControls.current??resultHeading.current:revealResults.current==='read-error'?readError.current:resultHeading.current;
    revealResults.current=false;
    target?.scrollIntoView({block:'start'});
  },[reading,candidates,notice]);
  function showRegisterAction(){
    const button=registerButton.current;
    if(!button||button.disabled)return;
    button.scrollIntoView({block:'nearest'});
    button.focus({preventScroll:true});
  }
  const [retryPrices,setRetryPrices]=useState([]);
  const [priceDestination,setPriceDestination]=useState('');
  const [retryPriceImage,setRetryPriceImage]=useState(null);
  const [attemptedPriceTargets,setAttemptedPriceTargets]=useState(()=>new Set());
  const priceTargetKey=c=>JSON.stringify([c.data.name,c.data.product??'',c.evidence??'']);
  const [failedPriceError,setFailedPriceError]=useState('');
  const [rejectedPriceSelection,setRejectedPriceSelection]=useState('');
  const [failedBatchImages,setFailedBatchImages]=useState([]);
  const [failedBatchError,setFailedBatchError]=useState('');
  const batchError=failedBatchImages.length>0&&failedBatchError?'まとめて選んだ画像：'+failedBatchError:'';
  const priceError=retryPriceImage&&failedPriceError?'追加の金額画像：'+failedPriceError:'';
  const priceSelectionError=rejectedPriceSelection?'新しく選んだ金額画像：'+rejectedPriceSelection+(retryPriceImage?' 前の金額画像は再試行できます。':''):'';
  const readErrorMessage=[batchError,priceError,priceSelectionError,batchError&&error===failedBatchError?'':error].filter(Boolean).join(' / ');
  useEffect(()=>setPriceDestination(''),[candidates]);
  const dirty=reading||rawPending||candidates.length>0||retryPrices.length>0||Boolean(retryPriceImage)||failedBatchImages.length>0||Boolean(extraText.trim());
  const requestClose=useUnsavedClose(dirty,close);
  const running=useRef(null),latest=useRef(rows),available=useRef(enabled),locked=useRef(false);
  latest.current=rows;available.current=enabled;
  useEffect(()=>()=>{running.current?.abort();running.current=null},[]);
  const previewForMode=(next,source)=>previewBulk(next,source).map(p=>hideRetired&&['delivery','network'].includes(p.kind)?{...p,blocked:'旧配送・住まいの確認は廃止しました。家具・家電の品目へ記録してください。'}:p);
  const plan=useMemo(()=>previewForMode(candidates,baseRows),[candidates,baseRows,hideRetired]);
  const eligible=plan.filter(p=>!p.blocked);
  const textPriceHints=useMemo(()=>candidates.map(candidatePriceHints),[candidates]);
  const linkedPriceReviews=plan.flatMap(({index,candidate:c})=>{
    if(c.kind!=='items'||!c.data.name||c.priceOnly||c.data.price!=null&&c.data.price!=='')return [];
    const amounts=[...new Set([...textPriceHints[index],...(c.layoutPriceHints??[])].map(h=>h.amount))];
    return amounts.length?[{index,name:c.data.name,amounts}]:[];
  });
  const firstLinkedPrice=linkedPriceReviews[0];
  const targetChoices=useMemo(()=>candidates.map(c=>c.kind==='items'?purchaseTargetChoices(baseRows,c.data):[]),[candidates,baseRows]);
  const priceHints=useMemo(()=>{
    if(!['auto','items','price'].includes(mode))return [];
    // Once the parser has separated unassigned text, never surface prices from already registered candidates again.
    const text=rawPending?(unassigned.length?unassigned.join('\n'):candidates.length||rawContainsRegistered?'':raw):'';
    const merged=new Map();
    for(const hint of [...extractPriceHints(text,{priceOnly:mode==='price'}),...retryPrices]){
      if(!merged.has(hint.amount)||merged.get(hint.amount).uncertain&&!hint.uncertain)merged.set(hint.amount,hint);
    }
    return [...merged.values()].sort((a,b)=>Number(a.uncertain)-Number(b.uncertain)).slice(0,12);
  },[mode,rawPending,raw,rawContainsRegistered,candidates.length,unassigned,retryPrices]);
  // Metadata-only updates keep the same immutable snapshot; reuse its preview.
  const currentPlan=useMemo(()=>rows===baseRows?plan:previewForMode(candidates,rows),[candidates,baseRows,rows,plan]);
  const changed=currentPlan!==plan&&bulkSignature(plan)!==bulkSignature(currentPlan);
  const reset=()=>{setAttemptedPriceTargets(new Set());setFailedBatchImages([]);setFailedBatchError('');setRetryPriceImage(null);setFailedPriceError('');setRejectedPriceSelection('');setRetryPrices([]);setCandidates([]);setSelected([]);setUnassigned([]);setError('');setSaveIssue('');setNotice('')};
  const confirmReplacement=()=>!(candidates.length||unassigned.length||retryPrices.length||retryPriceImage||failedBatchImages.length)||window.confirm('未登録の候補・金額・文字・再試行待ちの画像と修正内容を破棄して置き換えますか？');
  function analyze(text=raw,kind=mode,confirmed=false){
    if(rawContainsRegistered)return;
    try{
      const result=parseForMode(text,kind);
      if(!confirmed&&!confirmReplacement())return;
      revealResults.current=true;reset();setRaw(text);setRawPending(Boolean(text.trim()));setCandidates(result.candidates);setUnassigned(result.unassigned);setBaseRows(latest.current);
      if(!result.candidates.length)setNotice(hasLoosePrice(text,kind)?loosePriceNotice:kind==='price'?'金額を判別できませんでした。価格部分だけの画像でお試しください。':'自動で分類できる候補がありません。認識テキストを整えるか、候補を手動追加してください。');
    }catch(e){setError(e.message)}
  }
  // Keep checks only when their exact action, target revision and patch
  // still match both comparison views. Excluding one candidate shifts indices.
  function retainStableSelection(nextCandidates,editedIndex=-1,removedIndex=-1){
    if(!selected.length)return '';
    const next=previewForMode(nextCandidates,baseRows);
    const live=baseRows===latest.current?next:previewForMode(nextCandidates,latest.current);
    const previousSelection=selected.filter(index=>index!==removedIndex);
    const kept=previousSelection.flatMap(index=>{
      if(index===editedIndex)return [];
      const nextIndex=removedIndex>=0&&index>removedIndex?index-1:index;
      const before=plan[index],after=next[nextIndex],current=live[nextIndex];
      if(!before||before.blocked||!after||after.blocked||!current||current.blocked)return [];
      const signature=bulkSignature([{...before,index:nextIndex}]);
      return signature===bulkSignature([after])&&signature===bulkSignature([current])?[nextIndex]:[];
    });
    if(kept.length!==selected.length||kept.some((index,i)=>index!==selected[i]))setSelected(kept);
    const changedCount=previousSelection.length-kept.length;
    return changedCount?' 内容の確認が必要になった候補'+changedCount+'件の選択を解除しました。':'';
  }
  function excludeCandidate(index){
    if(disabled||locked.current)return;
    const next=candidates.filter((_,i)=>i!==index);
    const selectionNotice=retainStableSelection(next,-1,index);
    setCandidates(next);setNotice(selectionNotice.trim());setError('');setSaveIssue('');
  }
  function appendText(){
    const text=extraText.trim();
    if(!text||busy||saving||reading||locked.current)return;
    try{
      const result=parseForMode(text,mode);
      const joined=[rawPending?raw:'',text].filter(Boolean).join('\n\n');
      if(joined.length>20000||candidates.length+result.candidates.length>BULK_LIMIT)
        throw Error('候補または認識テキストの上限です。先に登録・整理してください。');
      if(!candidates.length)setBaseRows(latest.current);
      setRaw(joined);setRawPending(true);setExtraText('');
      setUnassigned([...unassigned,...result.unassigned]);
      let selectionNotice='';
      if(result.candidates.length){
        const next=[...candidates,...result.candidates];
        selectionNotice=retainStableSelection(next);setCandidates(next);
      }
      setError('');
      setNotice(result.candidates.length
        ? result.candidates.length + '件の候補を追加しました。修正した既存の候補は保持しています。'+selectionNotice
        : hasLoosePrice(text,mode)?loosePriceNotice:'候補を追加できませんでした。自動分類できなかったテキストをご確認ください。');
    }catch(e){setError(e.message)}
  }
  async function read(files,readMode=mode){
    if(!files.length||!enabled||running.current||locked.current)return;
    if(files.length>5){setError('一度に選ぶ画像は5枚までです。');return;}
    const priceForExisting=readMode==='price'&&mode!=='price';
    // The shortcut belongs to prices that were missing when this image was tried.
    const rememberPriceTargets=()=>setAttemptedPriceTargets(new Set(priceDestinations.map(({c})=>priceTargetKey(c))));
    // Unsupported types and sizes cannot change on retry. Keep their error
    // with the original position, but queue only images that can be retried.
    const rejected=[],accepted=[];
    files.forEach((file,index)=>{
      try{checkScreenshotImage(file);accepted.push({file,index})}
      catch(error){rejected.push({message:error.message,detail:(index+1)+'枚目（選び直しが必要）：'+error.message})}
    });
    if(!accepted.length){
      if(priceForExisting){rememberPriceTargets();setRejectedPriceSelection(rejected.map(({message})=>message).join(' / '));}
      else setError(rejected.map(({detail})=>detail).join(' / '));
      return;
    }
    if(!priceForExisting&&failedBatchImages.length&&files!==failedBatchImages&&!window.confirm('再試行待ちの画像を破棄して、新しい画像を読み取りますか？'))return;
    if(priceForExisting&&retryPriceImage&&files[0]!==retryPriceImage&&!window.confirm('再試行待ちの金額画像を破棄して、新しい金額画像を読み取りますか？'))return;
    if(!priceForExisting){setFailedBatchImages([]);setFailedBatchError('')}else {rememberPriceTargets();setRetryPriceImage(null);setFailedPriceError('');setRejectedPriceSelection('')}
    const controller=new AbortController();running.current=controller;setProgress('');setReading(true);setError('');setNotice('');
    let nextRaw=rawPending?raw:'',nextCandidates=[...candidates],nextUnassigned=[...unassigned];
    // Keep typed but not yet analyzed text as well, rather than discarding it.
    if(rawPending&&!rawContainsRegistered&&!candidates.length&&!unassigned.length)nextUnassigned.push(...nonemptyLines(raw));
    const failures=rejected.map(({detail})=>detail),failedFiles=[],unclassified=[],retried=[];
    let successes=0,extractedPrices=0,session,nextIndex=0;
    try{
      if(paddleEnabled&&engine==='paddle'&&readMode!=='price')session=openPaddleSession();
      for(;nextIndex<accepted.length;nextIndex++){
        const {file,index:i}=accepted[nextIndex];
        if(controller.signal.aborted)break;
        const prefix=(i+1)+'/'+files.length+'枚目：';
        let stage='画像の準備・文字認識';
        try{
          let layout=[];
          let imageRetryHints=[];
          let imageUsedRetry=false;
          const report=message=>{if(running.current===controller&&!controller.signal.aborted){stage=message.replace(/…$/,'');setProgress(prefix+message)}};
          let text;
          if(session){const result=await session.recognize(file,controller.signal,report);text=result.text;layout=result.layout;}
          else text=await recognizeScreenshotImage(file,controller.signal,report,{
            priceOnly:readMode==='price',
            sparseFirst:readMode==='items',
            onLayout:['auto','items'].includes(readMode)?lines=>{layout=lines}:undefined,
            countCandidates:readMode==='price'?undefined:value=>{try{return parseBulkScreenshot(value,readMode).candidates.length}catch{return -1}},
            needsPriceRetry:['auto','items'].includes(readMode)?value=>{
              try{
                const result=parseBulkScreenshot(value,readMode);
                return result.candidates.some(c=>c.kind==='items'&&c.data.name&&(c.data.price==null||c.data.price==='')&&!candidatePriceHints(c).length)&&!extractPriceHints(result.unassigned.join('\n')).length;
              }catch{return false}
            }:undefined,
            onRetry:(outcome,alternative)=>{if(outcome==='used')imageUsedRetry=true;else if(alternative&&['auto','items'].includes(readMode)){imageRetryHints=extractPriceHints(alternative)}}
          });
          if(running.current!==controller||controller.signal.aborted)break;
          stage='文字認識後の候補抽出';
          const result=parseForMode(text,readMode);
          // An unrecognized extra price must not add noise to the existing draft.
          if(priceForExisting&&!extractPriceHints(text,{priceOnly:true}).length){successes++;continue;}
          const joined=[nextRaw,text].filter(Boolean).join('\n\n');
          if(joined.length>20000||nextCandidates.length+result.candidates.length>BULK_LIMIT)throw Error('候補または認識テキストの上限です。先に登録・整理してください。');
          // For clearly parallel product columns, linear text may put another
          // product's price or fee in a candidate. Keep raw evidence, but ask
          // the user to choose prices and enter costs instead of pre-filling.
          const parallel=hasParallelProductHeadings(result.candidates,layout);
          const reviewCandidates=parallel?result.candidates.map(c=>({...c,parallelLayout:true,data:{...c.data,price:null,shipping:null,fees:null,discount:null,points:null}})):result.candidates;
          const spatial=spatialPriceHints(reviewCandidates,layout);
          const reviewed=reviewCandidates.map((c,index)=>({...c,layoutPriceHints:spatial.filter(h=>h.index===index)}));
          if(priceForExisting){
            imageRetryHints=extractPriceHints(text,{priceOnly:true}).map(hint=>({...hint,uncertain:true}));
            extractedPrices+=imageRetryHints.length;
          }else nextUnassigned.push(...result.unassigned);
          nextRaw=joined;nextCandidates.push(...reviewed);successes++;
          if(!result.candidates.length)unclassified.push((i+1)+'枚目');
          // Commit the local review state after each successful image, even if a later image fails.
          if(successes===1&&!candidates.length)setBaseRows(latest.current);
          revealResults.current=true;
          setRaw(nextRaw);setRawPending(true);
          // Price-only attachments add hints, not candidates or registration changes.
          // Keep existing checks until a price is actually applied; choose its destination anew.
          if(priceForExisting)setPriceDestination('');
          else{
            setUnassigned([...nextUnassigned]);
            if(reviewed.length)setCandidates([...nextCandidates]);
          }
          if(imageUsedRetry)retried.push((i+1)+'枚目');
          if(imageRetryHints.length)setRetryPrices(old=>[...new Map([...old,...imageRetryHints].map(h=>[h.amount,h])).values()].slice(0,12));
        }catch(e){if(controller.signal.aborted)break;failures.push((i+1)+'枚目（'+stage+'）：'+e.message);failedFiles.push(file);if(session){failedFiles.push(...accepted.slice(nextIndex+1).map(entry=>entry.file));failures.push('高精度読み取りを停止しました。残りの画像は未処理です。通常読み取りに切り替えて再試行できます。');break;}}
      }
      if(running.current===controller){
        const selectionNotice=nextCandidates.length>candidates.length?retainStableSelection(nextCandidates):'';
        // Retry a single extra price image if it failed or yielded no amount.
        // Retry only failed images, without re-running successful images or changing their drafts.
        if(!priceForExisting){
          const retryFiles=controller.signal.aborted?[...failedFiles,...accepted.slice(nextIndex).map(entry=>entry.file)]:failedFiles;
          setFailedBatchImages(retryFiles);
          if(successes&&retryFiles.length)revealResults.current='retry-batch';
          else if(successes&&rejected.length)revealResults.current='read-error';
        }
        if(priceForExisting&&files.length===1&&!extractedPrices)setRetryPriceImage(files[0]);
        if(successes&&priceForExisting)setNotice(extractedPrices?loosePriceNotice+' 選ぶまでは商品に反映しません。':missingExtraPrice);
        else if(successes&&readMode==='price')setNotice(successes+'枚の数字を読み取りました。金額候補があれば原本と照合してください。金額が表示されなければ価格部分だけに切り取った画像をお試しください。');
        else if(successes)setNotice(successes+'枚の読み取り結果を追加しました。'+nextCandidates.length+'件の候補を確認してください。'+(retried.length?' '+retried.join('・')+'は別の読み取り方式で候補を抽出しました。':'')+(unclassified.length?' '+unclassified.join('・')+'は文字を認識しましたが、自動分類できませんでした。認識テキストをご確認ください。':'')+selectionNotice);
        if(failures.length||controller.signal.aborted){
          const detail=[...failures,...(controller.signal.aborted?['読み取りを中止しました。処理済みの候補は保持しています。']:[])].join(' / ');
          if(priceForExisting)setFailedPriceError(detail);
          else {setFailedBatchError(detail);setError(detail)}
        }
      }
    }finally{session?.close();if(running.current===controller){running.current=null;setReading(false)}}
  }
  function reviewChangedCandidate(next,index){
    // A change never accepts another device's edits or approves the changed row.
    const selectionNotice=retainStableSelection(next,index);
    setCandidates(next);setNotice(selectionNotice.trim());setError('');
  }
  function edit(index,key,value,appliedLoosePrice){
    const next=candidates.map((c,i)=>{
      if(i!==index)return c;
      // The old OCR evidence is still useful to read, but no longer belongs
      // to an item whose name or model was changed by hand.
      const identityChanged=['name','product'].includes(key)&&String(c.data[key]??'')!==String(value??'');
      return {...c,...(key==='price'?{appliedLoosePrice}:{}),...(identityChanged?{layoutPriceHints:[],priceEvidenceDetached:Boolean(c.evidence)}:{}),
        ...(['name','product','price','shipping','fees','discount'].includes(key)?{adoptBudget:false}:{}),data:{...c.data,[key]:value,...(c.priceOnly&&key==='name'&&(!c.data.product||c.data.product===c.data.name)?{product:value}:{})}};
    });
    reviewChangedCandidate(next,index);
  }
  function chooseTarget(index,targetKey){
    const row=baseRows.find(r=>r.key===targetKey);
    const revised=candidates.map((candidate,i)=>{
      if(i!==index)return candidate;
      const next={...candidate,targetKey,adoptBudget:false};
      if(!candidate.priceOnly)return next;
      const before=candidate.priceOnlyPrefill;
      // Return to the manually entered description when the user releases an
      // explicit destination; never auto-match by a stale, copied item name.
      const name=before&&candidate.data.name===before.appliedName?before.name:candidate.data.name;
      const product=before?.appliedProduct&&candidate.data.product===before.appliedName?before.product:candidate.data.product;
      if(!row)return {...next,priceOnlyPrefill:undefined,data:{...candidate.data,name,product}};
      const appliedName=row.data.name;
      const appliedProduct=!product||product===name;
      return {...next,priceOnlyPrefill:{name,product,appliedName,appliedProduct},data:{...candidate.data,name:appliedName,product:appliedProduct?appliedName:product}};
    });
    reviewChangedCandidate(revised,index);
  }
  function toggleDifference(index,key,apply){
    const next=candidates.map((c,i)=>i!==index?c:{...c,keepFields:apply?(c.keepFields??[]).filter(k=>k!==key):[...new Set([...(c.keepFields??[]),key])]});
    reviewChangedCandidate(next,index);
  }
  function preserveUnparsedText(){
    if(!candidates.length&&rawPending&&!rawContainsRegistered&&!unassigned.length&&raw.trim())setUnassigned(nonemptyLines(raw));
  }
  function add(kind,focusManual=false){
    if(candidates.length>=BULK_LIMIT)return;
    if(!candidates.length){
      setBaseRows(latest.current);
      // Manual entry must not mark pasted, not-yet-analyzed text as processed.
      preserveUnparsedText();
    }
    const manualItem=shoppingEntry&&kind==='items';
    if(focusManual||manualItem)manualFocus.current=candidates.length;
    const next=[...candidates,{kind,data:{},evidence:'',...(manualItem?{manualItem:true}:{})}];
    const selectionNotice=retainStableSelection(next);
    setCandidates(next);setNotice(selectionNotice.trim());setError('');
  }
  function addPrice(hint){
    if(disabled||!enabled||priceTargetRequired)return;
    if(!addingStandalonePrice){
      const index=Number(priceDestination),target=candidates[index];
      if(!target||target.kind!=='items'||target.priceOnly||!target.data.name||!(target.data.price==null||target.data.price===''))return;
      edit(index,'price',hint.amount,hint.amount);
      setNotice('商品候補に金額を反映しました。元の画像と照合してから登録してください。');
      return;
    }
    if(candidates.length>=BULK_LIMIT)return;
    const next=[...candidates,{kind:'items',priceOnly:true,appliedLoosePrice:hint.amount,data:{name:'',product:'',price:hint.amount,notes:'画像・テキストから取得した金額（要確認）'},evidence:hint.token}];
    const selectionNotice=retainStableSelection(next);
    setCandidates(next);
    if(!candidates.length){setBaseRows(latest.current);preserveUnparsedText();}
    setNotice('金額を購入候補に入力しました。品目を選択または入力し、実際の金額を確認してください。'+selectionNotice);setError('');
  }
  function refresh(){setBaseRows(latest.current);setSelected([]);setError('');setSaveIssue('');setNotice('最新データと照合しました。候補を選び直してください。')}
  async function apply(indices=selected){
    if(!enabled||busy||reading||saving||locked.current||!indices.length||changed)return;
    locked.current=true;setSaving(true);setError('');setSaveIssue('');setNotice('');
    try{
      if(bulkSignature(plan)!==bulkSignature(previewForMode(candidates,latest.current)))throw Error('登録済み情報が変わりました。最新データで照合し直してください。');
      const changes=await bulkChanges(plan,indices);
      if(!available.current||bulkSignature(plan)!==bulkSignature(previewForMode(candidates,latest.current)))throw Error('同期状態または登録済み情報が変わりました。照合し直してください。');
      if(hideRetired&&changes.some(c=>['delivery','network'].includes(c.record.kind)))throw Error('配送・住まいの確認は廃止しました。配送情報は家具・家電の品目に記録してください。旧候補は登録対象から外してください。');
      if(!await saveBatch(changes))throw Error('登録を確認できませんでした。候補は保持しています。');
      // Report the actual confirmed write, never the OCR name or an unsaved candidate.
      const savedItems=changes.filter(({record})=>record.kind==='items').map(({record,revision})=>({
        id:record.data.id,name:record.data.name,category:record.data.category||'未分類',
        planned:includesPurchase(record.data),created:revision===0
      }));
      setLastSavedItems(savedItems);
      if(savedItems.length)onSavedItems?.(savedItems);
      // Keep all unselected candidates, including manual corrections and blocked rows.
      const remaining=candidates.filter((_,i)=>!indices.includes(i));
      // Retire explicitly used retry amounts only after saving; unreviewed hints stay available.
      const used=new Set(indices.map(i=>candidates[i]?.appliedLoosePrice).filter(value=>value!=null));
      const remainingRetry=retryPrices.filter(hint=>!used.has(hint.amount));
      // A standalone amount (including recognized separator noise) explicitly used for a saved candidate is no longer a draft.
      // Keep other text (including ambiguous/multiple amounts) for review.
      const remainingUnassigned=unassigned.filter(line=>{
        const plain=line.normalize('NFKC').trim();
        if(!/^(?:¥\s*)?(?:\d{1,9}|\d{1,3}(?:(?:,\.|\.,|,,|\.\.|,|\.)\d{3})+)(?:\s*円|[.。])?$/.test(plain))return true;
        const hints=extractPriceHints(line,{priceOnly:true});
        return hints.length!==1||!used.has(hints[0].amount);
      });
      const message=changes.length+'件を共有ノートに反映しました。'+(changes.length<indices.length?'（'+indices.length+'候補をまとめて反映）':'');
      const pending=remaining.length>0||remainingUnassigned.length>0||remainingRetry.length>0||Boolean(retryPriceImage)||failedBatchImages.length>0||Boolean(extraText.trim());
      if(!pending){
        // A confirmed save closes directly, without consulting the old dirty render.
        close(message);
        return;
      }
      setRetryPrices(remainingRetry);setUnassigned(remainingUnassigned);
      setCandidates(remaining);setSelected([]);setBaseRows(previous=>savedBulkBaseline(previous,changes));
      setRawPending(remaining.length>0||remainingUnassigned.length>0);
      if(raw.trim())setRawContainsRegistered(true);
      setNotice(message+(remaining.length?'残り'+remaining.length+'件は候補に保持しました。続けて確認・登録できます。':'未登録の文字・金額が残っています。確認するか、不要なら終了してください。')+(failedBatchImages.length?' 再試行待ちの画像が'+failedBatchImages.length+'枚あります。':'')+(retryPriceImage?' 再試行待ちの金額画像があります。':''));
    }catch(e){setSaveIssue(e?.message||'登録を確認できませんでした。候補は保持しています。')}finally{locked.current=false;setSaving(false)}
  }
  const disabled=busy||saving||reading;
  const priceDestinations=candidates.map((c,i)=>({c,i})).filter(({c})=>c.kind==='items'&&!c.priceOnly&&c.data.name&&(c.data.price==null||c.data.price===''));
  const priceTargetRequired=priceDestinations.length>0&&priceDestination==='';
  const addingStandalonePrice=priceDestination===''||priceDestination==='new';
  const modeControl=<><label>読み取り対象<select aria-label="読み取り対象" disabled={disabled} value={mode} onChange={e=>{if(!confirmReplacement())return;setMode(e.target.value);reset();if(rawContainsRegistered){setRaw('');setRawPending(false);setRawContainsRegistered(false)}else setRawPending(Boolean(raw.trim()))}}>
      <option value="auto">自動判別（すべて）</option><option value="contacts">連絡先のみ</option><option value="items">商品のみ</option><option value="price">金額だけ（値札・価格部分）</option><option value="tasks">手続きのみ</option><option value="measurements">採寸のみ</option>{!hideRetired&&<option value="delivery">配送のみ</option>}<option value="guides">生活情報のみ</option>
    </select></label>
    {mode==='items'&&<p className="muted">商品が横に並ぶ画像も読み取りやすい方式を使用します。価格は元の画像と照合してください。</p>}
    {mode==='price'&&<p className="muted">写真アプリで金額部分だけに切り取った画像が適しています。数字を優先して読み取るため、ポイントや数量も金額候補に混ざることがあります。原本と照合してください。</p>}</>;
  const engineControl=<OcrEngineChoice value={engine} onChange={setEngine} disabled={disabled||!enabled} priceOnly={mode==='price'}/>;
  const fileControl=<label>まとめて読み取る画像<input type="file" multiple accept={screenshotImageAccept} disabled={disabled||!enabled} onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void read(files)}}/></label>;
  const hasItemCandidate=candidates.some(c=>c.kind==='items');
  const showManualFallback=shoppingEntry&&['auto','items','price'].includes(mode)&&!reading;
  const manualPriceTarget=priceDestinations.length===1&&!priceHints.length&&!linkedPriceReviews.length?priceDestinations[0]:null;
  function focusManualPrice(index){
    const target=document.getElementById(priceReviewId+'-'+index)?.querySelector('input');
    target?.focus({preventScroll:true});target?.scrollIntoView({block:'center'});
  }
  return <Modal title="画像からまとめて登録" close={requestClose} busy={busy||saving}>
    <p className="muted">画像・認識全文は保存せず、確認した候補だけ共有ノートに登録します。</p>
    <h3>1. 画像を選ぶ</h3>
    {shoppingEntry?<>
      <p className="muted">現在の読み取り対象：{({auto:'自動判別（すべて）',items:'商品のみ',price:'金額だけ',contacts:'連絡先のみ',tasks:'手続きのみ',measurements:'採寸のみ',delivery:'配送のみ',guides:'生活情報のみ'})[mode]}</p>
      <details open={!plan.length&&!priceHints.length} className="record"><summary>{plan.length||priceHints.length?'別の画像を追加':'画像を選択'}</summary>
      {fileControl}</details>
      <details className="record"><summary>読み取り設定（対象・方式）</summary>{modeControl}{engineControl}</details>
    </>:<>
      {modeControl}
    <details open={!plan.length&&!priceHints.length} className="record">
      <summary>{plan.length||priceHints.length?'別の画像を追加・読み取り設定':'画像の選択・読み取り設定'}</summary>
      {engineControl}{fileControl}
    </details></>}
    {['auto','items'].includes(mode)&&priceDestinations.length>0&&<label>金額部分だけの追加画像（商品候補は保持）<input type="file" accept={screenshotImageAccept} disabled={disabled||!enabled} onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value='';void read(files,'price')}}/></label>}
    {retryPriceImage&&['auto','items'].includes(mode)&&!reading&&<div className="row bulk-controls"><button type="button" className="button secondary" disabled={disabled||!enabled} onClick={()=>void read([retryPriceImage],'price')}>同じ金額画像で再試行</button><button type="button" className="button secondary" disabled={disabled} onClick={()=>{if(window.confirm('再試行待ちの金額画像を破棄しますか？ 読み取り済みの候補・文字・金額は保持します。')){setRetryPriceImage(null);setFailedPriceError('');setRejectedPriceSelection('');if(notice===missingExtraPrice)setNotice('')}}}>再試行待ちの金額画像を破棄</button></div>}
    {failedBatchImages.length>0&&!reading&&<div className="row bulk-controls" ref={batchRetryControls}>
      <button type="button" className="button secondary" disabled={disabled||!enabled} onClick={()=>void read(failedBatchImages)}>読み取れなかった{failedBatchImages.length}枚を再試行</button>
      <button type="button" className="button secondary" disabled={disabled} onClick={()=>{
        if(!window.confirm('再試行待ちの'+failedBatchImages.length+'枚を破棄しますか？ 読み取り済みの候補・文字・金額は保持します。'))return;
        setFailedBatchImages([]);
        if(error===failedBatchError)setError('');
        setFailedBatchError('');
      }}>再試行待ちの{failedBatchImages.length}枚を破棄</button>
      {(plan.length>0||priceHints.length>0)&&<button type="button" className="button secondary" aria-controls={priceReviewId+'-results'} onClick={()=>{
        resultHeading.current?.focus({preventScroll:true});
        resultHeading.current?.scrollIntoView({block:'start'});
      }}>読み取り済みの候補を見る</button>}
    </div>}
    {reading&&<><p role="status">{progress||'端末内で読み取り中…'}</p><button type="button" className="button secondary" onClick={()=>running.current?.abort()}>読み取りを中止</button></>}
    {notice&&<p role="status">{notice}</p>}
    {lastSavedItems.length>0&&<section className="record" aria-label="今回保存した品目"><h3>保存済みの品目</h3><ul>{lastSavedItems.map(item=><li key={item.id}>{item.name}：{item.created?'新規登録':'既存品目に反映'}／{item.category}／{item.planned?'購入対象':'予算対象外'}</li>)}</ul><p className="muted">残りの候補を確認した後、この画面を閉じると登録先を直接確認できます。</p></section>}
    {notice&&plan.length===0&&failedBatchImages.length===0&&!retryPriceImage&&!reading&&notice.includes('共有ノートに反映しました。')&&<button type="button" className="button primary" disabled={disabled} onClick={()=>close(notice.split('未登録の文字・金額')[0])}>残りの未登録内容を破棄して終了</button>}
    {readErrorMessage&&<div><p ref={readError} role="alert" className="alert">{readErrorMessage}</p><button type="button" className="button secondary" disabled={disabled} onClick={showPasteInput}>画像の代わりに文字を貼り付ける</button></div>}
    {shoppingEntry&&['auto','items','price'].includes(mode)&&!hasItemCandidate&&!priceHints.length&&<button type="button" className="button secondary" disabled={disabled||!enabled||candidates.length>=BULK_LIMIT} onClick={()=>add('items',true)}>商品名・価格を手入力する</button>}
    {showManualFallback&&(notice||readErrorMessage)&&!hasItemCandidate&&priceHints.length>0&&<p className="muted">商品名が読み取れなくても、下の金額候補を選んで品目名を入力できます。金額の再入力は不要です。</p>}
    {showManualFallback&&manualPriceTarget&&(attemptedPriceTargets.has(priceTargetKey(manualPriceTarget.c))||readErrorMessage)&&<button type="button" className="button secondary" disabled={disabled||!enabled||changed} onClick={()=>focusManualPrice(manualPriceTarget.i)}>この商品の価格を手入力する</button>}
    {(priceHints.length>0||plan.length>0)&&<h3 id={priceReviewId+'-results'} ref={resultHeading} className="ocr-result-heading" tabIndex={-1}>2. 読み取り結果を確認</h3>}
    {priceHints.length>0&&<section className="record" aria-label="読み取れた金額">
      <h3>読み取れた金額（要確認）</h3>
      <p className="bulk-quick-price" data-testid="ocr-price-summary"><strong>{priceHints.slice(0,3).map(h=>h.amount.toLocaleString('ja-JP')+'円').join(' ／ ')}</strong>{priceHints.length>3&&<span className="muted"> ほか{priceHints.length-3}件</span>}</p>
      {priceDestinations.length>0&&<p className="ocr-price-products" data-testid="ocr-price-products">商品候補：<strong>{priceDestinations[0].c.data.name}</strong>{priceDestinations.length>1&&' ほか'+(priceDestinations.length-1)+'件'}</p>}
      <p className="muted">{priceDestinations.length?'原本と照合し、反映先・金額を選択してください。':'原本と照合して金額を選択してください。'}</p>
      {priceDestinations.length>0&&<label>金額を反映する商品<select aria-label="金額を反映する商品" value={priceDestination} disabled={disabled} onChange={e=>setPriceDestination(e.target.value)}><option value="">反映先を選択</option><option value="new">別の購入候補として追加</option>{priceDestinations.map(({c,i})=><option key={i} value={i}>{c.data.name}（{i+1}件目）</option>)}</select></label>}
      <div className="row bulk-controls">{priceHints.map(hint=><button key={hint.amount} type="button" className="button secondary" disabled={disabled||!enabled||priceTargetRequired||(addingStandalonePrice&&candidates.length>=BULK_LIMIT)} onClick={()=>addPrice(hint)}>{hint.amount.toLocaleString('ja-JP')}円を使う{hint.uncertain?'（数字から推定）':''}</button>)}</div>
    </section>}

    {firstLinkedPrice&&<section className="record" aria-label="商品にひもづく金額候補">
      <p className="bulk-quick-price"><strong>{firstLinkedPrice.amounts.slice(0,3).map(amount=>amount.toLocaleString('ja-JP')+'円').join(' ／ ')}</strong> <span className="muted">（要確認{firstLinkedPrice.amounts.length>3?'・ほか'+(firstLinkedPrice.amounts.length-3)+'件':''}）</span></p>
      <p className="ocr-price-products">商品候補：<strong>{firstLinkedPrice.name}</strong>{linkedPriceReviews.length>1&&' ほか'+(linkedPriceReviews.length-1)+'商品'}</p>
      <button type="button" className="button secondary" aria-controls={priceReviewId+'-'+firstLinkedPrice.index} onClick={()=>{
        const target=document.getElementById(priceReviewId+'-'+firstLinkedPrice.index);
        target?.focus({preventScroll:true});target?.scrollIntoView({block:'start'});
      }}>この商品の金額を確認する</button>
    </section>}

    {plan.length>0&&<>
      <h4>{plan.length}件の候補（登録可能 {eligible.length}件）</h4>
      <p className="muted">1件ずつ登録できます。まとめて登録する場合は候補にチェックを入れて、登録ボタンに進んでください。</p>
      {changed&&<p role="alert" className="alert">同期中に関連情報が更新されました。最新データと照合してください。</p>}
      <div className="row bulk-controls"><button type="button" className="button secondary" disabled={disabled||changed||!eligible.length} onClick={()=>setSelected(eligible.map(p=>p.index))}>登録可能な候補をすべて選択</button><button type="button" className="button secondary" disabled={disabled} onClick={()=>setSelected([])}>選択解除</button><button type="button" className="button secondary" disabled={disabled} onClick={refresh}>最新データと照合</button>{selected.length>0&&<button type="button" className="button secondary" disabled={disabled||changed||!enabled} onClick={showRegisterAction}>選択した{selected.length}件の登録ボタンへ</button>}</div>
      {plan.map(p=><article className="record bulk-candidate" key={p.index}>
        <label className="check-field"><input type="checkbox" checked={selected.includes(p.index)&&!p.blocked} disabled={disabled||changed||Boolean(p.blocked)} onChange={e=>setSelected(old=>e.target.checked?[...old,p.index]:old.filter(i=>i!==p.index))}/><strong>{displayKind(p.kind)}：{p.candidate.data.name||'名前未入力'}</strong></label>
        {p.candidate.manualItem&&<fieldset className="editor-fields" id={priceReviewId+'-manual-'+p.index} disabled={disabled||!enabled}>
          <legend>商品を手入力</legend>
          <label>品目名（必須）<input value={p.candidate.data.name??''} onChange={e=>edit(p.index,'name',e.target.value)}/></label>
          <label>商品名・型番（任意）<input value={p.candidate.data.product??''} onChange={e=>edit(p.index,'product',e.target.value)}/></label>
          {!p.candidate.data.product?.trim()&&p.candidate.data.name?.trim()&&<p className="muted">商品名・型番：{p.candidate.data.name.trim()}（品目名をそのまま使用）</p>}
        </fieldset>}
        {p.kind==='items'&&p.data?.price!=null&&<p className="bulk-quick-price"><strong>{p.data.price.toLocaleString('ja-JP')}円</strong> <span className="muted">商品価格</span></p>}
        {p.kind==='items'&&!p.candidate.manualItem&&(p.candidate.data.price==null||p.candidate.data.price==='')&&<p className="muted">{p.candidate.priceEvidenceDetached?'商品名・型番を編集しました。元の文字や画像と照合し、この商品の価格を確認して入力してください。':'価格未認識：商品内の金額候補または上の金額候補を選択するか、価格を直接入力してください。価格が不明でも候補として保存できます。'}</p>}
        {p.kind==='items'&&!p.candidate.priceOnly&&<fieldset className="editor-fields ocr-price-review" id={priceReviewId+'-'+p.index} tabIndex={-1} disabled={disabled||!enabled||changed}>
          <legend>{p.candidate.manualItem?'価格（任意）':'この商品の価格を確認'}</legend>
          {p.candidate.parallelLayout&&<p className="muted">横並びの商品があるため価格・送料などは自動入力しません。位置から推定した金額か原本を確認して入力してください。</p>}
          {(p.candidate.data.price==null||p.candidate.data.price==='')&&p.candidate.layoutPriceHints?.length>0&&<><p className="muted">画像内の位置から推定した価格（原本と照合）</p><div className="row bulk-controls">{p.candidate.layoutPriceHints.map(h=><button key={h.amount} type="button" className="button secondary" onClick={()=>{edit(p.index,'price',h.amount);setNotice('位置から推定した価格を反映しました。原本と照合してください。')}}>{h.amount.toLocaleString('ja-JP')}円を使う（位置から推定）</button>)}</div></>}
          {textPriceHints[p.index].length>0&&<><p className="muted">この候補の認識文字にある金額です。セット・単品など原本と照合してください。</p><div className="row bulk-controls">{textPriceHints[p.index].map(h=><button key={h.amount} type="button" className="button secondary" onClick={()=>{edit(p.index,'price',h.amount);setNotice('選択した商品に金額を反映しました。')}}>{h.amount.toLocaleString('ja-JP')}円をこの商品に使う{h.uncertain?'（推定）':''}</button>)}</div></>}
          <label>価格を直接入力（円）<input inputMode="numeric" value={p.candidate.data.price??''} onChange={e=>edit(p.index,'price',e.target.value)}/></label>
        </fieldset>}
        <p className="muted">{p.blocked||({create:'新規登録',fill:'既存の空欄へ補完',update:'既存情報を更新',offer:'既存商品の購入候補へ追加',supplement:'既存の購入候補へ追加情報を追記'}[p.action])}</p>
        {p.conflict&&<div className="bulk-values">
          <p role="status">同名の有効な品目：{p.conflict.live}件／ゴミ箱：{p.conflict.trash}件</p>
          {p.conflict.targetKeys.length>0?<><p className="muted">登録先を選ぶと、登録可否を再判定します。</p>{p.conflict.targetKeys.map(key=>{
            const row=baseRows.find(r=>r.key===key);
            if(!row)return null;
            const d=row.data;
            return <button key={key} type="button" className="button secondary" disabled={disabled||changed||!enabled} onClick={()=>chooseTarget(p.index,key)}>
              {d.name}（{d.category||'未分類'}・{d.status||'未設定'}）{d.product?' '+d.product:''}{d.estimatedPrice!=null?' ／ 仮予算 '+Number(d.estimatedPrice).toLocaleString('ja-JP')+'円':''} ／ 候補{d.offers?.length??0}件
            </button>;
          })}</>:<p className="muted">ゴミ箱の品目には登録できません。必要な場合は閉じてゴミ箱から復元し、再度取り込んでください。</p>}
        </div>}
        {p.kind==='items'&&(p.row?<p className="muted">登録先の品目の分類は変更しません。</p>:<fieldset className="editor-fields" disabled={disabled||changed}><legend>新しい品目の分類</legend><CategorySelect key={JSON.stringify([p.candidate.evidence,p.candidate.data.name])} label="分類" value={p.candidate.data.category??''} set={value=>edit(p.index,'category',value)} categories={itemCategories}/></fieldset>)}
        {p.kind==='items'&&<label>購入候補の登録先<select value={p.candidate.targetKey||''} disabled={disabled||changed} onChange={e=>chooseTarget(p.index,e.target.value)}>
          <option value="">自動照合（同名なら既存、それ以外は新規）</option>
          {p.candidate.targetKey&&!targetChoices[p.index].some(({row})=>row.key===p.candidate.targetKey)&&<option value={p.candidate.targetKey}>選択済みの登録先（要確認）</option>}
          {targetChoices[p.index].map(({row,reason})=><option key={row.key} value={row.key}>{row.data.name}{row.data.category?'（'+row.data.category+'）':''}{reason?'・'+reason:''}</option>)}
        </select>{targetChoices[p.index].some(({reason})=>reason)&&<span className="muted">商品コード・型番が一致する候補を上位に表示しています。登録先を確認してください。</span>}{p.row&&!p.blocked&&<span className="muted">反映先：{p.row.data.name}（{p.action==='supplement'?'仕様・メモを追記':'購入候補を追加'}）</span>}</label>}
        {shoppingEntry&&p.kind==='items'&&p.action==='create'&&<fieldset className="editor-fields" disabled={disabled||changed||!enabled}>
          <legend>購入対象の選択</legend>
          <p>登録先：{p.data.name}（{p.data.category||'未分類'}）</p>
          {[false,true].map(value=><label className="check-field" key={String(value)}><input type="radio" name={priceReviewId+'-planned-'+p.index} checked={(p.candidate.purchasePlanned===true||p.candidate.adoptBudget===true)===value} onChange={()=>reviewChangedCandidate(candidates.map((c,i)=>i===p.index?{...c,purchasePlanned:value,...(!value?{adoptBudget:false}:{})}:c),p.index)}/>{value?'購入対象に含める':'比較候補のみ（予算対象外）'}</label>)}
          {p.candidate.purchasePlanned===true&&!p.candidate.adoptBudget&&<p className="muted">仮予算は未入力のまま登録します。候補の価格は自動採用しません。</p>}
        </fieldset>}
        {p.kind==='items'&&offerBudget(p.data)!==null&&(!p.blocked||p.candidate.adoptBudget)&&<div className="bulk-values">
          <label className="check-field"><input type="checkbox" checked={p.candidate.adoptBudget===true} disabled={disabled||changed||!enabled||(shoppingEntry&&p.action==='create'&&p.candidate.purchasePlanned!==true&&!p.candidate.adoptBudget)} onChange={e=>{setCandidates(old=>old.map((c,i)=>i===p.index?{...c,adoptBudget:e.target.checked}:c));setError('');setNotice('')}}/>この候補の金額を仮予算に採用する</label>
          <p>仮予算：{p.row?.data.estimatedPrice==null?'未入力':Number(p.row.data.estimatedPrice).toLocaleString('ja-JP')+'円'} → {offerBudget(p.data).amount.toLocaleString('ja-JP')}円{!offerBudget(p.data).complete?'（未確認費用を除く暫定額）':''}</p>
          <p className="muted">必要数量分の合計として採用します。ポイントは差し引かず、実額は変更しません。{!p.row?(shoppingEntry?'購入対象を選択したうえで採用すると、ホームの合計に含めます。':'購入対象に追加し、ホームの合計に含めます。'):'同一品目では1件だけ選択してください。'}</p>
        </div>}
        {p.candidate.priceOnly&&<fieldset className="editor-fields" disabled={disabled}><legend>金額から購入候補を作成</legend><label>品目名（新規の場合）<input value={p.candidate.data.name??''} onChange={e=>edit(p.index,'name',e.target.value)}/></label><label>商品名・型番（任意で詳細を入力）<input value={p.candidate.data.product??''} onChange={e=>edit(p.index,'product',e.target.value)}/></label><label>確認した金額（円）<input inputMode="numeric" value={p.candidate.data.price??''} onChange={e=>edit(p.index,'price',e.target.value)}/></label></fieldset>}
        {p.action==='supplement'&&!p.blocked&&<div className="bulk-values"><strong>追記後の購入候補メモ</strong>{p.patch.offers.filter((offer,i)=>offer.notes!==p.row.data.offers[i]?.notes).map(offer=><p key={offer.id} style={{whiteSpace:'pre-wrap'}}>{offer.notes}</p>)}<p className="muted">既存のメモは残します。追加情報に矛盾がないか確認してください。</p></div>}
        {p.differences?.length>0&&<div className="bulk-differences"><strong>既存情報との差分</strong>{p.differences.map(d=><div className="bulk-difference" key={d.key}><label className="check-field"><input type="checkbox" checked={d.apply} disabled={disabled||changed} onChange={e=>toggleDifference(p.index,d.key,e.target.checked)}/>{labels[d.key]}を{d.key==='notes'?'追記':'更新'}</label><p className="muted">現在：{d.before}</p><p>反映後：{d.after}</p></div>)}</div>}
        {['tasks','measurements','delivery','guides'].includes(p.kind)&&!p.blocked&&p.patch&&<div className="bulk-values"><strong>実際に反映する項目</strong>{Object.entries(p.patch).map(([key,value])=><p key={key}>{fieldLabel(p.kind,key)}：{value}</p>)}</div>}
        {p.kept?.length>0&&<p className="muted">保持する入力済み項目：{p.kept.map(k=>labels[k]).join('・')}</p>}
        <div className="bulk-values">{keys[p.kind].filter(k=>k!=='name'&&p.candidate.data[k]!=null&&p.candidate.data[k]!=='').map(k=><p key={k}>{fieldLabel(p.kind,k)}：{p.candidate.data[k]}</p>)}</div>
        <details id={priceReviewId+'-edit-'+p.index}><summary>候補を修正・元の文字を確認</summary><fieldset className="editor-fields" disabled={disabled}>
          <legend>{p.index+1}件目の{displayKind(p.kind)}</legend>
          {shoppingEntry&&p.kind==='items'&&!p.candidate.priceOnly&&!p.candidate.manualItem&&<p className="muted">名前と商品名・型番は必須です。型番が不明なら商品名を入力できます。価格は不明でも登録できます。</p>}
          {keys[p.kind].filter(k=>p.kind!=='items'||k!=='category'&&(!p.candidate.manualItem||!['name','product','price'].includes(k))).map(k=><label key={k}>{fieldLabel(p.kind,k)}{['notes','detail','impact'].includes(k)?<textarea rows={3} value={p.candidate.data[k]??''} onChange={e=>edit(p.index,k,e.target.value)}/>:<input inputMode={k==='phone'?'tel':['price','shipping','fees','discount','points','cost','amount'].includes(k)?'numeric':k==='url'?'url':undefined} value={p.candidate.data[k]??''} onChange={e=>edit(p.index,k,e.target.value)}/>}</label>)}
        </fieldset>{p.candidate.evidence&&<pre className="bulk-evidence">{p.candidate.evidence}</pre>}
        <button type="button" className="button secondary" disabled={disabled} onClick={()=>excludeCandidate(p.index)}>この候補を除外</button></details>
        {!p.blocked&&<button type="button" className="button primary bulk-register" disabled={disabled||!enabled||changed} onClick={()=>void apply([p.index])}>この候補を登録する</button>}
      </article>)}
    </>}
    <OcrPasteGuide/>
    <details open={candidates.length===0}><summary>Webページの文字を貼り付け・認識結果を修正</summary>
      <label>一括認識テキスト（貼り付け可）<textarea ref={rawInput} rows={6} maxLength={20000} value={raw} disabled={disabled} readOnly={rawContainsRegistered} onChange={e=>{if(rawContainsRegistered||!confirmReplacement())return;setRaw(e.target.value);setRawPending(Boolean(e.target.value.trim()));reset()}}/></label>
      {rawContainsRegistered?<><p className="muted">元の認識全文には登録済みの情報が含まれています。二重登録を防ぐため再抽出はできません。残りの候補を修正するか、別のページの文字・画像を追加してください。</p>
        <button type="button" className="button secondary" disabled={disabled} onClick={()=>{if(!window.confirm('登録済みの情報を含む認識全文と、未登録の候補・金額・文字・再試行待ちの画像を破棄して新しい入力を始めますか？ 共有ノートに登録済みの情報は残ります。'))return;reset();setRaw('');setRawPending(false);setRawContainsRegistered(false);setExtraText('');rawInput.current?.focus()}}>認識全文を破棄して新しい入力を始める</button></>:<p className="muted">Webページの文字を貼り付けて「候補を抽出する」を押してください。手続き・採寸・配送・生活情報は明示の見出しが必要です。</p>}
      <button type="button" className="button primary" disabled={disabled||rawContainsRegistered||!raw.trim()} onClick={()=>analyze()}>候補を抽出する</button>
    </details>

    {(candidates.length>0||unassigned.length>0||rawContainsRegistered||Boolean(extraText))&&<details>
      <summary>別のページの文字を追加</summary>
      <label>追加するページの文字<textarea ref={extraInput} rows={4} maxLength={20000} value={extraText} disabled={disabled} onChange={e=>setExtraText(e.target.value)}/></label>
      <p className="muted">追加した文字だけを分類します。これまでの候補と修正内容は残ります。</p>
      <button type="button" className="button secondary" disabled={disabled||!extraText.trim()} onClick={appendText}>候補に追加する</button>
    </details>}
    {unassigned.length>0&&<details><summary>自動分類できなかったテキスト（{unassigned.length}行）</summary><pre className="bulk-evidence">{unassigned.join('\n')}</pre><p className="muted">必要な情報は手動追加または既存の編集画面で登録してください。</p></details>}
    <details><summary>候補を手動で追加</summary>
    <div className="row bulk-controls">
      <button type="button" className="button secondary" disabled={disabled||candidates.length>=BULK_LIMIT} onClick={()=>add('contacts')}>連絡先候補を手動追加</button>
      <button type="button" className="button secondary" disabled={disabled||candidates.length>=BULK_LIMIT} onClick={()=>add('items')}>商品候補を手動追加</button>
      <button type="button" className="button secondary" disabled={disabled||candidates.length>=BULK_LIMIT} onClick={()=>add('tasks')}>手続き候補を手動追加</button>
      <button type="button" className="button secondary" disabled={disabled||candidates.length>=BULK_LIMIT} onClick={()=>add('measurements')}>採寸候補を手動追加</button>
      {!hideRetired&&<button type="button" className="button secondary" disabled={disabled||candidates.length>=BULK_LIMIT} onClick={()=>add('delivery')}>配送候補を手動追加</button>}
      <button type="button" className="button secondary" disabled={disabled||candidates.length>=BULK_LIMIT} onClick={()=>add('guides')}>生活情報候補を手動追加</button>
    </div>
    </details>
    {plan.length>0&&<div className="dialog-foot" aria-label="登録操作">
      {saveIssue&&<p role="alert" className="alert">{saveIssue}</p>}
      <p role="status" className="muted">{changed?'最新データと照合してください。':selected.length?(priceHints.length>0&&priceDestinations.some(({i})=>selected.includes(i))?'選択中の候補に未反映の金額があります。':selected.length+'件を共有ノートに登録します。'):eligible.length?'登録する候補にチェックを入れてください。':'登録先や入力内容を確認してください。'}</p>
      <button ref={registerButton} type="button" className="button primary" disabled={disabled||!enabled||changed||!selected.length} onClick={()=>void apply()}>{saving?'登録中…':`選択した ${selected.length} 件を登録`}</button>
    </div>}
  </Modal>
}
