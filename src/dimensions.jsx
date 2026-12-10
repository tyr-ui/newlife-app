import {useId,useState} from 'react';
import {clearance,lengthMm,measurementLength} from './dimensions.js';

const format=n=>new Intl.NumberFormat('ja-JP',{maximumFractionDigits:3}).format(n)+' mm';
const empty=()=>({key:'',unit:'cm',byUnit:{}});
const axes=['幅','奥行き','高さ'];
export function DimensionCheck({rows=[]}) {
  const hintId=useId();
  const [inputs,setInputs]=useState(()=>axes.map(empty));
  const options=rows.filter(row=>measurementLength(row)!==null);
  const patch=(i,key,value)=>setInputs(old=>old.map((input,j)=>j===i?{...input,[key]:value}:input));
  const patchLength=(i,key,value)=>setInputs(old=>old.map((input,j)=>j===i?{
    ...input,byUnit:{...input.byUnit,[input.unit]:{...input.byUnit[input.unit],[key]:value}},
  }:input));
  return <details className="purchase-edit-section">
    <summary>採寸と商品寸法を照合</summary>
    <p className="muted">採寸で確認済みの単一寸法（mm・cm・m）を選び、商品の外寸と必要な追加余裕の合計を入力します。梱包寸法、曲がり角、放熱、扉の開閉、配線などは別に確認してください。搬入・設置の可否を保証しません。</p>
    {options.length>0&&<p className="muted">入力は単位ごとに保持します。単位を変えても数値は換算されません。</p>}
    {!options.length&&<p className="muted">照合可能な採寸がありません。「その他 → 採寸」で数値・単位・確認済みを登録してください。</p>}
    {options.length>0&&inputs.map((input,i)=>{
      const row=options.find(row=>row.key===input.key);
      const {product='',extra=''}=input.byUnit[input.unit]??{};
      const result=clearance(row,product,input.unit,extra);
      const productInvalid=!result&&product.trim()!==''&&lengthMm(product,input.unit)===null;
      const extraInvalid=!result&&extra.trim()!==''&&lengthMm(extra,input.unit,{allowZero:true})===null;
      const missingMargin=Boolean(row)&&product.trim()!==''&&!productInvalid&&extra.trim()==='';
      const sizeHint=hintId+'-size-'+i,marginHint=hintId+'-margin-'+i;
      return <fieldset className="editor-fields dimension-axis" key={i}>
        <legend>{axes[i]}</legend>
        <label>{axes[i]}に対応する採寸<select value={row?input.key:''} onChange={e=>patch(i,'key',e.target.value)}>
          <option value="">選択してください</option>
          {options.map(row=><option key={row.key} value={row.key}>{row.data.title} / {row.data.area||'場所未設定'} / {row.data.answer} {row.data.unit}</option>)}
        </select></label>
        <label>{axes[i]}の商品寸法<input type="text" inputMode="decimal" aria-invalid={productInvalid||undefined} aria-describedby={productInvalid?sizeHint:undefined} value={product} onChange={e=>patchLength(i,'product',e.target.value)}/></label>
        {productInvalid&&<p id={sizeHint} className="muted">商品寸法は単位や範囲を付けず、0より大きい数値（小数3桁まで）を1つ入力してください。</p>}
        <label>{axes[i]}の入力単位<select value={input.unit} onChange={e=>patch(i,'unit',e.target.value)}><option>cm</option><option>mm</option><option>m</option></select></label>
        <label>{axes[i]}に必要な追加余裕（{input.unit}）<input type="text" inputMode="decimal" aria-invalid={extraInvalid||undefined} aria-describedby={extraInvalid||missingMargin?marginHint:undefined} placeholder="余裕なしの場合も0を入力" value={extra} onChange={e=>patchLength(i,'extra',e.target.value)}/></label>
        {extraInvalid&&<p id={marginHint} className="muted">追加余裕は0以上の数値（小数3桁まで）を1つ入力してください。</p>}
        {missingMargin&&<p id={marginHint} className="muted">追加余裕が必要な場合はその数値を、不要なら0を入力してください。</p>}
        {result?<p role="status">採寸 {format(result.available)} ／ 必要 {format(result.required)}<br/>{result.difference>0?'寸法上の余裕 '+format(result.difference):result.difference<0?'寸法不足 '+format(-result.difference):'余裕なし（要確認）'}</p>:!productInvalid&&!extraInvalid&&!missingMargin&&<p className="muted">採寸・商品寸法・追加余裕を確認してください。</p>}
      </fieldset>;
    })}
    <p className="muted">この照合は一時的な計算です。入力や判定を共有ノートへ保存・反映しません。</p>
  </details>;
}
