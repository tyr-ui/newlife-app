import {safeUrl} from './model.js';
export const faxLabels='FAX番号|ファックス番号|FAX|ファックス';
const unique=values=>[...new Set(values.filter(Boolean))];
// Shared metadata extraction; entity boundaries and telephone validation remain in each parser.
export function contactExtraFields(lines,valuesOf){
  const category=valuesOf(lines,'分類').join(' / ');
  const reference=valuesOf(lines,'参照').join(' / ');
  const urls=unique(lines.flatMap(line=>line.match(/https?:\/\/[^\s、。<>「」]+/gi)||[]).map(s=>s.replace(/[)\]、。]+$/,'')).map(safeUrl));
  const notes=[];
  for(const [label,pattern] of [['住所','住所|所在地'],['メール','メールアドレス|メール|E-mail|Email'],['FAX',faxLabels],['定休日','定休日'],['担当者','担当者'],['備考','備考']]){
    const vals=valuesOf(lines,pattern);
    if(vals.length)notes.push(label+'：'+vals.join(' / '));
  }
  // Recognize unlabelled email addresses without copying the entire source.
  const emails=unique(lines.flatMap(line=>line.replace(/https?:\/\/[^\s、。<>「」]+/gi,' ').match(/[\w.!#$%&'*+/=?^_`{|}~-]+@[\w.-]+\.[A-Za-z]{2,}/g)||[]));
  if(emails.length&&!notes.some(s=>s.startsWith('メール：')))notes.push('メール：'+emails.join(' / '));
  if(urls.length>1)notes.push('URL候補：'+urls.join(' / '));
  return {category,reference,url:urls.length===1?urls[0]:'',notes:notes.join('\n')};
}
