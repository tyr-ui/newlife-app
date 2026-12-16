// Fixed catalog of route names only; no current service status, GPS or network requests.
export const RAIL_GROUPS=Object.freeze({
 'JR東日本':Object.freeze(['山手線','中央線快速','中央・総武線各駅停車','京浜東北線','埼京線','湘南新宿ライン','上野東京ライン','東海道線','横須賀線','総武線快速','京葉線','常磐線','武蔵野線','南武線','横浜線','青梅線']),
 '東京メトロ':Object.freeze(['銀座線','丸ノ内線','日比谷線','東西線','千代田線','有楽町線','半蔵門線','南北線','副都心線']),
 '都営地下鉄':Object.freeze(['浅草線','三田線','新宿線','大江戸線']),
 '私鉄・その他':Object.freeze(['京王線','京王新線','井の頭線','小田急小田原線','小田急多摩線','東急東横線','東急田園都市線','東急目黒線','東急大井町線','東急池上線','東急多摩川線','西武池袋線','西武新宿線','東武東上線','東武スカイツリーライン','京急本線','京成本線','成田スカイアクセス線','つくばエクスプレス','りんかい線','ゆりかもめ','日暮里・舎人ライナー','東京モノレール'])
});
export const RAIL_LIMIT=8, RAIL_KEY='newlife-rail-lines-v1';
const known=new Set(Object.values(RAIL_GROUPS).flat());
export function normalizeRailLines(value){
 if(!Array.isArray(value)||value.length>RAIL_LIMIT||value.some(v=>typeof v!=='string'||!known.has(v))||new Set(value).size!==value.length)return ['京王新線'];
 return [...value];
}
export function readRailLines(storage){try{return normalizeRailLines(JSON.parse(storage.getItem(RAIL_KEY)))}catch{return ['京王新線']}}
export function storeRailLines(storage,lines){try{storage.setItem(RAIL_KEY,JSON.stringify(lines));return true}catch{return false}}
