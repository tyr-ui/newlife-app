import {paddleEnabled} from './paddle-ocr-loader.js';

export function OcrEngineChoice({value,onChange,disabled,priceOnly=false}){
 if(!paddleEnabled)return null;
 return <>
  <label>読み取り方式<select value={priceOnly?'standard':value} disabled={disabled||priceOnly} onChange={e=>onChange(e.target.value)}>
   <option value="standard">通常読み取り（高速）</option>
   <option value="paddle">高精度読み取り（試験版）</option>
  </select></label>
  {priceOnly?<p className="muted">金額だけの読み取りは通常方式を使用します。</p>:value==='paddle'&&<p className="muted">初回は認識資材の取得に時間と通信量がかかります。Wi-Fiでの利用をおすすめします。画像は端末内で処理します。失敗時は通常読み取りに切り替えて再試行できます。</p>}
 </>;
}
