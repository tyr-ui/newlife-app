import {createRoot} from 'react-dom/client';
import {ScreenshotIntake} from '../src/screenshot-intake.jsx';
import '../src/style.css';
createRoot(document.getElementById('root')).render(
 <ScreenshotIntake kind="items" itemValues={{name:'架空の買い物'}} apply={()=>true}/>
);
