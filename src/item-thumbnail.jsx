import {useEffect,useRef,useState} from 'react';
import {safeThumbnail,THUMBNAIL_BYTES} from './model.js';
import './wishlist-cards.css';
export async function makeItemThumbnail(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('12 MiB以下のJPEG・PNG・WebPを選択してください。');
 const src=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=src;await image.decode();
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>16_000_000)throw Error('画像は1,600万画素以下にしてください。');
  const canvas=document.createElement('canvas'),scale=Math.min(1,256/Math.max(image.naturalWidth,image.naturalHeight));
  canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('画像を処理できません。');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const q of [.75,.55,.35,.2]){const result=canvas.toDataURL('image/jpeg',q);if(result.length<=THUMBNAIL_BYTES&&safeThumbnail(result))return result}
  throw Error('小さな画像を選び直してください。');
 }finally{URL.revokeObjectURL(src)}
}
// A failed decode affects only the preview, never the saved record or its other actions.
export function ItemPhoto({value,alt='',className,placeholder=null}){
 const src=safeThumbnail(value),[failed,setFailed]=useState(null);
 if(!src||failed===src)return placeholder;
 return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" onError={()=>setFailed(src)}/>;
}
export function ItemThumbnail({value,onChange,onPending,disabled}){
 const [pending,setPending]=useState(false),[error,setError]=useState(''),mounted=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 async function pick(event){const file=event.target.files?.[0];event.target.value='';if(!file||pending||disabled)return;setPending(true);setError('');onPending(true);
  try{const result=await makeItemThumbnail(file);if(mounted.current)onChange(result)}catch(e){if(mounted.current)setError(e.message||'画像を読み込めません。')}finally{if(mounted.current){setPending(false);onPending(false)}}
 }
 return <section className="item-thumbnail-editor" aria-label="商品写真">{value&&<ItemPhoto key={value} value={value} alt="登録する商品写真" placeholder={<p className="muted">写真を表示できません。必要に応じて差し替えてください。</p>}/>}<label>商品写真を選択<input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending||disabled} onChange={pick}/></label><p className="muted">端末内で最大256pxのJPEG（16 KiB以下）に縮小し、共有品目に保存します。元画像・位置情報は保存しません。</p>{value&&<button type="button" className="button secondary" disabled={pending||disabled} onClick={()=>onChange('')}>商品写真を削除</button>}{pending&&<p role="status">写真を縮小中…</p>}{error&&<p role="alert" className="alert">{error}</p>}</section>
}
