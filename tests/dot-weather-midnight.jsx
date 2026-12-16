import {createRoot} from 'react-dom/client';
import {ConceptHome} from '../src/review-concept.jsx';
import '../src/style.css';
createRoot(document.getElementById('root')).render(<ConceptHome normalDailyHome splitHome liveUid="only-fixture" rows={[]} meta={{timezone:'Asia/Tokyo'}} open={()=>{}} />);
