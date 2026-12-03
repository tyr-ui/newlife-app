// Audit official release licensing sources before distribution. No source
// code is executed, and missing or ambiguous material remains unresolved.
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=resolve(process.argv[2]||'');
if(!process.argv[2]||!root.startsWith(resolve(process.env.RUNNER_TEMP||'/tmp')+'/'))throw Error('Use isolated temporary root');
const out=join(root,'license-review');
mkdirSync(out,{recursive:true});
const files=[];
const fetchText=(name,url,pattern)=>{
 const dest=join(out,name);
 try{
  execFileSync('curl',['--fail','--silent','--show-error','--proto','=https','--max-time','30','--max-filesize','8000000',url,'-o',dest],{stdio:'inherit'});
  const content=readFileSync(dest,'utf8');
  if(!pattern.test(content)||/<html[\s>]/i.test(content.slice(0,300)))throw Error('Unexpected license content');
  files.push({name,url,bytes:Buffer.byteLength(content),sha256:createHash('sha256').update(content).digest('hex')});
 }catch(error){files.push({name,url,error:String(error.message).slice(0,200)})}
};
const ort='https://raw.githubusercontent.com/microsoft/onnxruntime/v1.31.1/';
fetchText('ort-LICENSE.txt',ort+'LICENSE',/MIT License[\s\S]*Microsoft Corporation/i);
fetchText('ort-ThirdPartyNotices.txt',ort+'ThirdPartyNotices.txt',/THIRD.PARTY|THIRD PARTY SOFTWARE NOTICES/i);
// The upstream GitHub repository is currently inaccessible. Inspect the
// Microsoft-published, version-matched PyPI wheel without installing it.
try{
 const wheelResult=execFileSync('python3',['scripts/review-ort-wheel-notices.py',out],{encoding:'utf8',timeout:180000});
 console.log(wheelResult.trim());
}catch(error){console.log('PADDLE_ORT_WHEEL_FAILURE '+String(error.message).slice(0,300));}
const guid=JSON.parse(readFileSync(join(root,'node_modules/guid-typescript/package.json'),'utf8'));
if(guid.version!=='1.0.9'||guid.license!=='ISC')throw Error('Unexpected guid-typescript metadata');
const author=typeof guid.author==='string'?guid.author:guid.author?.name;
console.log('PADDLE_GUID_METADATA '+JSON.stringify({name:guid.name,version:guid.version,license:guid.license,author:author??null,repository:guid.repository}));
fetchText('ISC-SPDX.txt','https://raw.githubusercontent.com/spdx/license-list-data/v3.26.0/text/ISC.txt',/Permission to use, copy, modify, and\/or distribute/i);
console.log('PADDLE_LICENSE_SOURCES '+JSON.stringify(files));
writeFileSync(join(out,'sources.json'),JSON.stringify({files,guid:{author,license:guid.license}},null,2));
