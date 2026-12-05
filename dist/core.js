export const CATEGORIES = ['카페', '음식점', '디저트', '편의점', '상품권', '문화생활', '기타'];
const BRANDS = [
  ['스타벅스','카페',['starbucks']],['투썸플레이스','카페',['투썸','a twosome place']],['메가MGC커피','카페',['메가커피','메가mgc커피']],['컴포즈커피','카페',[]],['이디야','카페',[]],['빽다방','카페',[]],['폴바셋','카페',[]],['커피빈','카페',[]],['할리스','카페',[]],['공차','카페',[]],['매머드커피','카페',['매머드']],
  ['BHC','음식점',['bhc치킨']],['BBQ','음식점',[]],['교촌치킨','음식점',['교촌']],['굽네치킨','음식점',['굽네']],['맘스터치','음식점',[]],['맥도날드','음식점',['mcdonald']],['버거킹','음식점',[]],['롯데리아','음식점',[]],['도미노피자','음식점',['도미노']],['서브웨이','음식점',['subway']],['배달의민족','음식점',['배민']],
  ['배스킨라빈스','디저트',['베스킨라빈스','baskin robbins']],['파리바게뜨','디저트',['파리바게트']],['뚜레쥬르','디저트',[]],['설빙','디저트',[]],['던킨','디저트',[]],['크리스피크림','디저트',[]],
  ['GS25','편의점',[]],['CU','편의점',[]],['세븐일레븐','편의점',['7-eleven']],['이마트24','편의점',[]],
  ['신세계','상품권',[]],['롯데백화점','상품권',[]],['현대백화점','상품권',[]],['컬쳐랜드','상품권',[]],['해피머니','상품권',[]],['올리브영','상품권',[]],
  ['CGV','문화생활',[]],['롯데시네마','문화생활',[]],['메가박스','문화생활',[]],['교보문고','문화생활',[]]
];
const compact = s => s.toLowerCase().replace(/\s+/g, '');
function matches(text, alias) {
  if (/^[a-z\d]{2,3}$/i.test(alias)) return new RegExp(`(^|[^a-z])${alias}([^a-z]|$)`, 'i').test(text);
  return compact(text).includes(compact(alias));
}
export function identifyBrand(text) { return BRANDS.find(([name,,aliases]) => [name,...aliases].some(a=>matches(text,a))); }
export function categoryFor(brand) { return identifyBrand(brand)?.[1] || '기타'; }
export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s;
}
export function todayKey(now=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}
export function daysLeft(expiry, today=todayKey()) {
  return validDate(expiry) ? Math.round((Date.parse(expiry+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000) : null;
}
export function statusOf(item,today=todayKey()) {
  if(item.used) return 'used';
  return daysLeft(item.expiry,today)!==null && daysLeft(item.expiry,today)<0 ? 'expired':'unused';
}
export function parseOCR(text) {
  const lines=text.split(/\n/).map(x=>x.trim()).filter(Boolean);
  const brand=identifyBrand(text)?.[0] || '';
  const dates=[...text.matchAll(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g)].map(m=>({value:`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`,index:m.index})).filter(d=>validDate(d.value));
  const expiryLine = text.search(/유효\s*(기간|기한)|사용\s*기한|만료/);
  const firstLineEnd=expiryLine>=0?text.indexOf('\n',expiryLine):-1;
  let end=firstLineEnd<0?text.length:firstLineEnd;
  if(expiryLine>=0&&!dates.some(d=>d.index>=expiryLine&&d.index<end)){
    const nextEnd=text.indexOf('\n',end+1);end=nextEnd<0?text.length:nextEnd;
  }
  const relevant = expiryLine>=0 ? dates.filter(d=>d.index>=expiryLine && d.index<end) : [];
  const expiry=(relevant.length?relevant:dates).at(-1)?.value || '';
  const amountMatch=text.match(/(?:금액|교환권|금액권|상품권|이용권|가격)\s*[:：]?\s*(\d[\d,]*)\s*원/) || text.match(/(\d[\d,]*)\s*원/);
  const amount=amountMatch?Number(amountMatch[1].replaceAll(',','')):'';
  const labelled=lines.find(x=>/^(?:상품명|제품명|교환상품)\s*[:：]/.test(x));
  const product=labelled?.replace(/^(?:상품명|제품명|교환상품)\s*[:：]\s*/,'') || lines.find(x=>/아메리카노|라떼|커피|치킨|케이크|아이스크림|피자|버거|금액권|상품권|관람권|빙수|세트/.test(x) && !/유효|기간|문의|유의|불가|환불|사용처|고객|http/.test(x) && x!==brand && x.length<90) || '';
  return {brand,product,expiry,amount,category:categoryFor(brand)};
}
export function validateItem(item) {
  if(!item.brand.trim() || !item.product.trim()) return '브랜드명과 상품명을 입력해주세요.';
  if(!validDate(item.expiry)) return '유효기간을 정확히 입력해주세요.';
  if(item.amount!=='' && (!Number.isFinite(Number(item.amount)) || Number(item.amount)<0)) return '금액은 0 이상의 숫자로 입력해주세요.';
  if(!CATEGORIES.includes(item.category)) return '카테고리를 선택해주세요.';
  return '';
}
