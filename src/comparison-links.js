// Search links are not verified product pages or live price quotes.
export function comparisonUrl(item) {
  const words=[item.manufacturer,item.product||item.name].filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim());
  const query=words.join(' ').normalize('NFKC').replace(/\s+/g,' ').trim().slice(0,180);
  if(!query)return '';
  try{return 'https://search.kakaku.com/'+encodeURIComponent(query)+'/'}catch{return ''}
}
