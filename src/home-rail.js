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
 if(!Array.isArray(value))return ['京王新線'];
 return [...new Set(value.filter(v=>typeof v==='string'&&known.has(v)))].slice(0,RAIL_LIMIT);
}
export function readRailLines(storage){try{return normalizeRailLines(JSON.parse(storage.getItem(RAIL_KEY)))}catch{return ['京王新線']}}
export function storeRailLines(storage,lines){try{storage.setItem(RAIL_KEY,JSON.stringify(lines));return true}catch{return false}}

// Fixed public information links; do not fetch, scrape or infer service status.
// The operator's own page can have different reporting thresholds and hours.
// トップ表記は運行情報が事業者トップに掲載される場合。schedule URLの都営2ページは運行情報ページ。
const railSources=[
 ['JR東日本','https://traininfo.jreast.co.jp/train_info/kanto.aspx',RAIL_GROUPS['JR東日本']],
 ['東京メトロ（トップ）','https://www.tokyometro.jp/',RAIL_GROUPS['東京メトロ']],
 ['都営地下鉄','https://www.kotsu.metro.tokyo.jp/subway/schedule/',RAIL_GROUPS['都営地下鉄']],
 ['京王電鉄','https://www.keio.co.jp/unkou/unkou_pc.html',['京王線','京王新線','井の頭線']],
 ['小田急電鉄','https://traininfo.odakyu-rt.jp/train_status',['小田急小田原線','小田急多摩線']],
 ['東急電鉄','https://www.tokyu.co.jp/unten2/unten.html',['東急東横線','東急田園都市線','東急目黒線','東急大井町線','東急池上線','東急多摩川線']],
 ['西武鉄道','https://www.seiburailway.jp/railway/railwayinfo/',['西武池袋線','西武新宿線']],
 ['東武鉄道','https://www.tobu.co.jp/service_status/',['東武東上線','東武スカイツリーライン']],
 ['京急電鉄','https://unkou.keikyu.co.jp/',['京急本線']],
 ['京成電鉄（トップ）','https://www.keisei.co.jp/',['京成本線','成田スカイアクセス線']],
 ['つくばエクスプレス','https://www.mir.co.jp/info/',['つくばエクスプレス']],
 ['りんかい線','https://service.twr.co.jp/rinkai/public/information?lang=ja',['りんかい線']],
 ['ゆりかもめ','https://www.yurikamome.co.jp/info/operation/',['ゆりかもめ']],
 ['日暮里・舎人ライナー','https://www.kotsu.metro.tokyo.jp/nippori_toneri/schedule/',['日暮里・舎人ライナー']],
 ['東京モノレール（JR東日本提供）','https://traininfo.jreast.co.jp/train_info/line.aspx?gid=1&lineid=monorail',['東京モノレール']]
];
const railSourceByLine=new Map(railSources.flatMap(([name,url,lines])=>lines.map(line=>[line,{name,url}])));
export function railOfficialSources(lines){
 const grouped=new Map();
 for(const line of lines){
  const source=railSourceByLine.get(line);
  if(!source)continue;
  if(!grouped.has(source.url))grouped.set(source.url,{...source,lines:[]});
  const entry=grouped.get(source.url);
  if(!entry.lines.includes(line))entry.lines.push(line);
 }
 return [...grouped.values()];
}
