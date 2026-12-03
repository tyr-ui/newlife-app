import {useState} from 'react';

export const ocrPastePrompt=[
 '添付画像に実際に表示されている情報だけを、新生活ノートに貼り付けるためのテキストに変換してください。',
 '画像にない情報・価格・型番を推測しないでください。不明な項目は行ごと省略してください。',
 '商品ごと、連絡先ごとに1ブロックとし、空行で区切ってください。',
 '商品は「商品名: 」から開始し、必要なら「型番: 」「メーカー: 」「販売店: 」「税込価格: 」「送料: 」「設置費: 」「獲得予定ポイント: 」「備考: 」を別々の行で記載してください。',
 'セット価格と単品価格、通常価格と販売価格、送料と商品価格を混同しないでください。価格の対応が不明なら税込価格の行を省略し、備考にその旨を記載してください。',
 '連絡先は「連絡先名: 」から開始し、「電話番号: 」「受付時間: 」「住所: 」「メール: 」「URL: 」を確認できる範囲で別々の行に記載してください。',
 '金額は円単位の整数とし、価格の確定ができない場合は空欄にしてください。',
 '見出し、Markdown、コードフェンス、説明文は付けず、取り込み用テキストだけを出力してください。'
].join('\n');

export function OcrPasteGuide(){
 const [message,setMessage]=useState('');
 async function copy(){
  try{await navigator.clipboard.writeText(ocrPastePrompt);setMessage('指示文をコピーしました。');}
  catch{setMessage('コピーできない場合は下の指示文を長押しして選択・コピーしてください。');}
 }
 return <details>
  <summary>ChatGPTなどで画像を読み取って取り込む方法</summary>
  <p className="muted">端末内OCRで読めない画像は、別のAIで文字に変換して貼り付けられます。アプリから画像や既存データをAIに送ることはありません。外部AIへの画像添付はご自身で判断し、個人情報が写った画像は避けてください。AIの利用枠・契約条件は別途適用されます。</p>
  <button type="button" className="button secondary" onClick={()=>void copy()}>画像認識の指示文をコピー</button>
  <label>画像認識の指示文<textarea readOnly rows={5} value={ocrPastePrompt}/></label>
  {message&&<p role="status">{message}</p>}
  <p className="muted">AIのチャットに指示文と画像を送信し、返ってきた文字だけを下の一括認識テキストに貼り付けて候補を抽出します。保存前に原本と照合してください。</p>
 </details>;
}
