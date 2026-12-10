import React from 'react';
import {createRoot} from 'react-dom/client';
import {DimensionCheck} from '../src/dimensions.jsx';
import '../src/style.css';

createRoot(document.getElementById('root')).render(<main><DimensionCheck rows={[
 {kind:'measurements',key:'width',data:{title:'架空の設置幅',area:'居間',answer:'100',unit:'cm',checked:true}},
 {kind:'measurements',key:'unchecked',data:{title:'未確認の採寸',answer:'100',unit:'cm',checked:false}},
]}/></main>);
