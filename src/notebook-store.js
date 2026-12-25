import {collection,doc,documentId,getDocsFromServer,limit,onSnapshot,orderBy,query,runTransaction,serverTimestamp,startAfter} from 'firebase/firestore';
import {LIMITS,ORDER,CONSISTENCY,chronological,validateNotebookArchive} from './notebook-archive.js';

const idPattern=/^[a-zA-Z0-9_-]{1,100}$/;
function checkedId(value){if(typeof value!=='string'||!idPattern.test(value))throw Error('識別子が不正です');return value;}
function checkedText(value,max){if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw Error('入力内容を確認してください');return value.trim();}
// Shared implementation. Public entry points enforce environment and authenticated identity.
export function createNotebookStore(db,uid,format){
 if(typeof uid!=='string'||!uid)throw Error('ログインが必要です');
 const group=doc(db,'newlifeGroups/shared');
 const topics=collection(db,'newlifeGroups/shared/notebook');
 const member=snapshot=>{const ids=snapshot.exists()?snapshot.data().memberUids:null;return Array.isArray(ids)&&ids.length===2&&ids.every(id=>typeof id==='string')&&ids[0]!==ids[1]&&ids.includes(uid)};
 const checkMember=async tx=>{if(!member(await tx.get(group)))throw Error('連絡帳へのアクセス権がありません')};
 const checkAccess=()=>runTransaction(db,checkMember);
 const accessListeners=new Set();let accessState='pending',stopAccess=null;
 function publishAccess(state){accessState=state;for(const fn of [...accessListeners])fn(state)}
 let accessEpoch=0;
 function startAccess(){
  if(stopAccess)return;
  const epoch=++accessEpoch;
  stopAccess=onSnapshot(group,{includeMetadataChanges:true},snap=>{if(epoch===accessEpoch)publishAccess(snap.metadata.fromCache||snap.metadata.hasPendingWrites?'pending':member(snap)?'confirmed':'denied')},()=>{if(epoch===accessEpoch){stopAccess=null;publishAccess('denied')}});
 }
 function watchAccess(fn){
  accessListeners.add(fn);fn(accessState);startAccess();
  return ()=>{accessListeners.delete(fn);if(!accessListeners.size){++accessEpoch;stopAccess?.();stopAccess=null;accessState='pending'}};
 }
 async function refreshAccess(){
  // A rejected Firestore listener is terminal. Explicit retry must establish
  // fresh membership before restarting it, even if the backup panel is mounted.
  await checkAccess();
  ++accessEpoch;stopAccess?.();stopAccess=null;
  publishAccess('pending');if(accessListeners.size)startAccess();
 }
 async function readPage(source,before){
  await checkAccess();const snapshot=await getDocsFromServer(recent(source,before));await checkAccess();return rows(snapshot);
 }
 const topic=id=>doc(topics,checkedId(id));
 const messages=id=>collection(topic(id),'messages');
 const pageSize=100;
 const recent=(source,before)=>query(source,orderBy('createdAt','desc'),orderBy(documentId(),'desc'),...(before?[startAfter(before.createdAt,checkedId(before.id))]:[]),limit(pageSize));
 async function older(source,before,reverse=false){if(!before?.createdAt||typeof before.createdAt.toMillis!=='function')throw Error('履歴の取得位置を確認してください');const entries=await readPage(source,before);return {rows:reverse?entries.map(visibleMessage).reverse():entries,hasMore:entries.length===pageSize};}
 const rows=snapshot=>snapshot.docs.map(d=>({id:d.id,...d.data()}));
 const visibleMessage=row=>row.deleted?{...row,body:''}:row;
 const messageRef=(topicId,id)=>doc(messages(topicId),checkedId(id));
 // Do not present cache-only results as a completed server read.
 function subscribe(source,callback,onError,reverse=false,single=false){
  let active=true,memberReady=false,pageReady=false,entries=[],stopMember=()=>{},stopPage=()=>{};
  const publish=()=>{if(active)callback(memberReady&&pageReady?entries:[],{cached:!memberReady||!pageReady,pending:false})};
  const revoke=()=>{if(!active)return;active=false;entries=[];stopMember();stopPage();onError?.()};
  stopMember=watchAccess(state=>{if(!active)return;if(state==='denied'){revoke();return}memberReady=state==='confirmed';publish()});
  if(!active){stopMember();return ()=>{}}
  stopPage=onSnapshot(single?source:recent(source),{includeMetadataChanges:true},snapshot=>{if(!active)return;pageReady=!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites;if(pageReady){if(single&&!snapshot.exists()){revoke();return}entries=single?[{id:snapshot.id,...snapshot.data()}]:rows(snapshot);if(reverse)entries=entries.map(visibleMessage).reverse()}publish()},revoke);
  return ()=>{active=false;entries=[];stopMember();stopPage()};
 }
 async function insert(ref,fields,authorKey){
  return runTransaction(db,async tx=>{
   await checkMember(tx);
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
 // Explicit read-only backup from confirmed server pages; never an atomic cross-document snapshot.
 async function exportBackup(version=2){
  if(![1,2].includes(version))throw Error('未対応のバックアップ形式です');
  await checkAccess();
  const {topics:maxTopics,messages:maxMessages,bytes:maxBytes}=LIMITS;
  const source={projectId:db.app.options.projectId,groupPath:'newlifeGroups/shared',namespace:'notebook'};
  let messageCount=0,bytes=0;
  const encoder=new TextEncoder(),backup={format,version,consistency:CONSISTENCY,order:ORDER,exportedAt:new Date().toISOString(),exportedBy:uid,source,topics:[]};
  const account=value=>{if(typeof value!=='string'||!value||value.length>128)throw Error('投稿者情報が不正です');return value};
  const stamp=value=>{if(!Number.isSafeInteger(value?.seconds)||!Number.isInteger(value?.nanoseconds)||value.nanoseconds<0||value.nanoseconds>=1e9)throw Error('日時が不正です');return {seconds:value.seconds,nanoseconds:value.nanoseconds}};
  const exactText=(value,max)=>{checkedText(value,max);if(value.length>max)throw Error('入力内容を確認してください');return value};
  function charge(value){bytes+=encoder.encode(JSON.stringify(value)).length;if(bytes>maxBytes)throw Error('連絡帳のバックアップ容量上限を超えています')}
  async function* all(source){
   let before;const seen=new Set();
   while(true){
    const entries=rows(await getDocsFromServer(recent(source,before)));
    for(const entry of entries){if(seen.has(entry.id))throw Error('履歴が重複しました。再試行してください');seen.add(checkedId(entry.id));yield entry}
    if(entries.length<pageSize)return;before=entries.at(-1);
   }
  }
  for await(const entry of all(topics)){
   if(backup.topics.length>=maxTopics)throw Error('テーマ数の上限を超えています');
   const record={id:checkedId(entry.id),name:exactText(entry.name,80),createdBy:account(entry.createdBy),createdAt:stamp(entry.createdAt),messages:[]};
   const renamed=['nameRevision','nameUpdatedBy','nameUpdatedAt'].some(key=>Object.hasOwn(entry,key));
   if(version===1&&renamed)throw Error('名称変更済みのテーマがあるため、旧形式のバックアップは出力できません');
   if(version===2)Object.assign(record,renamed?{nameRevision:entry.nameRevision,nameUpdatedBy:account(entry.nameUpdatedBy),nameUpdatedAt:stamp(entry.nameUpdatedAt)}:{nameRevision:0,nameUpdatedBy:null,nameUpdatedAt:null});
   charge(record);
   for await(const msg of all(messages(entry.id))){
    if(++messageCount>maxMessages)throw Error('投稿数の上限を超えています');
    const changed=['revision','deleted','updatedAt'].some(key=>Object.hasOwn(msg,key));
    if(version===1&&changed)throw Error('編集・削除済みの投稿があるため、旧形式のバックアップは出力できません');
    const data={id:checkedId(msg.id),body:exactText(msg.body,4000),author:account(msg.author),createdAt:stamp(msg.createdAt)};
    if(version===2)Object.assign(data,changed?{revision:msg.revision,deleted:msg.deleted,updatedAt:stamp(msg.updatedAt)}:{revision:0,deleted:false,updatedAt:null},{recipient:msg.recipient??null,readAt:msg.readAt?stamp(msg.readAt):null,handledAt:msg.handledAt?stamp(msg.handledAt):null});
    charge(data);record.messages.push(data)
   }
   record.messages.sort(chronological);backup.topics.push(record)
  }
  backup.topics.sort(chronological);
  const json=JSON.stringify(backup);
  if(encoder.encode(json).length>maxBytes)throw Error('連絡帳のバックアップ容量上限を超えています');
  validateNotebookArchive(json,source,format);await checkAccess();return json;
 }
 return {
  exportBackup,checkAccess,watchAccess,refreshAccess,
  async renameTopic(id,name,expectedRevision){
   const ref=topic(id),next=checkedText(name,80);
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER)throw Error('テーマの更新版が不正です');
   return runTransaction(db,async tx=>{
    await checkMember(tx);
    const snapshot=await tx.get(ref);
    if(!snapshot.exists())throw Error('テーマがありません');
    const previous=snapshot.data(),revision=Object.hasOwn(previous,'nameRevision')?previous.nameRevision:0;
    if(!Number.isSafeInteger(revision)||revision!==expectedRevision)throw Error('他の端末でテーマ名が変更されました。開き直してください');
    if(previous.name===next)return revision;
    tx.update(ref,{name:next,nameRevision:revision+1,nameUpdatedBy:uid,nameUpdatedAt:serverTimestamp()});
    return revision+1;
   });
  },
  async changeMessage(topicId,id,expectedRevision,action,body){
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0||expectedRevision>=Number.MAX_SAFE_INTEGER||!['edit','delete','restore'].includes(action))throw Error('変更内容を確認してください');
   const ref=messageRef(topicId,id),value=action==='edit'?checkedText(body,4000):null;
   return runTransaction(db,async tx=>{
    await checkMember(tx);
    const snapshot=await tx.get(ref);if(!snapshot.exists())throw Error('投稿が見つかりません');
    const current=snapshot.data(),revision=current.revision??0,deleted=current.deleted??false;
    if(current.author!==uid)throw Error('自分の投稿のみ変更できます');
    if(revision!==expectedRevision)throw Error('他の端末で投稿が変更されました。開き直してください');
    if(action==='restore'?!deleted:deleted)throw Error('投稿の状態が変化しました');
    if(action==='edit'&&current.body===value)return revision;
    const patch={revision:revision+1,updatedAt:serverTimestamp(),deleted:action==='edit'?false:action==='delete'};
    if(action==='edit')patch.body=value;
    tx.update(ref,patch);return patch.revision;
   });
  },
  createTopic:(id,name)=>insert(topic(id),{name:checkedText(name,80)},'createdBy'),
  async send(topicId,id,body,recipient){
   let target=null;
   if(recipient==='other'){
    target=await runTransaction(db,async tx=>{const snap=await tx.get(group);if(!member(snap))throw Error('連絡帳へのアクセス権がありません');return snap.data().memberUids.find(m=>m!==uid)});
   }else if(recipient)throw Error('宛先を確認してください');
   return insert(doc(messages(topicId),checkedId(id)),{body:checkedText(body,4000),...(target?{recipient:target}:{})},'author');
  },
  async acknowledge(topicId,id,field){
   if(!['read','handled'].includes(field))throw Error('確認内容を確認してください');
   const ref=messageRef(topicId,id),key=field==='read'?'readAt':'handledAt';
   return runTransaction(db,async tx=>{
    await checkMember(tx);
    const snapshot=await tx.get(ref);if(!snapshot.exists())throw Error('投稿が見つかりません');
    const current=snapshot.data();
    if(current.recipient!==uid||current.deleted)throw Error('自分宛の投稿のみ確認できます');
    if(current[key])return false;
    tx.update(ref,{[key]:serverTimestamp()});return true;
   });
  },
  subscribeAttention(callback,onError){
   let topicsRows=[],byTopic=new Map(),stops=new Map(),active=true;
   const publish=()=>{if(!active)return;callback(topicsRows.flatMap(t=>(byTopic.get(t.id)??[]).filter(m=>!m.deleted&&m.author!==uid&&m.recipient===uid&&(!m.readAt||!m.handledAt)).map(m=>({topic:t.id,id:m.id,theme:t.name,unread:!m.readAt,unhandled:!m.handledAt}))))};
   const stopTopics=subscribe(topics,(rows,state)=>{if(state.cached)return;topicsRows=rows;const ids=new Set(rows.map(r=>r.id));for(const [id,stop] of stops)if(!ids.has(id)){stop();stops.delete(id);byTopic.delete(id)}for(const t of rows)if(!stops.has(t.id))stops.set(t.id,subscribe(messages(t.id),(msgs,st)=>{if(st.cached)return;byTopic.set(t.id,msgs.map(visibleMessage));publish()},onError,true));publish()},onError);
   return ()=>{active=false;stopTopics();for(const stop of stops.values())stop()};
  },
  async readMessage(topicId,id){
   const ref=messageRef(topicId,id);
   return runTransaction(db,async tx=>{
    await checkMember(tx);
    const snapshot=await tx.get(ref);
    if(!snapshot.exists())throw Error('投稿が見つかりません');
    return visibleMessage({id:snapshot.id,...snapshot.data()});
   });
  },
  async readTopics(){return readPage(topics);},
  async readMessages(topicId){return (await readPage(messages(topicId))).map(visibleMessage).reverse();},
  readOlderTopics:before=>older(topics,before),
  readOlderMessages:(topicId,before)=>older(messages(topicId),before,true),
  subscribeTopic(id,callback,onError){return subscribe(topic(id),callback,onError,false,true);},
  subscribeTopics(callback,onError){return subscribe(topics,callback,onError);},
  subscribeMessage(topicId,id,callback,onError){return subscribe(messageRef(topicId,id),(entries,state)=>callback(entries.map(visibleMessage),state),onError,false,true);},
  subscribeMessages(topicId,callback,onError){return subscribe(messages(topicId),callback,onError,true);}
 };
}
