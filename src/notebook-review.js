// Used only in the explicit review route. Never touches Firestore or persistent storage.
export function createNotebookReviewStore(uid='review-demo'){
 const topics=[{id:'travel',name:'旅行'},{id:'insurance',name:'保険'},{id:'nursery',name:'保育園'}],messages=new Map([['travel',[{id:'sample-1',author:'review-partner',body:'宿の候補を確認してほしい',createdAt:new Date('2026-12-11T10:30:00Z')}]]]);
 const topicListeners=new Set(),messageListeners=new Map();
 const notifyTopics=()=>topicListeners.forEach(fn=>fn([...topics],{cached:false,pending:false}));
 const notifyMessages=id=>messageListeners.get(id)?.forEach(fn=>fn([...(messages.get(id)??[])],{cached:false,pending:false}));
 return {
  subscribeTopics(fn){topicListeners.add(fn);fn([...topics],{cached:false,pending:false});return()=>topicListeners.delete(fn)},
  subscribeMessages(id,fn){if(!messageListeners.has(id))messageListeners.set(id,new Set());const listeners=messageListeners.get(id);listeners.add(fn);fn([...(messages.get(id)??[])],{cached:false,pending:false});return()=>{listeners.delete(fn);if(!listeners.size)messageListeners.delete(id)}},
  async readTopics(){return [...topics]},
  async readMessages(id){return [...(messages.get(id)??[])]},
  async createTopic(id,name){if(!topics.some(t=>t.id===id)){topics.unshift({id,name});notifyTopics()}return id},
  async send(topic,id,body){const rows=messages.get(topic)??[];if(!rows.some(r=>r.id===id)){messages.set(topic,[...rows,{id,author:uid,body,createdAt:new Date()}]);notifyMessages(topic)}return id}
 };
}
