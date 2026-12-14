// Isolated review fixture; never imported from Firebase or persisted.
export function createNotebookReviewStore(){
 const now=()=>{const ms=Date.now();return {seconds:Math.floor(ms/1000),nanoseconds:ms%1000*1_000_000,toDate:()=>new Date(ms)}};
 const topics=new Map(),messages=new Map(),listeners=new Set(),messageListeners=new Map();
 const stamp=now();
 topics.set('review-travel',{id:'review-travel',name:'架空の旅行',createdBy:'review-other',createdAt:stamp});
 messages.set('review-travel',new Map([['review-message',{id:'review-message',author:'review-other',body:'宿泊先の候補を比較しよう',createdAt:stamp}]]));
 const topicRows=()=>[...topics.values()].reverse();
 const messageRows=id=>[...(messages.get(id)?.values()??[])].map(row=>row.deleted?{...row,body:''}:row);
 const notify=(set,rows)=>{for(const fn of set??[])fn(rows,{cached:false,pending:false})};
 return {
  subscribeTopic(id,fn){const relay=rows=>fn(rows.filter(row=>row.id===id),{cached:false,pending:false});listeners.add(relay);relay(topicRows());return()=>listeners.delete(relay)},
  async renameTopic(id,name,expected){const row=topics.get(id),value=name.trim();if(!row||!value||value.length>80||(row.nameRevision??0)!==expected)throw Error('テーマ名を確認してください');if(row.name===value)return expected;topics.set(id,{...row,name:value,nameRevision:expected+1,nameUpdatedBy:'review-self',nameUpdatedAt:now()});notify(listeners,topicRows());return expected+1},
  subscribeTopics(fn){listeners.add(fn);fn(topicRows());return()=>listeners.delete(fn)},
  subscribeMessage(topic,id,fn){const set=messageListeners.get(topic)??new Set();messageListeners.set(topic,set);const relay=rows=>fn(rows.filter(row=>row.id===id),{cached:false,pending:false});set.add(relay);relay(messageRows(topic));return()=>set.delete(relay)},
  async changeMessage(topic,id,expected,action,body){const list=messages.get(topic),row=list?.get(id);if(!row||row.author!=='review-self'||(row.revision??0)!==expected||!['edit','delete','restore'].includes(action)||Boolean(row.deleted)!==(action==='restore'))throw Error('投稿の状態を確認してください');const value=action==='edit'?body.trim():row.body;if(!value||value.length>4000)throw Error('投稿内容を確認してください');const next={...row,body:value,revision:expected+1,deleted:action==='delete',updatedAt:now()};list.set(id,next);notify(messageListeners.get(topic),messageRows(topic));return next.revision},
  subscribeMessages(id,fn){const set=messageListeners.get(id)??new Set();messageListeners.set(id,set);set.add(fn);fn(messageRows(id));return()=>set.delete(fn)},
  async createTopic(id,name){if(topics.has(id))return id;topics.set(id,{id,name,createdBy:'review-self',createdAt:now()});messages.set(id,new Map());notify(listeners,topicRows());return id},
  async send(topic,id,body){const rows=messages.get(topic);if(!rows)throw Error('テーマがありません');if(rows.has(id))return id;rows.set(id,{id,body,author:'review-self',createdAt:now()});notify(messageListeners.get(topic),messageRows(topic));return id}
 }
}
