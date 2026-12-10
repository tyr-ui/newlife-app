import {createRoot} from 'react-dom/client';
import {BulkScreenshot} from '../src/bulk-screenshot.jsx';
import '../src/style.css';
let attempt=0;
const saveMode=new URLSearchParams(location.search).get('save');
const root=createRoot(document.getElementById('root'));
function render(rows=[]){root.render(<BulkScreenshot rows={rows} enabled busy={false} close={()=>{}} saveBatch={async changes=>{
 if(saveMode==='capture'){window.fixtureSavedBulk=changes;return true}
 if(saveMode!=='fail-then-retry')return false;
 if(++attempt===1)throw Error('同期状態を確認してください。');
 return attempt===3;
}}/>);}
window.fixtureSetBulkRows=render;
render();
