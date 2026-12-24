// Fold kana spelling variants so a query typed in hiragana (or with full-size
// kana) still finds katakana titles: べっど / ベツド -> ベッド, てーぶる -> テーブル.
// Kanji readings are not folded; this only normalizes kana notation.
const smallKana={'ァ':'ア','ィ':'イ','ゥ':'ウ','ェ':'エ','ォ':'オ','ッ':'ツ','ャ':'ヤ','ュ':'ユ','ョ':'ヨ','ヮ':'ワ','ヵ':'カ','ヶ':'ケ','ヰ':'イ','ヱ':'エ'};
export const normalizeSearch=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ja')
  .replace(/[ぁ-ゖ]/g,s=>String.fromCharCode(s.charCodeAt(0)+0x60))
  .replace(/[ァィゥェォッャュョヮヵヶヰヱ]/g,s=>smallKana[s]);
export const searchTerms=normalized=>normalized.split(/\s+/).filter(Boolean);

// An amount typed as it is displayed (68,000円 / ¥68,000) should find the
// numeric field stored as 68000. Only a purely numeric term is rewritten,
// so titles containing commas or 円 keep matching as plain text.
const canonicalTerm=term=>/^[¥￥]?[\d,]+円?$/.test(term)
  ?term.replace(/[¥￥,]/g,'').replace(/円$/,'')
  :term;

// Amounts are often remembered in 万/千 notation (6.8万円, 6万8千円) while the
// stored field is 68000. Only a term made solely of digits and 万/千/百/円
// is converted, and the original term is still tried, so a title that
// literally contains such text keeps matching as plain text. A unit with no
// leading digit (千円, 千五百円 in kanji below) means one of that unit.
const manAmount=term=>{
  const match=/^(?:(\d+(?:\.\d+)?)?(万))?(?:(\d+(?:\.\d+)?)?(千))?(?:(\d+(?:\.\d+)?)?(百))?(\d+)?円?$/.exec(term);
  if(!match||!(match[2]||match[4]||match[6]))return null;
  const total=(match[2]?Number(match[1]??1)*10000:0)+(match[4]?Number(match[3]??1)*1000:0)+(match[6]?Number(match[5]??1)*100:0)+Number(match[7]||0);
  return Number.isInteger(total)&&total>0?String(total):null;
};

// Kanji numerals (六万八千円, 十二月十二日) are how amounts and dates are
// often said aloud between the two users, but the stored fields are digits.
// Parse 一〜九 with 十/百/千/万 units; a bare unit means one of it (千円).
const kanjiDigits={'〇':0,'零':0,'一':1,'二':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
const kanjiUnits={'十':10,'百':100,'千':1000};
const kanjiNumber=text=>{
  if(!/^[〇零一二三四五六七八九十百千万]+$/.test(text))return null;
  let total=0,section=0,digit=null;
  for(const char of text){
    if(char in kanjiDigits){
      if(digit!==null)return null;
      digit=kanjiDigits[char];
    }else if(char in kanjiUnits){
      section+=(digit??1)*kanjiUnits[char];digit=null;
    }else{ // 万
      total+=(section+(digit??0)||1)*10000;section=0;digit=null;
    }
  }
  const value=total+section+(digit??0);
  return value>0?value:null;
};
const kanjiAmount=term=>{
  const match=/^([〇零一二三四五六七八九十百千万]+)(円)?$/.exec(term);
  if(!match||(!match[2]&&!/[十百千万]/.test(match[1])))return null;
  const value=kanjiNumber(match[1]);
  return value===null?null:String(value);
};

// Amounts are also remembered approximately (約6.8万円, 68000円くらい).
// Strip the approximation only when what remains starts/ends like a number,
// so words such as 約束 keep matching as plain text.
const approxTerm=term=>{
  let bare=term;
  if(/^約[\d〇零一二三四五六七八九十百千万¥￥]/.test(bare))bare=bare.slice(1);
  // Terms arrive kana-folded, so the suffixes are katakana here.
  if(/[\d円万千百](クライ|グライ|ホド)$/.test(bare))bare=bare.replace(/(クライ|グライ|ホド)$/,'');
  return bare;
};

// Dates are stored as ISO text (2026-12-12) but remembered and displayed as
// 12月12日 / 12/12 / 2026年12月12日, and said as 十二月十二日. Convert those
// notations to the stored form; the original term is still tried for titles
// containing a date.
const pad2=value=>String(value).padStart(2,'0');
const numberPart=text=>/^\d+$/.test(text)?Number(text):kanjiNumber(text);
const dateTerm=term=>{
  let match=/^(\d{4})[年/-](\d{1,2})[月/-](\d{1,2})日?$/.exec(term);
  if(match){
    const[,year,month,day]=match;
    return +month>=1&&+month<=12&&+day>=1&&+day<=31?`${year}-${pad2(month)}-${pad2(day)}`:null;
  }
  match=/^([\d〇零一二三四五六七八九十百千]+)年([\d〇零一二三四五六七八九十]+)月([\d〇零一二三四五六七八九十]+)日$/.exec(term);
  if(match){
    const year=numberPart(match[1]),month=numberPart(match[2]),day=numberPart(match[3]);
    return year>=1000&&year<=9999&&month>=1&&month<=12&&day>=1&&day<=31?`${year}-${pad2(month)}-${pad2(day)}`:null;
  }
  match=/^(?:([\d〇零一二三四五六七八九十]+)月([\d〇零一二三四五六七八九十]+)日|(\d{1,2})\/(\d{1,2}))$/.exec(term);
  if(match){
    const month=match[3]!==undefined?Number(match[3]):numberPart(match[1]);
    const day=match[4]!==undefined?Number(match[4]):numberPart(match[2]);
    return month>=1&&month<=12&&day>=1&&day<=31?`-${pad2(month)}-${pad2(day)}`:null;
  }
  return null;
};

// Deadlines are talked about relatively (今日・明日・明後日) while the stored
// field is an ISO date, so those words found nothing. Convert them against
// today in Asia/Tokyo (the app's basis); the original term is still tried,
// so a title literally containing 明日 keeps matching as plain text. Terms
// arrive kana-folded, hence the katakana spellings.
const relativeDays={'今日':0,'本日':0,'キヨウ':0,'明日':1,'アシタ':1,'明後日':2,'アサツテ':2,'昨日':-1,'キノウ':-1};
const todayIso=()=>{
  try{
    const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
    return ['year','month','day'].map(type=>parts.find(part=>part.type===type).value).join('-');
  }catch{
    const now=new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth()+1)}-${pad2(now.getDate())}`;
  }
};
const shiftIso=(iso,days)=>new Date(Date.parse(iso+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);
const relativeDateTerm=term=>{
  if(!(term in relativeDays))return null;
  return shiftIso(todayIso(),relativeDays[term]);
};

// Deadlines are also talked about as a span (今週・来週・今週末・今月・来月)
// while the stored field is one ISO date, so those words found nothing.
// Expand a span to the ISO dates (or year-month / year prefix) it covers,
// Monday-start weeks, against today in Asia/Tokyo; the original term is
// still tried, so a title literally containing 来週 keeps matching.
const periodTermVariants=term=>{
  // Fixed-date occasions are remembered by name (年末・大晦日・クリスマス)
  // while the stored field is one ISO date, so those words found nothing.
  // Expand them to the month-day they fall on in any year; 年末 is the last
  // three days and 年始 the first three. Terms arrive kana-folded, hence
  // the katakana spellings.
  const goldenWeek=['-04-29','-04-30','-05-01','-05-02','-05-03','-05-04','-05-05','-05-06'];
  const obon=['-08-13','-08-14','-08-15','-08-16'];
  const occasion={'年末':['-12-29','-12-30','-12-31'],'年始':['-01-01','-01-02','-01-03'],
    '年末年始':['-12-29','-12-30','-12-31','-01-01','-01-02','-01-03'],
    '大晦日':['-12-31'],'元日':['-01-01'],'元旦':['-01-01'],
    'クリスマス':['-12-25'],'クリスマスイブ':['-12-24'],
    'バレンタインデー':['-02-14'],'バレンタイン':['-02-14'],'ホワイトデー':['-03-14'],
    'ヒナ祭り':['-03-03'],'コドモノ日':['-05-05'],'七夕':['-07-07'],'ハロウィン':['-10-31'],
    // Fixed-date national holidays and the two long breaks are remembered
    // by name too (憲法記念日・ゴールデンウィーク・お盆). ゴールデン
    // ウィーク spans 4/29-5/6 and お盆 8/13-8/16 here; 春分/秋分 move
    // by a day or so, so their usual range is expanded.
    '建国記念ノ日':['-02-11'],'天皇誕生日':['-02-23'],'昭和ノ日':['-04-29'],
    '憲法記念日':['-05-03'],'ミドリノ日':['-05-04'],'山ノ日':['-08-11'],
    '文化ノ日':['-11-03'],'勤労感謝ノ日':['-11-23'],
    '春分ノ日':['-03-19','-03-20','-03-21'],'秋分ノ日':['-09-22','-09-23','-09-24'],
    'ゴールデンウイーク':goldenWeek,'gw':goldenWeek,'オ盆':obon,'盆休ミ':obon};
  if(term in occasion)return occasion[term];
  // Monday holidays move every year (成人の日・海の日・敬老の日・
  // スポーツの日), so expand the nth Monday for last/this/next year.
  const mondayHoliday={'成人ノ日':[1,2],'海ノ日':[7,3],'敬老ノ日':[9,3],'スポーツノ日':[10,2]};
  if(term in mondayHoliday){
    const[month,nth]=mondayHoliday[term];
    const year=Number(todayIso().slice(0,4));
    return[-1,0,1].map(offset=>{
      const first=new Date(Date.UTC(year+offset,month-1,1));
      const day=1+((8-first.getUTCDay())%7)+(nth-1)*7;
      return `${year+offset}-${pad2(month)}-${pad2(day)}`;
    });
  }
  const week={'先々週':-14,'先週':-7,'今週':0,'来週':7,'再来週':14};
  const weekend={'先週末':-7,'今週末':0,'来週末':7};
  const month={'先月':-1,'今月':0,'来月':1};
  const year={'去年':-1,'昨年':-1,'今年':0,'来年':1};
  // Part-of-month words are just as natural (今月中旬・月末・月初) and found
  // nothing either. Expand them to the days they cover in the named month
  // (bare words mean this month): 上旬 1-10, 中旬 11-20, 下旬 21-end,
  // 月初 first 5 days, 月末 last 5 days, 前半 1-15, 後半 16-end. Terms
  // arrive kana-folded, so の is ノ here.
  const partial=/^(?:(先月|今月|来月)ノ?)?(上旬|中旬|下旬|月初|月末|前半|後半|初|末)$/.exec(term);
  if(partial&&(partial[1]||partial[2].length===2)){
    const[y,m]=todayIso().split('-').map(Number);
    const total=y*12+(m-1)+(partial[1]?month[partial[1]]:0);
    const year2=Math.floor(total/12),month2=total%12+1;
    const lastDay=new Date(Date.UTC(year2,month2,0)).getUTCDate();
    const ranges={'上旬':[1,10],'中旬':[11,20],'下旬':[21,lastDay],'月初':[1,5],'初':[1,5],'月末':[lastDay-4,lastDay],'末':[lastDay-4,lastDay],'前半':[1,15],'後半':[16,lastDay]};
    const[from,to]=ranges[partial[2]];
    return Array.from({length:to-from+1},(_,i)=>`${year2}-${pad2(month2)}-${pad2(from+i)}`);
  }
  // A named weekday in a named week (来週月曜・今週の金曜日) is how a
  // deadline is usually passed on, and found nothing either. Terms arrive
  // kana-folded, so の is ノ here.
  const weekday=/^(先々週|先週|今週|来週|再来週)ノ?([月火水木金土日])曜(?:日)?$/.exec(term);
  if(!(term in week||term in weekend||term in month||term in year||weekday))return[];
  const today=todayIso();
  if(term in month||term in year){
    const[y,m]=today.split('-').map(Number);
    if(term in year)return[`${y+year[term]}-`];
    const total=y*12+(m-1)+month[term];
    return[`${Math.floor(total/12)}-${pad2(total%12+1)}`];
  }
  const dow=new Date(Date.parse(today+'T00:00:00Z')).getUTCDay(); // 0=Sun
  const monday=shiftIso(today,-((dow+6)%7));
  if(weekday)return[shiftIso(monday,week[weekday[1]]+'月火水木金土日'.indexOf(weekday[2]))];
  if(term in weekend){
    const saturday=shiftIso(monday,5+(weekend[term]));
    return[saturday,shiftIso(saturday,1)];
  }
  return Array.from({length:7},(_,i)=>shiftIso(monday,week[term]+i));
};

// Addresses are written both ways (架空町1-2-3 and 架空町1丁目2番3号)
// depending on who typed them, so the other notation found nothing.
// A 丁目・番・号 term also tries the hyphenated form (and 番地 spelling),
// and a short hyphenated group also tries the 丁目・番・号 form. Year-like
// groups (2026-12-12) are excluded so dates keep their own handling.
// The spoken form (1の2の3) is how addresses are passed on by voice, so it
// converts both ways too; terms arrive kana-folded, hence ノ for の.
const addressTermVariants=term=>{
  const num='([\\d〇零一二三四五六七八九十]+)';
  let match=new RegExp(`^${num}丁目${num}番(?:地)?(?:${num}号?)?$`).exec(term);
  if(match){
    const[a,b,c]=[numberPart(match[1]),numberPart(match[2]),match[3]===undefined?null:numberPart(match[3])];
    if(!(a>=1&&b>=1&&(c===null||c>=1)))return[];
    return c===null?[`${a}-${b}`,`${a}丁目${b}番地`,`${a}ノ${b}`]
      :[`${a}-${b}-${c}`,`${a}丁目${b}番${c}号`,`${a}丁目${b}番地${c}号`,`${a}ノ${b}ノ${c}`,`${a}丁目${b}ノ${c}`,`${a}-${b}ノ${c}`,`${a}丁目${b}-${c}`];
  }
  match=new RegExp(`^${num}ノ${num}(?:ノ${num})?$`).exec(term);
  if(match){
    const[a,b,c]=[numberPart(match[1]),numberPart(match[2]),match[3]===undefined?null:numberPart(match[3])];
    if(!(a>=1&&a<=999&&b>=1&&(c===null||c>=1)))return[];
    return c===null?[`${a}-${b}`,`${a}丁目${b}番`,`${a}丁目${b}番地`]
      :[`${a}-${b}-${c}`,`${a}丁目${b}番${c}号`,`${a}丁目${b}番地${c}号`,`${a}丁目${b}ノ${c}`,`${a}-${b}ノ${c}`,`${a}丁目${b}-${c}`];
  }
  // Mixed notations (1丁目2の3・1-2の3・1丁目2-3) are how an address is
  // often copied from a map or read aloud halfway, and found nothing.
  match=new RegExp(`^${num}(?:丁目|-|ノ)${num}(?:番地|番|-|ノ)${num}号?$`).exec(term);
  if(match){
    const[a,b,c]=[numberPart(match[1]),numberPart(match[2]),numberPart(match[3])];
    if(!(a>=1&&a<=999&&b>=1&&c>=1))return[];
    return[`${a}-${b}-${c}`,`${a}丁目${b}番${c}号`,`${a}丁目${b}番地${c}号`,`${a}ノ${b}ノ${c}`,`${a}丁目${b}ノ${c}`,`${a}-${b}ノ${c}`,`${a}丁目${b}-${c}`];
  }
  match=/^(\d{1,3})-(\d{1,4})(?:-(\d{1,4}))?$/.exec(term);
  if(match){
    const[,a,b,c]=match;
    return c===undefined?[`${+a}丁目${+b}番`,`${+a}丁目${+b}番地`,`${+a}ノ${+b}`]
      :[`${+a}丁目${+b}番${+c}号`,`${+a}丁目${+b}番地${+c}号`,`${+a}ノ${+b}ノ${+c}`,`${+a}丁目${+b}ノ${+c}`,`${+a}-${+b}ノ${+c}`,`${+a}丁目${+b}-${+c}`];
  }
  return[];
};

// Phone numbers are remembered with or without hyphens (03-1234-5678 vs
// 0312345678) and sometimes in +81 form, while the stored field keeps the
// typed notation. A hyphenated digit term of phone length also tries its
// digits-only form (and the 0/+81 counterpart); stored fields get a
// separator-free copy below, so either notation finds the other. Short
// digit groups stay plain text so dates and amounts are unaffected.
const phoneTermVariants=term=>{
  if(!/^\+?[\d-]+$/.test(term)||!term.includes('-'))return[];
  const digits=term.replace(/\D/g,'');
  if(digits.length<7)return[];
  const variants=[digits];
  if(digits.startsWith('81')&&digits.length>=11)variants.push('0'+digits.slice(2));
  if(digits.startsWith('0'))variants.push('81'+digits.slice(1));
  return variants;
};

const termVariants=term=>{
  const bare=approxTerm(term);
  const variants=[canonicalTerm(bare)];
  for(const amount of [manAmount(bare),kanjiAmount(bare)]){
    if(amount&&!variants.includes(amount))variants.push(amount);
  }
  const date=dateTerm(bare);if(date&&!variants.includes(date))variants.push(date);
  const relative=relativeDateTerm(bare);if(relative&&!variants.includes(relative))variants.push(relative);
  for(const phone of phoneTermVariants(bare)){
    if(!variants.includes(phone))variants.push(phone);
  }
  for(const period of periodTermVariants(bare)){
    if(!variants.includes(period))variants.push(period);
  }
  for(const address of addressTermVariants(bare)){
    if(!variants.includes(address))variants.push(address);
  }
  if(!variants.includes(term))variants.push(term);
  return variants;
};

// The home counts and list filters call purchase states 未注文 / 受取待ち /
// 実額未入力, but those words are not stored on the item, so searching by
// the name the screen itself uses returned zero hits. Derive the same
// labels purchaseIssues uses (presentation only; definitions unchanged)
// for item-shaped records so the search agrees with the counts.
const orderedStatuses=['注文済み','注文済','注文','受取済み','受取済','受取','受領済み','購入済み','購入済','購入','購入完了','ordered','received','purchased'];
const skippedStatuses=['見送り','不要','skipped'];
const ownedStatuses=['所有','所有済み','所持','owned'];
const purchaseLabels=data=>{
  if(!data||typeof data!=='object')return[];
  if(!('estimatedPrice' in data||'actualPrice' in data||'purchasePlanned' in data))return[];
  const status=data.status??'';
  const owns=data.owned===true||ownedStatuses.includes(status);
  const includes=skippedStatuses.includes(status)?false
    :typeof data.purchasePlanned==='boolean'?data.purchasePlanned
    :orderedStatuses.includes(status)||!owns;
  if(!includes)return[];
  if(!orderedStatuses.includes(status))return(!owns||data.purchasePlanned===true)?['未注文']:[];
  const hasActual=Number.isSafeInteger(data.actualPrice)&&(data.actualPrice!==0||data.actualPriceRecorded===true);
  const labels=[];
  if(['注文済み','注文済','注文','ordered'].includes(status))labels.push('受取待ち');
  if(!hasActual)labels.push('実額未入力');
  return labels;
};

// Cache normalized fields only for the lifetime of this list. New data
// objects or a renamed category get fresh search keys; unused rows are weakly held.
export function createListSearchMatcher(){
  const fieldsByData=new WeakMap();
  return (data,category,terms)=>{
    if(!terms.length)return true;
    let entry=fieldsByData.get(data);
    if(!entry||entry.category!==category){
      // Numeric fields (仮予算・実額・金額・数量など) are searchable too:
      // remembering only the price of an item must not return zero hits.
      const fields=[category,...purchaseLabels(data),...Object.values(data)]
        .filter(value=>typeof value==='string'||Array.isArray(value)||(typeof value==='number'&&Number.isFinite(value)))
        .map(value=>normalizeSearch(typeof value==='string'?value:typeof value==='number'?String(value):JSON.stringify(value)));
      // Separator-free copy of digit-bearing fields (phone numbers above
      // all) so a digits-only query finds a hyphenated stored number.
      for(const value of [...fields]){
        if(/\d/.test(value)&&/[-+()\s]/.test(value)){
          const bare=value.replace(/[-+()\s]/g,'');
          if(bare!==value)fields.push(bare);
        }
      }
      entry={category,fields};fieldsByData.set(data,entry);
    }
    return terms.every(term=>termVariants(normalizeSearch(term)).some(wanted=>entry.fields.some(value=>value.includes(wanted))));
  };
}
