// Build an isolated app preview after the standalone asset test. No Firebase
// credentials, no deployment, and no production dist/public modification.
import {readFileSync,writeFileSync,cpSync,existsSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
const root=resolve(process.argv[2]||'');
if(!process.argv[2]||!root.startsWith(resolve(process.env.RUNNER_TEMP||'/tmp')+'/'))throw Error('Use an isolated temporary directory');
const assets=join(root,'site/paddle-ocr/v5');
const manifest=JSON.parse(readFileSync(join(assets,'asset-manifest.json'),'utf8'));
if(!existsSync(join(assets,'engine.js'))||!Array.isArray(manifest.licenseReview))throw Error('Run the static asset experiment first');
const out=join(root,'app-preview');
const env={...process.env,VITE_PADDLE_OCR_ENABLED:'true',VITE_USE_EMULATORS:'',VITE_FIREBASE_API_KEY:'',VITE_FIREBASE_PROJECT_ID:'',VITE_FIREBASE_APP_ID:'',VITE_FIREBASE_AUTH_DOMAIN:''};
execFileSync('npm',['run','prepare:ocr'],{env,stdio:'inherit'});
execFileSync('npm',['exec','--','vite','build','--config','vite.config.js','--outDir',out,'--emptyOutDir'],{env,stdio:'inherit'});
const shell=readFileSync(join(out,'sw.js'),'utf8');
if(shell.includes('paddle-ocr/v5/'))throw Error('Paddle assets unexpectedly precached');
const files=readdirSync(join(out,'assets')).filter(name=>name.endsWith('.js'));
if(!files.some(name=>readFileSync(join(out,'assets',name),'utf8').includes('高精度読み取り')))throw Error('Expected high precision option missing in preview build');
cpSync(assets,join(out,'paddle-ocr/v5'),{recursive:true});
writeFileSync(join(out,'PADDLE-PREVIEW-ONLY.txt'),'Local CI preview. Do not deploy. License review: '+JSON.stringify(manifest.licenseReview));
console.log('PADDLE_PREVIEW_BUILD '+JSON.stringify({assetBytes:manifest.totalBytes,unresolvedLicenses:manifest.licenseReview,ocrPrecached:false,previewOnly:true}));
