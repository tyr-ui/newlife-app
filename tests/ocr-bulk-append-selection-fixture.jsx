import {createRoot} from 'react-dom/client';
import {BulkScreenshot} from '../src/bulk-screenshot.jsx';
import '../src/style.css';
createRoot(document.getElementById('root')).render(<BulkScreenshot rows={[]} enabled busy={false} close={()=>{}} saveBatch={async()=>false}/>);
