// Preset route catalog and public status adapters. Custom routes are link-only.
export const RAIL_GROUPS=Object.freeze({
 'JR東日本':Object.freeze(['山手線','中央線快速','中央・総武線各駅停車','京浜東北線','埼京線','湘南新宿ライン','上野東京ライン','東海道線','横須賀線','総武線快速','京葉線','常磐線','常磐線快速','宇都宮線','内房線','外房線','武蔵野線','南武線','横浜線','青梅線','高崎線']),
 '東京メトロ':Object.freeze(['銀座線','丸ノ内線','日比谷線','東西線','千代田線','有楽町線','半蔵門線','南北線','副都心線']),
 '都営地下鉄':Object.freeze(['浅草線','三田線','新宿線','大江戸線']),
 '私鉄・その他':Object.freeze(['京王線','京王新線','井の頭線','小田急小田原線','小田急多摩線','東急東横線','東急田園都市線','東急目黒線','東急大井町線','東急池上線','東急多摩川線','西武池袋線','西武新宿線','東武東上線','東武スカイツリーライン','京急本線','京成本線','成田スカイアクセス線','つくばエクスプレス','りんかい線','ゆりかもめ','日暮里・舎人ライナー','東京モノレール','相鉄線'])
});
export const RAIL_LIMIT=8, RAIL_KEY='newlife-rail-lines-v2';
export const RAIL_DEFAULT_LINES=Object.freeze(['京王新線','小田急小田原線','千代田線']);
const known=new Set(Object.values(RAIL_GROUPS).flat());
export function normalizeRailLines(value){
 if(!Array.isArray(value))return [...RAIL_DEFAULT_LINES];
 return [...new Set(value.filter(v=>typeof v==='string'&&known.has(v)))].slice(0,RAIL_LIMIT);
}
export function readRailLines(storage){
 try{
  const saved=storage.getItem(RAIL_KEY);
  if(saved!==null)return normalizeRailLines(JSON.parse(saved));
  // v1の既定値（京王新線のみ）だった端末は、追加希望の3路線へ移行する。
  // v1で明示的に選んだ他の組み合わせはそのまま引き継ぐ。
  const legacy=JSON.parse(storage.getItem('newlife-rail-lines-v1'));
  if(Array.isArray(legacy)&&legacy.length===1&&legacy[0]==='京王新線')return [...RAIL_DEFAULT_LINES];
  return normalizeRailLines(legacy);
 }catch{return [...RAIL_DEFAULT_LINES]}
}
export function storeRailLines(storage,lines){try{storage.setItem(RAIL_KEY,JSON.stringify(lines));return true}catch{return false}}

export const RAIL_CONFIG_KEY='newlife-rail-config-v3';
export function normalizeCustomRail(name,url){
 if(typeof name!=='string'||typeof url!=='string')return null;
 const label=name.trim();
 if(!label||label.length>60||known.has(label)||/[\u0000-\u001f\u007f]/.test(label)||url.length>2000)return null;
 try{
  const link=new URL(url.trim());
  if(link.protocol!=='https:'||!link.hostname||link.username||link.password)return null;
  return {name:label,url:link.href};
 }catch{return null}
}
// Preserve a selected custom link if an update introduces the same preset name.
const NEW_PRESET_NAMES=new Set(['常磐線快速','宇都宮線','内房線','外房線']);
export function normalizeRailConfig(value){
 const custom=[],renamed=new Map();
 const entries=Array.isArray(value?.custom)?value.custom:[];
 const reserved=new Set([...known,...entries.map(entry=>typeof entry?.name==='string'?entry.name.trim():'')]);
 for(const entry of entries){
  const original=typeof entry?.name==='string'?entry.name.trim():'';
  let row=normalizeCustomRail(entry?.name,entry?.url);
  if(!row&&NEW_PRESET_NAMES.has(original)&&Array.isArray(value?.lines)&&value.lines.includes(original)&&!renamed.has(original)){
   let alias=original+'（登録リンク）',suffix=2;
   while(reserved.has(alias))alias=original+'（登録リンク'+suffix+++'）';
   row=normalizeCustomRail(alias,entry?.url);
   if(row){renamed.set(original,alias);reserved.add(alias);}
  }
  if(row&&!custom.some(x=>x.name===row.name))custom.push(row);
  if(custom.length===RAIL_LIMIT)break;
 }
 const names=new Set([...known,...custom.map(x=>x.name)]);
 const lines=Array.isArray(value?.lines)?[...new Set(value.lines.map(v=>renamed.get(v)??v).filter(v=>typeof v==='string'&&names.has(v)))].slice(0,RAIL_LIMIT):[...RAIL_DEFAULT_LINES];
 return {lines,custom:custom.filter(x=>lines.includes(x.name))};
}
export function readRailConfig(storage){
 try{
  const raw=storage.getItem(RAIL_CONFIG_KEY);
  if(raw!==null)return normalizeRailConfig(JSON.parse(raw));
 }catch{return {lines:readRailLines(storage),custom:[]}}
 return {lines:readRailLines(storage),custom:[]};
}
export function storeRailConfig(storage,value){
 try{
  const raw=JSON.stringify(normalizeRailConfig(value));
  storage.setItem(RAIL_CONFIG_KEY,raw);
  return storage.getItem(RAIL_CONFIG_KEY)===raw;
 }catch{return false}
}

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
 ['東京モノレール（JR東日本提供）','https://traininfo.jreast.co.jp/train_info/line.aspx?gid=1&lineid=monorail',['東京モノレール']],
 ['相模鉄道','https://www.sotetsu.co.jp/train/status/',['相鉄線']]
];
const railSourceByLine=new Map(railSources.flatMap(([name,url,lines])=>lines.map(line=>[line,{name,url}])));
export function railOfficialSources(lines,custom=[]){
 const grouped=new Map();
 for(const line of lines){
  const source=railSourceByLine.get(line)??custom.map(entry=>normalizeCustomRail(entry?.name,entry?.url)).find(entry=>entry?.name===line);
  if(!source)continue;
  if(!grouped.has(source.url))grouped.set(source.url,{name:railSourceByLine.has(line)?source.name:'登録リンク',url:source.url,lines:[]});
  const entry=grouped.get(source.url);
  if(!entry.lines.includes(line))entry.lines.push(line);
 }
 return [...grouped.values()];
}

// Automatic status providers, replaceable per operator. Only lines listed
// here are auto-fetched; every other line stays "未取得" with its official
// link. A failed or missing response is never shown as normal operation.
// Toei data: 東京都交通局・公共交通オープンデータ協議会, CC BY 4.0, via the
// keyless ODPT public endpoint. Keio/Odakyu/Tokyo Metro need a registered
// ODPT key (Keio may be challenge-only) and Odakyu forbids republishing its
// status page, so those three lines use the next-best source the user
// approved: the public Bluesky posts of 運行状況Bot(関東), fetched from the
// keyless Bluesky public API. The bot posts the list of disrupted lines
// when the list changes (not on a fixed interval). Missing entries do not
// prove normal operation; reference results are explicitly labelled, and old
// lists are shown as unconfirmed rather than current.
// If this source stops working, replace this provider; the official links
// above stay as the fallback.
export const RAIL_AUTO_LINES=Object.freeze({
 '浅草線':'odpt.Railway:Toei.Asakusa',
 '三田線':'odpt.Railway:Toei.Mita',
 '新宿線':'odpt.Railway:Toei.Shinjuku',
 '大江戸線':'odpt.Railway:Toei.Oedo',
 '日暮里・舎人ライナー':'odpt.Railway:Toei.NipporiToneri'
});
// App line name -> name used in the bot's posts.
export const RAIL_BOT_LINES=Object.freeze({
 '京王新線':'京王新線',
 '小田急小田原線':'小田急小田原線',
 '銀座線':'東京メトロ銀座線',
 '丸ノ内線':'東京メトロ丸ノ内線',
 '日比谷線':'東京メトロ日比谷線',
 '東西線':'東京メトロ東西線',
 '千代田線':'東京メトロ千代田線',
 '有楽町線':'東京メトロ有楽町線',
 '半蔵門線':'東京メトロ半蔵門線',
 '南北線':'東京メトロ南北線',
 '副都心線':'東京メトロ副都心線',
 // Exact headers observed in the public author feed on 2026-12-31 JST.
 '中央線快速':'中央線(快速)[東京～高尾]',
 '中央・総武線各駅停車':'中央総武線(各停)',
 '湘南新宿ライン':'湘南新宿ライン',
 '南武線':'南武線[川崎～立川]',
 '高崎線':'高崎線',
 '東武スカイツリーライン':'東武スカイツリーライン',
 '上野東京ライン':'上野東京ライン',
 '京葉線':'京葉線',
 '東海道線':'東海道本線[東京～熱海]',
 '横須賀線':'横須賀線',
 '総武線快速':'総武線(快速)[東京～千葉]',
 '京浜東北線':'京浜東北根岸線',
 '青梅線':'青梅線',
 '東武東上線':'東武東上線',
 '東急東横線':'東急東横線',
 '京急本線':'京急本線',
 '相鉄線':'相鉄線',
 // Exact headers observed in the public author feed on 2027-01-01 JST.
 '常磐線':'常磐線[品川～いわき]',
 '常磐線快速':'常磐線(快速)[品川～取手]',
 '宇都宮線':'宇都宮線',
 '内房線':'内房線',
 '外房線':'外房線'
});
// Quiet statuses collapse into one small line on the home card; anything
// else (delay, suspension, planned cancellations) is shown prominently.
export function isQuietRailStatus(status){
 return typeof status==='string'&&(status==='15分以上の遅延なし'||/^(遅延情報なし|平常運転|平常|ほぼ平常)/.test(status));
}
export const RAIL_AUTO_LINE_NAMES=Object.freeze([...Object.keys(RAIL_AUTO_LINES),...Object.keys(RAIL_BOT_LINES)]);
export const RAIL_AUTO_ATTRIBUTION='都営：東京都交通局・公共交通オープンデータ協議会（CC BY 4.0）／その他のBot対応路線：運行状況Bot(関東)のBluesky公開投稿（非公式・変化時に投稿される異常路線一覧）';
export const RAIL_BOT_UNCONFIRMED='Bot掲載なし（運行未確認）';
export const RAIL_BOT_AGED='Bot情報が古い（運行未確認）';
export function railSourceLabel(line){
 return Object.hasOwn(RAIL_AUTO_LINES,line)?'公式API':Object.hasOwn(RAIL_BOT_LINES,line)?'Bot参考':'リンクのみ';
}
export const RAIL_REFRESH_INTERVAL_MS=5*60*1000;
export const RAIL_RESUME_THROTTLE_MS=30*1000;
const autoLineSet=new Set(RAIL_AUTO_LINE_NAMES);
const quietLabel=status=>status==='15分以上の遅延なし'?status:status.startsWith('遅延情報なし')?'遅延情報なし':'平常';
export function summarizeRailView({shown=[],statuses={},state='idle',failedLines=[],demo=false}={}){
 const failedSet=new Set(failedLines);
 const loading=state==='loading';
 const alerts=[],quietGroups=new Map(),uncertainGroups=new Map(),failed=[],loadingLines=[],unfetched=[];
 for(const line of shown){
  const status=statuses[line];
  if(status&&(status.status===RAIL_BOT_UNCONFIRMED||status.status===RAIL_BOT_AGED)){
   if(!uncertainGroups.has(status.status))uncertainGroups.set(status.status,[]);
   uncertainGroups.get(status.status).push(line);
  }else if(status&&isQuietRailStatus(status.status)){
   const label=(status.reference?'Bot参考：':'')+quietLabel(status.status);
   if(!quietGroups.has(label))quietGroups.set(label,[]);
   quietGroups.get(label).push(line);
  }else if(status){
   alerts.push({line,status});
  }else if(autoLineSet.has(line)&&(state==='failed'||failedSet.has(line))){
   failed.push(line);
  }else if(autoLineSet.has(line)&&loading){
   loadingLines.push(line);
  }else{
   unfetched.push(line);
  }
 }
 const failedAny=failed.length>0||state==='failed';
 const chip=alerts.length?`⚠ ${alerts.length}路線に乱れ`
  :failedAny?(quietGroups.size?'一部取得失敗':'取得失敗')
  :quietGroups.size?[...quietGroups.keys()].join('・')
  :uncertainGroups.size?'運行未確認'
  :loading?'取得中…':demo?'未取得（デモ）':'未取得';
 const showChip=shown.length>0&&(alerts.length>0||failedAny||!quietGroups.size);
 return {
  alerts,quietGroups:[...quietGroups],uncertainGroups:[...uncertainGroups],failed,loadingLines,unfetched,
  loading,failedAny,chip,showChip,
  failedLabel:'取得できませんでした',
  unfetchedLabel:demo?'未取得（デモ）':'未取得',
 };
}
// The bot posts when the disrupted-line list changes, not as a heartbeat:
// gaps of hours with no post are normal (observed 2026-12-26: last post
// 09:50 JST, still current at 11:40). A 25-minute freshness cutoff therefore
// discarded valid lists as 取得失敗. Accept lists up to 12 hours old and
// surface the list time (status.date / 情報日時). After 90 minutes show
// unconfirmed, and after 12 hours treat the feed as unavailable.
const BOT_STALE_MS=12*60*60*1000, BOT_REFERENCE_FRESH_MS=90*60*1000, BOT_CLUSTER_MS=3*60*1000;
function cleanBotStatus(raw){
 const afterArrow=raw.includes('➡️')?raw.split('➡️').pop():raw;
 return afterArrow.replace(/[^\p{L}\p{N}・ー〜~()（）/／\s]/gu,'').trim();
}
export function parseBotFeed(feed,now=Date.now()){
 const posts=(Array.isArray(feed)?feed:[])
  .map(item=>({text:item?.post?.author?.did==='did:plc:f2nbethp4g7xfdthyv2wipjo'?item?.post?.record?.text:undefined,at:Date.parse(item?.post?.record?.createdAt)}))
  .filter(post=>typeof post.text==='string'&&Number.isFinite(post.at))
  .sort((a,b)=>b.at-a.at);
 if(!posts.length)throw Error('rail fetch failed');
 const newest=posts[0].at;
 if(now-newest>BOT_STALE_MS||newest-now>3*60*1000)throw Error('rail fetch failed');
 const found=new Map();
 for(const post of posts){
  if(newest-post.at>BOT_CLUSTER_MS)break;
  for(const block of post.text.split(/\n\s*\n/)){
   const rows=block.split('\n').map(row=>row.trim()).filter(Boolean);
   if(!rows.length)continue;
   let header=rows[0],rest=rows.slice(1);
   if(!header.includes(':')&&rest[0]?.startsWith(':')){header+=rest[0];rest=rest.slice(1)}
   const match=header.match(/^(.+?)\s*:\s*(.+)$/);
   if(!match)continue;
   const [,name,statusRaw]=match;
   if(found.has(name))continue;
   const status=cleanBotStatus(statusRaw);
   if(!status)continue;
   found.set(name,{status,text:rest.join(' ').trim()});
  }
 }
 if(!found.size)throw Error('rail fetch failed');
 const result={};
 for(const [line,botName] of Object.entries(RAIL_BOT_LINES)){
  const hit=found.get(botName);
  if(hit&&!hit.status)continue;
  result[line]={
   status:now-newest>BOT_REFERENCE_FRESH_MS?RAIL_BOT_AGED:hit?hit.status:RAIL_BOT_UNCONFIRMED,
   text:'',date:new Date(newest).toISOString(),valid:null,reference:true
  };
 }
 return result;
}
// Bound both response and JSON decoding, so one stalled source cannot stall the card.
export async function fetchRailJson(url,fetchFn,timeoutMs=8000){
 const controller=new AbortController();
 let timer;
 try{
  return await Promise.race([
   (async()=>{const response=await fetchFn(url,{signal:controller.signal});if(!response?.ok)throw Error('rail fetch failed');return await response.json()})(),
   new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('rail request timeout'))},timeoutMs)})
  ]);
 }finally{clearTimeout(timer)}
}
const railProviders=[
 {id:'odpt-toei-public',lines:Object.keys(RAIL_AUTO_LINES),
  async fetchStatus(fetchFn){
   const rows=await fetchRailJson('https://api-public.odpt.org/api/v4/odpt:TrainInformation?odpt:operator=odpt.Operator:Toei',fetchFn);
   if(!Array.isArray(rows))throw Error('rail fetch failed');
   const byRailway=new Map(rows.map(row=>[row?.['odpt:railway'],row]));
   const result={};
   for(const [line,railway] of Object.entries(RAIL_AUTO_LINES)){
    const row=byRailway.get(railway);
    const text=typeof row?.['odpt:trainInformationText']?.ja==='string'?row['odpt:trainInformationText'].ja:'';
    const declared=row?.['odpt:trainInformationStatus']?.ja;
    const valid=row?.['dct:valid']??null;
    // ODPT Toei can omit trainInformationStatus in the explicit 15-minute threshold notice.
    // Neither the threshold nor a missing field warrants a normal-service claim.
    if(valid!==null&&(!Number.isFinite(Date.parse(valid))||Date.parse(valid)<=Date.now()))continue;
    const threshold=text.normalize('NFKC').replace(/\s/g,'')==='現在、15分以上の遅延はありません。';
    const status=typeof declared==='string'&&declared.trim()?declared.trim():threshold?'15分以上の遅延なし':null;
    if(!status)continue;
    result[line]={status,text,date:row?.['dc:date']??null,valid};
   }
   return result;
  }},
 {id:'bluesky-train-kanto-bot',lines:Object.keys(RAIL_BOT_LINES),retry:true,
  async fetchStatus(fetchFn){
   const body=await fetchRailJson('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=train-kanto.bsky.social&limit=50',fetchFn);
   return parseBotFeed(body?.feed);
  }}
];
// Returns {statuses, failedLines, fetchedAt}; throws when every applicable provider fails.
export async function fetchRailStatuses(lines,fetchFn=globalThis.fetch){
 const wanted=lines.filter(line=>railProviders.some(p=>p.lines.includes(line)));
 if(!wanted.length)return {statuses:{},failedLines:[],fetchedAt:null};
 const statuses={};const failedLines=[];
 // Independent sources are requested together. Each keeps its own timeout/retry;
 // merge in provider order after settlement, not network completion order.
 const requests=railProviders.map(provider=>({provider,target:wanted.filter(line=>provider.lines.includes(line))})).filter(request=>request.target.length);
 const results=await Promise.all(requests.map(async({provider,target})=>{
  let result;
  try{result=await provider.fetchStatus(fetchFn)}
  catch{if(provider.retry){try{result=await provider.fetchStatus(fetchFn)}catch{}}}
  return {target,result};
 }));
 for(const {target,result} of results){
  for(const line of target){
   if(result?.[line]?.status)statuses[line]=result[line];
   else failedLines.push(line);
  }
 }
 if(failedLines.length&&!Object.keys(statuses).length)throw Error('rail fetch failed');
 // fetchedAt carries the oldest source timestamp so the UI can show 情報日時
 // (when the information is from), not the moment this device fetched it.
 const dates=Object.values(statuses).map(v=>Date.parse(v?.date)).filter(Number.isFinite);
 return {statuses,failedLines,fetchedAt:dates.length?new Date(Math.min(...dates)).toISOString():null};
}
