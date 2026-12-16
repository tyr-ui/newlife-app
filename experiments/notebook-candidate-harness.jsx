import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {initializeApp} from 'firebase/app';
import {initializeFirestore,connectFirestoreEmulator,memoryLocalCache} from 'firebase/firestore';
import {SharedNotebook} from '../src/shared-notebook.jsx';
import {NotebookBackupPanel} from './notebook-candidate-backup-panel.jsx';
import {createCandidateNotebook} from './notebook-candidate.js';
import '../src/style.css';
import '../src/review-dark.css';
// A separate Vite dev entry, not part of the production build. Fail closed before initializing Firebase.
const root=createRoot(document.getElementById('root'));
const allowed=import.meta.env.DEV&&import.meta.env.VITE_USE_EMULATORS==='true'&&['localhost','127.0.0.1'].includes(location.hostname);
const uid=new URLSearchParams(location.search).get('actor');
if(!allowed||!['trial-a','trial-b','outsider'].includes(uid)){
 root.render(<p>隔離試験専用です。</p>);
}else{
 document.documentElement.dataset.reviewTheme=new URLSearchParams(location.search).get('theme')==='dark'?'dark':'light';
 const projectId='demo-newlife-notebook-candidate-ui';
 const app=initializeApp({apiKey:'demo-notebook-ui',projectId});
 const db=initializeFirestore(app,{localCache:memoryLocalCache()});
 connectFirestoreEmulator(db,'127.0.0.1',8088,{mockUserToken:{sub:uid,user_id:uid,firebase:{sign_in_provider:'google.com'}}});
 const store=createCandidateNotebook(db,uid);
 function Harness(){const [draft,setDraft]=useState(null);return <><SharedNotebook store={store} uid={uid} trial onToDo={setDraft}/>{draft&&<section aria-label="ToDo転記プレビュー"><p>{draft.title}</p><p>{draft.stage}</p><button type="button" onClick={()=>setDraft(null)}>転記プレビューを閉じる</button></section>}<NotebookBackupPanel store={store} source={{projectId,groupPath:'newlifeGroups/shared',namespace:'notebook'}}/></>}
 root.render(<Harness/>);
}
