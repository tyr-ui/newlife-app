import {expect,test} from '@playwright/test';
import {watchAppUpdates,appBuildLabel} from '../src/app-update.js';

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
