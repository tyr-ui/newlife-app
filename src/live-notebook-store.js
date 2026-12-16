import {getAuth} from 'firebase/auth';
import {createNotebookStore} from './notebook-store.js';
import {LIVE_FORMAT,validateNotebookArchive} from './notebook-archive.js';
// A production entry point, not mounted until Rules are deployed and reviewed.
export function createLiveNotebook(db,uid,{emulator=false}={}){
 const expected=emulator?'demo-newlife':'shinseikatsu-a8922';
 if(db?.app?.options?.projectId!==expected)throw Error('連絡帳の接続先が不正です');
 if(emulator&&!import.meta.env?.DEV)throw Error('開発環境以外ではエミュレーターを利用できません');
 if(!uid||getAuth(db.app).currentUser?.uid!==uid)throw Error('連絡帳には本人のログインが必要です');
 return createNotebookStore(db,uid,LIVE_FORMAT);
}
export const validateLiveNotebookBackup=(json,source)=>validateNotebookArchive(json,source,LIVE_FORMAT);
