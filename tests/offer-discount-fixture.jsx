import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Editor} from '../src/editor.jsx';
import '../src/style.css';

function Fixture(){
 const [saved,setSaved]=useState(null);
 if(saved)return <output data-testid="saved-offers">{JSON.stringify(saved.data.offers)}</output>;
 return <Editor kind="items" draft={{name:'架空の家電'}} online busy={false} stores={[]}
  close={()=>{}} save={async record=>setSaved(record)}/>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
