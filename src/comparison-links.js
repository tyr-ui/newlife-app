// Search links are not verified product pages or live price quotes.
// List items' product field may contain free-text shopping conditions.
// Only the item name is used for a general search; explicit offers use their model.
function searchUrl(words) {
  const query=words.filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()).join(' ').normalize('NFKC').replace(/\s+/g,' ').trim().slice(0,180);
  if(!query)return '';
  try{return 'https://search.kakaku.com/'+encodeURIComponent(query)+'/'}catch{return ''}
}
export function itemComparisonUrl(item) {
  return searchUrl([item.name]);
}
export function comparisonUrl(offer) {
  if(typeof offer.product!=='string'||!offer.product.trim())return '';
  return searchUrl([offer.manufacturer,offer.product]);
}
