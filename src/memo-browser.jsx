import {useEffect,useMemo,useRef,useState} from 'react';
import {safeUrl} from './model.js';
import {categoryNameForList} from './list-organize.js';
import {normalizeSearch,searchTerms,createListSearchMatcher} from './list-search.js';
import './memo-browser.css';

const matches=createListSearchMatcher();
const order=(a,b)=>(b.updatedAt?.toMillis?.()??0)-(a.updatedAt?.toMillis?.()??0);
export function MemoBrowser({rows,meta,open,add,disabled,hideHeading=false,openContracts=null}){
 const [category,setCategory]=useState(''),[kind,setKind]=useState('all'),[query,setQuery]=useState(''),[page,setPage]=useState(0);
 const categoryOf=useMemo(()=>categoryNameForList('guides',meta),[meta]);
 const categories=useMemo(()=>[...new Set(rows.map(r=>categoryOf(r.data)))].sort((a,b)=>a.localeCompare(b,'ja')),[rows,categoryOf]);
 const selected=categories.includes(category)?category:'';
 const filtered=useMemo(()=>{const terms=searchTerms(normalizeSearch(query));return rows.filter(({data})=>(!selected||categoryOf(data)===selected)&&(kind==='all'||Boolean(safeUrl(data.url))===(kind==='links'))&&(!terms.length||matches(data,categoryOf(data),terms))).sort(order)},[rows,selected,categoryOf,kind,query]);
 const max=Math.max(0,Math.ceil(filtered.length/20)-1),current=Math.min(page,max);
 function reset(){setCategory('');setKind('all');setQuery('');setPage(0)}
 const statusRef=useRef(null),focusAfterPage=useRef(false);
 useEffect(()=>{if(focusAfterPage.current){focusAfterPage.current=false;statusRef.current?.focus({preventScroll:true});statusRef.current?.scrollIntoView({block:'center'})}},[page]);
 const movePage=next=>{focusAfterPage.current=true;setPage(next)};
 return <section className="concept-card memo-browser" aria-label="メモ・リンク">
  <div className="concept-heading">{!hideHeading&&<h3>メモ・リンク</h3>}<button type="button" disabled={disabled} onClick={()=>add('memo-guide')}>＋ メモを追加</button></div>
  <p className="concept-muted">契約・保険・保証の期限の正本は「保険・契約・保証」です。ここは参照メモで、期限は管理しません。</p>{openContracts&&<button type="button" className="concept-line" onClick={openContracts}><span>保険・契約・保証の期限を見る</span>›</button>}
  <div className="memo-filters" role="group" aria-label="メモの表示種類">{[['all','すべて'],['notes','メモ'],['links','リンク']].map(([value,label])=><button type="button" className="button secondary" key={value} aria-pressed={kind===value} onClick={()=>{setKind(value);setPage(0)}}>{label}</button>)}</div>
  <input type="search" aria-label="メモ・リンク内を検索" placeholder="タイトル・本文・分類・URL" value={query} onChange={e=>{setQuery(e.target.value);setPage(0)}}/>
  <label>メモの分類<select value={selected} onChange={e=>{setCategory(e.target.value);setPage(0)}}><option value="">すべての分類</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
  <p ref={statusRef} tabIndex={-1} className="concept-muted" role="status">{filtered.length?current*20+1+'〜'+Math.min(filtered.length,current*20+20)+' / '+filtered.length+'件':filtered.length+'件'}</p>
  {!filtered.length&&<><p>{rows.length?'条件に一致するメモはありません。':'メモや参照リンクを保存できます。'}</p>{rows.length>0&&<button type="button" className="button secondary" onClick={reset}>メモの絞り込みを解除</button>}</>}
  <div className="memo-entries">{filtered.slice(current*20,current*20+20).map(row=>{const d=row.data,url=safeUrl(d.url),body=typeof d.detail==='string'?d.detail:'';return <article className="memo-entry" key={row.key}>
   <span className="concept-muted">{categoryOf(d)}</span>
   <button type="button" className="concept-line memo-title" aria-label={(d.title||'無題')+'を編集'} onClick={()=>open('guides',row,'guide-memo')}><strong>{d.title||'無題'}</strong><span aria-hidden="true">›</span></button>
   {body&&<details><summary>本文を読む</summary><p className="memo-body">{body}</p></details>}
   {url&&<a className="memo-link" href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={(d.title||'無題')+'のリンクを開く'}>{new URL(url).hostname} ↗</a>}
  </article>})}</div>
  {max>0&&<div className="list-pagination"><button type="button" className="button secondary" disabled={!current} onClick={()=>movePage(current-1)}>前の20件</button><span>{current+1} / {max+1}</span><button type="button" className="button secondary" disabled={current===max} onClick={()=>movePage(current+1)}>次の20件</button></div>}
  <button type="button" className="concept-line" onClick={()=>open('guides',undefined,'guide-memo')}><span>分類の編集・詳細管理</span>›</button>
 </section>
}
