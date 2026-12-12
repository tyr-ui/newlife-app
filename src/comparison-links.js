// Search links are not verified product pages or live price quotes.
// List items' product field may contain free-text shopping conditions.
// Only the item name is used for a general search; explicit offers use their model.
function searchUrl(words) {
  const normalized=words.filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()).join(' ').normalize('NFKC').replace(/\s+/g,' ').trim();
  let query=normalized.slice(0,180);
  // Keep the existing UTF-16 length limit without splitting a valid surrogate pair.
  if(normalized.length>180&&/[\uD800-\uDBFF]$/.test(query)&&/[\uDC00-\uDFFF]/.test(normalized[180]))query=query.slice(0,-1);
  // A dot-only path segment is resolved to the site root by browsers, not a search.
  if(!query||query==='.'||query==='..')return '';
  try{return 'https://search.kakaku.com/'+encodeURIComponent(query)+'/'}catch{return ''}
}
export function itemComparisonUrl(item) {
  return searchUrl([item.name]);
}
export function comparisonUrl(offer) {
  if(typeof offer.product!=='string'||!offer.product.trim())return '';
  return searchUrl([offer.manufacturer,offer.product]);
}
