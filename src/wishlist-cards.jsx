import {useSpecialTrash,SpecialTrashControls,SpecialTrashCheck} from './special-trash-selection.jsx';
import {useEffect,useMemo,useRef,useState} from 'react';
import {hasActual,hasEstimate,isWishlistItem,isBoughtItem,safeUrl} from './model.js';
import {categoryNameForList,categoryEntries} from './list-organize.js';
import {CategoryManager} from './list-organize.jsx';
import {ItemPhoto} from './item-thumbnail.jsx';
import {normalizeSearch,searchTerms,createListSearchMatcher} from './list-search.js';
const matchesSearch=createListSearchMatcher();
import './wishlist-cards.css';
const yen=n=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(n);
export function WishlistCards({rows,meta,edit,add,enabled,onDelete,view,patchView,saveCategoryLayout,saveBatch,demo=false}){
 const [mode,setMode]=useState('wish'),[category,setCategory]=useState(''),[search,setSearch]=useState(''),[page,setPage]=useState(0);
 const nameOf=useMemo(()=>categoryNameForList('items',meta),[meta]);
 const scoped=useMemo(()=>rows.filter(r=>!r.deleted&&(mode==='wish'?isWishlistItem(r.data):isBoughtItem(r.data))),[rows,mode]);
 // The same item category registry is used by goods and wishlist; declared empty categories remain selectable.
 const categories=useMemo(()=>categoryEntries('items',scoped,meta).map(e=>e.name),[scoped,meta]);
 // Same search as the other lists: space-separated terms are ANDed and
 // every recorded field (店舗・メーカー・メモ・金額など) is searchable.
 // The previous single-string match over name/category/product returned
 // zero hits for 「デスクライト 家具」 or a remembered price.
 const terms=searchTerms(normalizeSearch(search));
 const filtered=scoped.filter(r=>(!category||nameOf(r.data)===category)&&(!terms.length||matchesSearch(r.data,nameOf(r.data),terms)));
 const amount=r=>mode==='wish'?(hasEstimate(r.data)?Number(r.data.estimatedPrice):null):(hasActual(r.data)?r.data.actualPrice:null);
 const total=filtered.reduce((n,r)=>n+(amount(r)??0),0),unknown=filtered.filter(r=>amount(r)===null).length;
 const last=Math.max(0,Math.ceil(filtered.length/20)-1),current=Math.min(page,last);
 const displayed=filtered.slice(current*20,current*20+20);
 const trash=useSpecialTrash(displayed,JSON.stringify([mode,category,search,current]));
 const switchMode=value=>{setMode(value);setCategory('');setSearch('');setPage(0)};
 const statusRef=useRef(null),focusAfterPage=useRef(false);
 useEffect(()=>{if(focusAfterPage.current){focusAfterPage.current=false;statusRef.current?.focus({preventScroll:true});statusRef.current?.scrollIntoView({block:'center'})}},[page]);
 const movePage=next=>{focusAfterPage.current=true;setPage(next)};
 const create=()=>{if(mode!=='wish')switchMode('wish');add(category&&mode==='wish'?{category:category==='未分類'?'':category}:undefined)};
 return <section className="wishlist-screen" aria-label="ほしい物リスト"><div className="section-title"><h2>ほしい物</h2><button type="button" className="button secondary" onClick={()=>patchView({status:'goods',search:'',group:'',page:0,layout:'flat'})}>購入・所有品へ</button></div>
 <section className="wish-total" aria-label="表示中の合計金額"><p>{mode==='wish'?'ほしい物の見積合計':'買った物の実額合計'}</p><strong>{yen(total)}</strong><p>{filtered.length}件{unknown?' ／ 金額未入力 '+unknown+'件を除く':''}</p>{mode==='wish'&&<p className="muted">購入予算には含めません。</p>}</section>
 <div className="wish-switch" role="group" aria-label="ほしい物・買った物の切替">{[['wish','ほしい物'],['bought','買った物']].map(([key,label])=><button className="button secondary" key={key} type="button" aria-pressed={mode===key} onClick={()=>switchMode(key)}>{label}</button>)}</div>
 <p className="muted">{mode==='wish'?'商品名を登録し、あとから購入計画へ移せます。所有のみの記録は「購入・所有品へ」から確認できます。':'購入・受取済みまたは実額のある記録です。実額も受取・購入記録もない所有品や注文待ちは含めません。'}</p>
 <input type="search" aria-label="ほしい物を検索" placeholder="商品名・分類・型番・金額など" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/>
 <div className="wish-chips" role="group" aria-label="ほしい物の分類" tabIndex={0}>{['',...categories].map(c=><button className="button secondary" type="button" key={c} aria-pressed={category===c} onClick={()=>{setCategory(c);setPage(0)}}>{c||'すべて'}</button>)}</div>
 <p className="muted">分類の編集では購入・所有品も含む全品目数を表示します。</p>
 <CategoryManager kind="items" rows={rows} meta={meta} enabled={enabled} save={saveCategoryLayout} summaryLabel="＋ 分類を追加・編集" afterSave={()=>{setCategory('');setPage(0)}}/>
 {!filtered.length&&<section className="record" aria-label="買い物の検索結果"><p>{scoped.length?'条件に一致する項目がありません。':mode==='wish'?'条件に一致する項目がありません。':'買った物はまだありません。'}</p>{mode==='wish'&&!scoped.length&&<p>まずは気になる物を1件登録しましょう。</p>}{(search||category)&&<button type="button" className="button secondary" onClick={()=>{setSearch('');setCategory('');setPage(0)}}>絞り込みを解除</button>}</section>}
 {filtered.length>0&&<p ref={statusRef} tabIndex={-1} className="muted" role="status">{current*20+1}〜{current*20+displayed.length} / {filtered.length} 件</p>}
 <SpecialTrashControls state={trash} rows={displayed} saveBatch={saveBatch} enabled={enabled} busy={!enabled} demo={demo}/>
 <div className="record-list wish-grid">{displayed.map(row=>{const d=row.data,url=safeUrl(d.url);if(trash.selecting)return <article className="record" key={row.key}><SpecialTrashCheck row={row} state={trash} title={d.name||'無題'} enabled={enabled}/><p className="muted">{nameOf(d)} ／ {amount(row)===null?'金額未入力':yen(amount(row))}</p></article>;return <article className="wish-card" key={row.key}><button className="wish-card-edit" type="button" disabled={!enabled} aria-label={(d.name||'無題')+'を編集'} onClick={()=>edit(row)}><ItemPhoto key={d.thumbnail??""} value={d.thumbnail} placeholder={<span className="wish-placeholder" aria-hidden="true">{d.thumbnail?"画像を表示できません":"画像なし"}</span>}/><span className="muted">{nameOf(d)}</span><strong>{d.name||'無題'}</strong><span>{amount(row)===null?'金額未入力':yen(amount(row))}</span></button><div className="wish-card-actions">{url&&<a href={url} target="_blank" rel="noopener noreferrer">商品ページ ↗</a>}<button type="button" className="button text-danger" disabled={!enabled} onClick={()=>onDelete(row)} aria-label={(d.name||'無題')+'をゴミ箱へ移動'}>削除</button></div></article>})}</div>
 {last>0&&<div className="list-pagination"><button className="button secondary" disabled={!current} onClick={()=>movePage(current-1)}>前の20件</button><span>{current+1} / {last+1}</span><button className="button secondary" disabled={current===last} onClick={()=>movePage(current+1)}>次の20件</button></div>}
 <button className="button primary wish-add" type="button" disabled={!enabled} onClick={create}>＋ ほしい物に追加</button>
 <details><summary>購入・分類の詳細管理</summary><button type="button" className="button secondary" onClick={()=>patchView({status:'goods',search:'',group:'',page:0,layout:'flat'})}>購入・所有品の管理を開く</button></details>
 </section>
}
