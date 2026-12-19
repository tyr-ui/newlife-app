import {expect,test} from '@playwright/test';
import {watchAppUpdates,appBuildLabel,activateAppUpdate,appUpdateFailure,appUpdateAction} from '../src/app-update.js';

function setup(controlled){
 const doc=new EventTarget();doc.visibilityState='visible';
 const workers={controller:controlled?{}:null};
 const reg=new EventTarget();
 let checks=0,notices=0;
 reg.update=async()=>{checks++};
 workers.register=async path=>{expect(path).toBe('/sw.js');return reg};
 const stop=watchAppUpdates(workers,()=>{notices++},doc);
 return {doc,workers,reg,stop,checks:()=>checks,notices:()=>notices};
}
test('初回インストールでは案内せず、待機中の更新だけ案内する',async()=>{
 const first=setup(false);
 first.reg.waiting={};
 await Promise.resolve();expect(first.notices()).toBe(0);
 first.doc.dispatchEvent(new Event('visibilitychange'));
 expect(first.notices()).toBe(0);
 first.stop();
 const update=setup(true);
 await Promise.resolve();expect(update.notices()).toBe(0);
 expect(update.checks()).toBe(1);
 const worker=new EventTarget();update.reg.installing=worker;
 update.reg.dispatchEvent(new Event('updatefound'));
 worker.dispatchEvent(new Event('statechange'));expect(update.notices()).toBe(0);
 update.reg.waiting=worker;
 worker.dispatchEvent(new Event('statechange'));expect(update.notices()).toBe(1);
 worker.dispatchEvent(new Event('statechange'));expect(update.notices()).toBe(1);
 update.doc.dispatchEvent(new Event('visibilitychange'));expect(update.checks()).toBe(1);
 update.stop();
});
test('登録時点で待機済みの更新を案内し、解除後は案内しない',async()=>{
 const update=setup(true);update.reg.waiting={};
 await Promise.resolve();expect(update.notices()).toBe(1);update.stop();
 const closed=setup(true);closed.stop();closed.reg.waiting={};
 await Promise.resolve();expect(closed.notices()).toBe(0);expect(closed.checks()).toBe(0);
 const detached=setup(true);await Promise.resolve();detached.stop();
 detached.reg.installing=new EventTarget();detached.reg.waiting={};
 detached.reg.dispatchEvent(new Event('updatefound'));
 detached.doc.dispatchEvent(new Event('visibilitychange'));
 expect(detached.notices()).toBe(0);
});

test('現在のHTMLのビルド識別子を表示し、開発URLを識別子と誤認しない',()=>{
 expect(appBuildLabel('/assets/index-Ab12cd34.js')).toBe('Ab12cd34');
 expect(appBuildLabel('/src/main.jsx')).toBe('開発・識別子なし');
 expect(appBuildLabel(undefined)).toBe('開発・識別子なし');
});

test('休止中に待機版が届いたら復帰時に一度だけ案内し、15分以内の通信を増やさない',async()=>{
 const app=setup(true);
 await Promise.resolve();
 expect(app.checks()).toBe(1);
 app.doc.visibilityState='hidden';
 app.reg.waiting={};
 app.doc.dispatchEvent(new Event('visibilitychange'));
 expect(app.notices()).toBe(0);
 // Simulate returning after a missed updatefound/statechange event.
 app.doc.visibilityState='visible';
 app.doc.dispatchEvent(new Event('visibilitychange'));
 expect(app.notices()).toBe(1);
 app.doc.dispatchEvent(new Event('visibilitychange'));
 expect(app.notices()).toBe(1);
 expect(app.checks()).toBe(1);
 app.stop();
});

function activationFixture(){
 const workers=new EventTarget(),old={},waiting={},reg={waiting};workers.controller=old;workers.getRegistration=async()=>reg;
 const port1={close(){},onmessage:null},port2={close(){}};
 let sent=0;waiting.postMessage=(data,ports)=>{expect(data.type).toBe('newlife-activate-update-v1');expect(ports).toEqual([port2]);sent++};
 const activate=()=>activateAppUpdate(workers,{timeout:100,createChannel:()=>({port1,port2})});
 const reply=type=>port1.onmessage({data:{type}});
 const control=worker=>{workers.controller=worker;workers.dispatchEvent(new Event('controllerchange'))};
 return {workers,waiting,old,reg,activate,reply,control,sent:()=>sent};
}
test('明示更新は承認応答と対象workerの制御移行の両方を待つ',async()=>{
 const f=activationFixture();let done=false;const p=f.activate().then(()=>{done=true});await Promise.resolve();expect(f.sent()).toBe(1);
 f.reply('newlife-update-accepted');await Promise.resolve();expect(done).toBe(false);
 f.control({});await Promise.resolve();expect(done).toBe(false);
 f.control(f.waiting);await p;expect(done).toBe(true);
});
test('複数画面・未待機・切替未確認では再読込の許可を返さない',async()=>{
 const f=activationFixture(),blocked=f.activate();await Promise.resolve();f.reply('newlife-update-blocked');await expect(blocked).rejects.toThrow('別の新生活ノート');
 const missing=activationFixture();missing.reg.waiting=null;await expect(missing.activate()).rejects.toThrow('待機中');
 const timeout=activationFixture();const p=timeout.activate();await Promise.resolve();timeout.reply('newlife-update-accepted');await expect(p).rejects.toThrow('切替を確認できません');
});

// React hooks must stay in the unconditional portion of Notebook: it renders a
// connection gate before receiving the first snapshot and after access revocation.
test('更新用hooksは共有ノートの接続待ち分岐より前に置く',async()=>{
 const {readFile}=await import('node:fs/promises');const main=await readFile('src/main.jsx','utf8');
 const notebook=main.slice(main.indexOf('function Notebook('),main.indexOf('function App()'));
 const gate=notebook.indexOf('if (!view.ready) return');expect(gate).toBeGreaterThan(0);
 for(const hook of ['const [updating,setUpdating]','const updateLock=useRef(false)']){const pos=notebook.indexOf(hook);expect(pos).toBeGreaterThan(0);expect(pos).toBeLessThan(gate)}
});


test('複数画面の拒否後は閉じ方を案内し、確認ダイアログではなく明示的な再試行へ切り替える',async()=>{
 expect(appUpdateAction(null)).toEqual({label:'今すぐ更新',needsConfirmation:true});
 const f=activationFixture();const attempt=f.activate().catch(appUpdateFailure);await Promise.resolve();f.reply('newlife-update-blocked');const failure=await attempt;
 expect(failure.blocked).toBe(true);expect(failure.message).toContain('Safariのタブ');expect(failure.message).toContain('入力を保存');expect(failure.message).toContain('この画面は開いたまま');
 expect(appUpdateAction(failure)).toEqual({label:'別の画面を閉じたので再試行',needsConfirmation:false});
 expect(appUpdateAction(appUpdateFailure(Error('通信失敗'))).needsConfirmation).toBe(true);
 // Verify the real Notebook routes both actions through the same save/leave/lock guard.
 const {readFile}=await import('node:fs/promises');const main=await readFile('src/main.jsx','utf8');
 expect(main).toContain('if(!updateSafe||updateLock.current||!canLeaveLedger())return;');
 expect(main).toContain('if(updateAction.needsConfirmation&&!window.confirm(');
 expect(main).toContain('setUpdateError(appUpdateFailure(error))');
 expect(main).toContain('updateAction.label');
});

test('旧資材保護の容量拒否では更新成功を返さず、未保存を保存して全画面を閉じる案内を出す',async()=>{
 const f=activationFixture();const attempt=f.activate().catch(appUpdateFailure);await Promise.resolve();
 f.reply('newlife-update-capacity');const failure=await attempt;
 expect(failure.blocked).toBe(false);
 expect(failure.message).toContain('入力を保存');
 expect(failure.message).toContain('画面をすべて閉じて');
 expect(appUpdateAction(failure).needsConfirmation).toBe(true);
});

test('現行HTML確認用のcleanupメッセージは可視時のみ、更新ネットワーク頻度は増やさない',async()=>{
 const app=setup(true),messages=[];
 app.workers.controller.postMessage=data=>messages.push(data.type);
 await Promise.resolve();expect(messages).toEqual(['newlife-shell-ready-v1']);expect(app.checks()).toBe(1);
 app.doc.visibilityState='hidden';app.doc.dispatchEvent(new Event('visibilitychange'));expect(messages).toHaveLength(1);
 app.doc.visibilityState='visible';app.doc.dispatchEvent(new Event('visibilitychange'));
 expect(messages).toEqual(['newlife-shell-ready-v1','newlife-shell-ready-v1']);expect(app.checks()).toBe(1);
 app.stop();
});
