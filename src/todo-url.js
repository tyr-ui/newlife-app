import {safeUrl} from './model.js';

// Parse a quick-add ToDo without fetching anything: the pasted text itself is
// the only input. A URL is kept as the record link, the remaining words become
// the title, and a URL-only paste gets a title candidate from its path/host so
// the user does not have to retype a name just to save the link.
const urlPattern=/https?:\/\/[^\s<>"'）」』】]+/gi;
const trailingPunctuation=/[。、，．・:：;；!！?？)\]}>]+$/;

function cleanUrl(raw){
  let candidate=raw.replace(trailingPunctuation,'');
  // Keep a closing bracket only when the URL itself opened one.
  if(raw.endsWith(')')&&candidate.includes('('))candidate+=')';
  return safeUrl(candidate);
}

function titleFromUrl(url){
  let parsed;
  try{parsed=new URL(url)}catch{return ''}
  const segments=parsed.pathname.split('/').filter(Boolean).map(segment=>{
    try{return decodeURIComponent(segment)}catch{return segment}
  });
  for(const segment of [...segments].reverse()){
    const words=segment.replace(/\.(html?|php|aspx?|jsp)$/i,'').replace(/[-_+]+/g,' ').trim();
    // Skip opaque ids and dates: they make a worse title than the host name.
    if(!words||/^[0-9\s]+$/.test(words)||/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(words.replaceAll(' ','-')))continue;
    if(words.length>=2)return words.slice(0,80);
  }
  return parsed.hostname.replace(/^www\./,'')+' を確認';
}

export function parseTodoInput(text){
  const input=String(text??'').trim();
  if(!input)return null;
  const matches=[...input.matchAll(urlPattern)];
  const urls=matches.map(match=>cleanUrl(match[0])).filter(Boolean);
  if(!urls.length)return {title:input.slice(0,200),url:'',detail:''};
  let rest=input;
  for(const match of matches)rest=rest.replace(match[0],' ');
  rest=rest.replace(/\s+/g,' ').replace(/^[\s\-–—:：|｜/／]+|[\s\-–—:：|｜/／]+$/g,'').trim();
  return {
    title:(rest||titleFromUrl(urls[0])).slice(0,200),
    url:urls[0],
    detail:urls.slice(1).join('\n'),
  };
}
