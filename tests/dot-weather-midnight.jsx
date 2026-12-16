import {createRoot} from 'react-dom/client';
import {ConceptHome} from '../src/review-concept.jsx';
import '../src/style.css';
createRoot(document.getElementById('root')).render(<ConceptHome normalDailyHome splitHome liveUid="only-fixture" rows={[{key:"tasks:fixture",kind:"tasks",data:{title:"架空ToDo",due:"2026-12-17",completed:false}}]} meta={{timezone:'Asia/Tokyo',moveInDate:"2026-12-17",moveInConfirmed:true}} open={()=>{}} />);
