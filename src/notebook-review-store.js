// Isolated review fixture; never imported from Firebase or persisted.
export function createNotebookReviewStore(){
 const now=()=>{const ms=Date.now();return {seconds:Math.floor(ms/1000),nanoseconds:ms%1000*1_000_000,toDate:()=>new Date(ms)}};
 const topics=new Map(),messages=new Map(),listeners=new Set(),messageListeners=new Map();
 const stamp=now();
 topics.set('review-travel',{id:'review-travel',name:'架空の旅行',createdBy:'review-other',createdAt:stamp});
 messages.set('review-travel',new Map([['review-message',{id:'review-message',author:'review-other',body:'宿泊先の候補を比較しよう',createdAt:stamp}]]));
 const topicRows=()=>[...topics.values()].reverse();
 const messageRows=id=>[...(messages.get(id)?.values()??[])];
 const notify=(set,rows)=>{for(const fn of set??[])fn(rows,{cached:false,pending:false})};
 return {
  subscribeTopic(id,fn){const relay=rows=>fn(rows.filter(row=>row.id===id),{cached:false,pending:false});listeners.add(relay);relay(topicRows());return()=>listeners.delete(relay)},
  async renameTopic(id,name,expected){const row=topics.get(id),value=name.trim();if(!row||!value||value.length>80||(row.nameRevision??0)!==expected)throw Error('テーマ名を確認してください');if(row.name===value)return expected;topics.set(id,{...row,name:value,nameRevision:expected+1,nameUpdatedBy:'review-self',nameUpdatedAt:now()});notify(listeners,topicRows());return expected+1},
  subscribeTopics(fn){listeners.add(fn);fn(topicRows());return()=>listeners.delete(fn)},
  subscribeMessages(id,fn){const set=messageListeners.get(id)??new Set();messageListeners.set(id,set);set.add(fn);fn(messageRows(id));return()=>set.delete(fn)},
  async createTopic(id,name){if(topics.has(id))return id;topics.set(id,{id,name,createdBy:'review-self',createdAt:now()});messages.set(id,new Map());notify(listeners,topicRows());return id},
  async send(topic,id,body){const rows=messages.get(topic);if(!rows)throw Error('テーマがありません');if(rows.has(id))return id;rows.set(id,{id,body,author:'review-self',createdAt:now()});notify(messageListeners.get(topic),messageRows(topic));return id}
 }
}
