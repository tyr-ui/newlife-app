import {collection,doc,documentId,getDocsFromServer,limit,onSnapshot,orderBy,query,runTransaction,serverTimestamp,startAfter} from 'firebase/firestore';

const idPattern=/^[a-zA-Z0-9_-]{1,100}$/;
function checkedId(value){if(typeof value!=='string'||!idPattern.test(value))throw Error('識別子が不正です');return value;}
function checkedText(value,max){if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw Error('入力内容を確認してください');return value.trim();}
// Only a separate, emulator-only trial namespace. No production records integration.
export function createTrialNotebook(db,uid){
 if(typeof uid!=='string'||!uid)throw Error('ログインが必要です');
 const topics=collection(db,'newlifeGroups/shared/notebookTrial');
 const topic=id=>doc(topics,checkedId(id));
 const messages=id=>collection(topic(id),'messages');
 const pageSize=100;
 const recent=(source,before)=>query(source,orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(before?[startAfter(before.createdAt,checkedId(before.id))]:[]),limit(pageSize));
 async function older(source,before,reverse=false){if(!before?.createdAt||typeof before.createdAt.toMillis!=='function')throw Error('履歴の取得位置を確認してください');const entries=rows(await getDocsFromServer(recent(source,before)));return {rows:reverse?entries.reverse():entries,hasMore:entries.length===pageSize};}
 const rows=snapshot=>snapshot.docs.map(d=>({id:d.id,...d.data()}));
 // Do not present cache-only results as a completed server read.
 function subscribe(source,callback,onError,reverse=false){return onSnapshot(recent(source),{includeMetadataChanges:true},snapshot=>{const entries=rows(snapshot);callback(reverse?entries.reverse():entries,{cached:snapshot.metadata.fromCache,pending:snapshot.metadata.hasPendingWrites});},onError);}
 async function insert(ref,fields,authorKey){
  return runTransaction(db,async tx=>{
   const current=await tx.get(ref);
   if(current.exists()){
    const existing=current.data();
    if(existing[authorKey]===uid&&Object.entries(fields).every(([key,value])=>existing[key]===value))return ref.id;
    throw Error('同じ識別子が使用されています');
   }
   tx.set(ref,{...fields,[authorKey]:uid,createdAt:serverTimestamp()});
   return ref.id;
  });
 }
 return {
  createTopic:(id,name)=>insert(topic(id),{name:checkedText(name,80)},'createdBy'),
  send:(topicId,id,body)=>insert(doc(messages(topicId),checkedId(id)),{body:checkedText(body,4000)},'author'),
  async readTopics(){return rows(await getDocsFromServer(recent(topics)));},
  async readMessages(topicId){return rows(await getDocsFromServer(recent(messages(topicId)))).reverse();},
  readOlderTopics:before=>older(topics,before),
  readOlderMessages:(topicId,before)=>older(messages(topicId),before,true),
  subscribeTopics(callback,onError){return subscribe(topics,callback,onError);},
  subscribeMessages(topicId,callback,onError){return subscribe(messages(topicId),callback,onError,true);}
 };
}
