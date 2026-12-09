// Bound only authentication and reads; never infer that a timed-out write failed.
export function boundedLedgerRead(task,ms,code){
 let timer;
 return new Promise((resolve,reject)=>{
  timer=setTimeout(()=>reject(Object.assign(Error(code),{code})),ms);
  try{Promise.resolve(task()).then(resolve,reject)}catch(error){reject(error)}
 }).finally(()=>clearTimeout(timer));
}
