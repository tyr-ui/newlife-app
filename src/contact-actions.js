// Only plain dialable numbers become tel: links. Extensions, labels, or
// short codes (for example #7119) stay as text so a tap never dials a
// different number than the one shown.
export function telHref(value){
  if(typeof value!=='string')return '';
  const text=value.trim();
  if(!/^\+?\(?[0-9][0-9\s\-().]*$/.test(text))return '';
  const digits=text.replace(/\D/g,'');
  if(digits.length<9||digits.length>15)return '';
  return 'tel:'+(text.startsWith('+')?'+':'')+digits;
}
