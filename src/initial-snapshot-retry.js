// Retry the initial server subscription once; cached data never confirms access.
// The caller retains its existing timeout, manual retry and authorization gate.
export function subscribeInitialRows(subscribe,onRows,onError,{
 retryMs=6000,online=()=>navigator.onLine,setTimer=setTimeout,clearTimer=clearTimeout,
}={}){
 let active=true,settled=false,generation=0,unsubscribe=()=>{},timer;
 const finish=()=>{settled=true;clearTimer(timer)};
 function start(){
  const token=++generation;
  unsubscribe=subscribe((rows,cached)=>{
   if(!active||token!==generation)return;
   if(!cached)finish();
   onRows(rows,cached);
  },issue=>{
   if(!active||token!==generation)return;
   finish();
   onError(issue);
  });
 }
 timer=setTimer(()=>{
  if(!active||settled||!online())return;
  ++generation; // Ignore even a queued callback from the old subscription.
  unsubscribe();
  start();
 },retryMs);
 start();
 return ()=>{active=false;clearTimer(timer);++generation;unsubscribe()};
}
