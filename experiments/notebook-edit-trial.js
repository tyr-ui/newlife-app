import {doc,onSnapshot,runTransaction,serverTimestamp} from 'firebase/firestore';
// This adapter must never target the real app; the only caller is an isolated test.
export function createNotebookEditTrial(db,uid){
 if(db.app.options.projectId!=='demo-newlife-notebook-edit'||!['trial-a','trial-b','outsider'].includes(uid))throw Error('隔離試験専用です');
 const group=doc(db,'newlifeGroups/shared');
 const isMember=snapshot=>{const members=snapshot.exists()?snapshot.data().memberUids:null;return Array.isArray(members)&&members.length===2&&members[0]!==members[1]&&members.includes(uid)};
 // One group listener per adapter/session, shared by all open post subscriptions.
 const listeners=new Set();let memberState='pending',stopMembership=null;
 function notifyMembership(state){
  memberState=state;for(const fn of [...listeners])fn(state);
 }
 function watchMembership(fn){
  listeners.add(fn);fn(memberState);
  if(!stopMembership){
   stopMembership=onSnapshot(group,{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){notifyMembership('pending');return}
    notifyMembership(isMember(snapshot)?'confirmed':'denied');
   },()=>notifyMembership('denied'));
  }
  return ()=>{listeners.delete(fn);if(!listeners.size){stopMembership?.();stopMembership=null;memberState='pending'}};
 }
 const reference=id=>{if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))throw Error('識別子が不正です');return doc(db,'newlifeGroups/shared/notebookEditTrial',id)};
 const bodyText=value=>{if(typeof value!=='string'||!value.trim()||value.trim().length>4000)throw Error('投稿内容を確認してください');return value.trim()};
 return {
  async create(id,body){
   const ref=reference(id),value=bodyText(body);
   return runTransaction(db,async tx=>{
    const current=await tx.get(ref);if(current.exists())throw Error('同じ識別子が使用されています');
    tx.set(ref,{body:value,author:uid,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),revision:1,deleted:false});
   });
  },
  // An independent transaction reads membership and the post on the server,
  // instead of reusing an already active document listener.
  async read(id){const ref=reference(id);return runTransaction(db,async tx=>{
   if(!isMember(await tx.get(group)))throw Error('連絡帳へのアクセス権がありません');
   const row=await tx.get(ref);return row.exists()?{id:row.id,...row.data()}:null;
  })},
  // Subscribe only to an explicitly opened post, including a post outside the latest page.
  // Do not promote pending writes or cache-only rows to confirmed revisions.
  subscribe(id,receive,fail){
   const ref=reference(id);
   let active=true,memberConfirmed=false,postConfirmed=false,confirmed=null,row=null;
   let stopGroup=()=>{},stopPost=()=>{};
   const clear=()=>receive(null,{confirmed:false});
   const publish=()=>{if(active){if(memberConfirmed&&postConfirmed)receive(row?.deleted?{...row,body:''}:row,{confirmed:true});else clear()}};
   const revoke=()=>{if(!active)return;active=false;memberConfirmed=false;postConfirmed=false;row=null;confirmed=null;stopPost();stopGroup();clear();fail()};
   stopGroup=watchMembership(state=>{
    if(!active)return;
    if(state==='denied'){revoke();return}
    memberConfirmed=state==='confirmed';publish();
   });
   if(!active){stopGroup();return ()=>{}}
   stopPost=onSnapshot(ref,{includeMetadataChanges:true},snapshot=>{
    if(!active)return;
    if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites){postConfirmed=false;publish();return}
    if(!snapshot.exists()){confirmed=null;row=null;postConfirmed=true;publish();return}
    const value={id:snapshot.id,...snapshot.data()};
    if(confirmed!==null&&value.revision<confirmed)return;
    confirmed=value.revision;row=value;postConfirmed=true;publish();
   },revoke);
   return ()=>{active=false;row=null;stopPost();stopGroup()};
  },
  async change(id,expectedRevision,action,body){
   if(!Number.isSafeInteger(expectedRevision)||expectedRevision<1||!['edit','delete','restore'].includes(action))throw Error('変更内容を確認してください');
   const ref=reference(id),value=action==='edit'?bodyText(body):null;
   return runTransaction(db,async tx=>{
    if(!isMember(await tx.get(group)))throw Error('連絡帳へのアクセス権がありません');
    const snapshot=await tx.get(ref);if(!snapshot.exists())throw Error('投稿が見つかりません');
    const current=snapshot.data();
    if(current.author!==uid)throw Error('自分の投稿のみ変更できます');
    if(current.revision!==expectedRevision)throw Error('他の端末で変更されました。再読み込みしてください');
    if(action==='restore'?!current.deleted:current.deleted)throw Error('投稿の状態が変化しました');
    if(action==='edit'&&current.body===value)return current.revision;
    const patch={revision:current.revision+1,updatedAt:serverTimestamp()};
    if(action==='edit')patch.body=value;else patch.deleted=action==='delete';
    tx.update(ref,patch);return patch.revision;
   });
  }
 };
}
