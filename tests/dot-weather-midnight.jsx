import {createRoot} from 'react-dom/client';
import {ConceptHome} from '../src/review-concept.jsx';
import '../src/style.css';
import '../src/review-dark.css';
const params=new URLSearchParams(location.search);
if(params.get('large')==='1')document.documentElement.style.setProperty('font-size','24px','important');
if(params.get('fixture-theme'))document.documentElement.dataset.reviewTheme=params.get('fixture-theme');
createRoot(document.getElementById('root')).render(<ConceptHome normalDailyHome splitHome liveUid="only-fixture" rows={[{key:"tasks:fixture",kind:"tasks",data:{title:"架空ToDo",due:"2026-12-17",completed:false}}]} meta={{timezone:'Asia/Tokyo',moveInDate:"2026-12-17",moveInConfirmed:true}} open={()=>{}} />);
