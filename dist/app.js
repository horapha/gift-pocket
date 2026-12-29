import {walletChanges,saveWalletChanges} from './sync.js';
import {CATEGORIES,categoryFor,parseOCR,daysLeft,statusOf,validateItem,todayKey} from './core.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons=['☕','♧','♧','▤','▧','▷','◇'];
const money=n=>Number(n).toLocaleString('ko-KR');
const SYNC_API='https://moa-family-sync.jang-lab-7826.chatgpt.site', SHARE_APP_URL='https://horapha.github.io/gift-pocket/';
let records=[], demo=false, drafts=[], worker=null, busy=false, generation=0, detailId=null, zoom=1, imageBase=500;
let filters={status:'all',category:'all',soon:false}, urls=[],draftUrls=[], imageUrl=null, toastTimer;
let sharedConfig=null,remoteEtag=null,remoteBusy=false,remotePoll=null,shareLink='',syncGeneration=0,remoteReadBusy=false,walletLoading=true,photoLoading=false;
function randomSecret(){const b=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function shareFromFragment(){const m=location.hash.match(/^#wallet=([\da-f-]{36})\.([\w-]{40,60})\.([\w-]{40,60})$/i);return m?{id:m[1],token:m[2],key:m[3]}:null;}
function shareHref(config){return `${SHARE_APP_URL}#wallet=${config.id}.${config.token}.${config.key}`;}
function saveShareConfig(config){sharedConfig=config;shareLink=shareHref(config);try{localStorage.setItem('moa.sharedWallet',JSON.stringify(config));}catch{history.replaceState(null,'',`${location.pathname}${location.search}#wallet=${config.id}.${config.token}.${config.key}`);}}
function loadSavedShare(){const fromLink=shareFromFragment();if(fromLink){saveShareConfig(fromLink);return fromLink;}try{const v=JSON.parse(localStorage.getItem('moa.sharedWallet')||'null');if(v&&/^[\da-f-]{36}$/i.test(v.id)&&/^[\w-]{40,60}$/.test(v.token)&&/^[\w-]{40,60}$/.test(v.key)){shareLink=shareHref(v);return v;}}catch{}return null;}
async function importedKey(config=sharedConfig){const raw=Uint8Array.from(atob(config.key.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));return crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);}
function bytes64(bytes){let out='';const a=new Uint8Array(bytes);for(let i=0;i<a.length;i+=0x8000)out+=String.fromCharCode(...a.subarray(i,i+0x8000));return btoa(out);}
function from64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
async function encryptData(data,config=sharedConfig){const iv=crypto.getRandomValues(new Uint8Array(12)),key=await importedKey(config);const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);const result=new Uint8Array(iv.length+encrypted.byteLength);result.set(iv);result.set(new Uint8Array(encrypted),iv.length);return result;}
async function decryptData(bytes,config=sharedConfig){const input=new Uint8Array(bytes),key=await importedKey(config);return crypto.subtle.decrypt({name:'AES-GCM',iv:input.subarray(0,12)},key,input.subarray(12));}
function vaultUrl(id,kind='state',photoId=''){return `${SYNC_API}/api/v1/vaults/${id}/${kind}${photoId?`/${photoId}`:''}`;}
async function vaultFetch(config,url,options={}){const headers=new Headers(options.headers||{});headers.set('X-Wallet-Key',config.token);return fetch(url,{...options,headers,cache:'no-store'});}
async function readVault(config){
 const res=await vaultFetch(config,vaultUrl(config.id));
 if(!res.ok)throw new Error(res.status===401?'초대 링크가 올바르지 않아요.':res.status===404?'공유 지갑을 찾을 수 없어요. 초대 링크를 확인해주세요.':'가족 지갑에 연결하지 못했어요.');
 const etag=res.headers.get('ETag'),encrypted=await res.arrayBuffer(),decoded=await decryptData(encrypted,config);
 const data=JSON.parse(new TextDecoder().decode(decoded));
 if(!Array.isArray(data.items))throw new Error('공유 지갑 데이터 형식이 올바르지 않아요.');
 return {etag,items:data.items.map(raw=>{const cached=records.find(x=>x.id===raw.id&&x.remoteImageId===raw.remoteImageId);return {...raw,image:cached?.image||null};})};
}
async function hydratePhotos(config){
 if(photoLoading||sharedConfig!==config)return;photoLoading=true;
 const pending=records.filter(x=>x.remoteImageId&&!x.image).map(x=>({id:x.id,remoteImageId:x.remoteImageId,imageType:x.imageType}));
 let changed=false;
 async function next(){while(pending.length&&sharedConfig===config){const photo=pending.shift();try{
  const bytes=await timeout((async()=>{const res=await vaultFetch(config,vaultUrl(config.id,'photos',photo.remoteImageId));if(!res.ok)throw new Error('photo unavailable');return res.arrayBuffer();})(),30000);
  const image=new Blob([await decryptData(bytes,config)],{type:photo.imageType||'image/jpeg'});
  if(sharedConfig!==config)return;
  const current=records.find(x=>x.id===photo.id&&x.remoteImageId===photo.remoteImageId);
  if(current&&!current.image){current.image=image;changed=true;}
 }catch{/* Keep the gift visible and retry its image on a later refresh. */}}}
 try{await Promise.all([next(),next(),next()]);}finally{photoLoading=false;if(changed&&sharedConfig===config&&!walletLoading){render();if($('#detailDialog').open)showDetail(detailId);}}
}
async function putVault(config,items,etag){const uploaded=[];for(const item of items){if(item.image&&!item.remoteImageId){item.remoteImageId=crypto.randomUUID();item.imageType=item.image.type||'image/jpeg';const encrypted=await encryptData(await item.image.arrayBuffer(),config);const res=await vaultFetch(config,vaultUrl(config.id,'photos',item.remoteImageId),{method:'PUT',body:encrypted});if(!res.ok)throw new Error('기프티콘 사진을 공유 저장소에 올리지 못했어요.');uploaded.push(item.remoteImageId);}}
 const payload=items.map(({image,...item})=>item);const encrypted=await encryptData(new TextEncoder().encode(JSON.stringify({items:payload})),config);const headers={'content-type':'application/octet-stream'};if(etag)headers['If-Match']=etag;else headers['If-None-Match']='*';const res=await vaultFetch(config,vaultUrl(config.id),{method:'PUT',headers,body:encrypted});if(res.status===409){const error=new Error('가족의 변경과 겹쳐 저장하지 못했어요. 잠시 후 다시 눌러주세요.');error.code='conflict';throw error;}if(!res.ok)throw new Error(res.status===413?'공유 지갑 데이터가 너무 커요. 사진을 정리한 뒤 다시 시도해주세요.':'공유 지갑에 저장하지 못했어요. 인터넷 연결을 확인해주세요.');return res.headers.get('ETag');}
async function activateShared(config,{announce=false}={}){walletLoading=true;sharedConfig=config;render();$('#headingHelp').textContent='가족과 함께 보는 지갑이에요. 변경 사항이 자동으로 동기화됩니다.';$('#mainHeading').childNodes[0].textContent='가족 공유 지갑';const result=await readVault(config);records=result.items;remoteEtag=result.etag;walletLoading=false;render();void hydratePhotos(config);updateShareDialog();if(announce)toast('가족 공유 지갑에 연결했어요.');if(remotePoll)clearInterval(remotePoll);remotePoll=setInterval(()=>refreshShared(true),8000);}
async function refreshShared(silent=false){if(!sharedConfig||remoteBusy||remoteReadBusy||walletLoading)return;remoteReadBusy=true;const config=sharedConfig,version=syncGeneration;try{const latest=await readVault(config);if(sharedConfig!==config||remoteBusy||version!==syncGeneration)return;if(latest.etag&&latest.etag!==remoteEtag){records=latest.items;remoteEtag=latest.etag;render();if($('#detailDialog').open)showDetail(detailId);if(!silent)toast('가족 지갑을 최신 내용으로 업데이트했어요.');}void hydratePhotos(config);}catch(e){if(!silent)failure(e);}finally{remoteReadBusy=false;}}
async function saveActive(items,removeId){if(walletLoading)throw new Error('지갑을 불러온 뒤 다시 시도해주세요.');if(remoteBusy)throw new Error('저장 중이에요. 잠시만 기다려주세요.');remoteBusy=true;syncGeneration++;try{if(!sharedConfig){await writeAll(items,removeId);records=await readAll();return;}const config=sharedConfig,changes=walletChanges(records,items);const result=await saveWalletChanges(changes,()=>readVault(config,{photos:false}),(next,etag)=>putVault(config,next,etag));remoteEtag=result.etag;records=result.items;render();void hydratePhotos(config);}finally{remoteBusy=false;syncGeneration++;}}
let dbPromise;
function database(){return dbPromise??=new Promise((resolve,reject)=>{const req=indexedDB.open('moa-gift-pocket',1);req.onupgradeneeded=()=>req.result.createObjectStore('gifts',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function readAll(){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('gifts');const r=tx.objectStore('gifts').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function writeAll(items,removeId){const db=await database();return new Promise((resolve,reject)=>{const tx=db.transaction('gifts','readwrite'),store=tx.objectStore('gifts');if(removeId)store.delete(removeId);for(const item of items)store.put(item);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('저장이 취소됐어요.'));});}
function toast(s){const dialog=document.querySelector('dialog[open]');(dialog||document.body).append($('#toast'));$('#toast').textContent=s;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,5000);}
function failure(e){console.error(e);toast(e?.name==='QuotaExceededError'?'저장 공간이 부족해요. 백업 후 불필요한 사진을 정리해주세요.':(e?.message||'처리하지 못했어요. 저장 공간과 브라우저 설정을 확인해주세요.'));}
function urlFor(blob,group=urls){const u=URL.createObjectURL(blob);group.push(u);return u;}
function clearUrls(group){group.forEach(u=>URL.revokeObjectURL(u));group.length=0;}
function relativeDate(offset){const d=new Date(todayKey()+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);}
function samples(){return [
 {id:'demo1',brand:'스타벅스',product:'카페 아메리카노 T',category:'카페',amount:4700,expiry:relativeDate(3),color:'#e4eee7'},
 {id:'demo2',brand:'배스킨라빈스',product:'달콤한 쿼터 아이스크림',category:'디저트',amount:18500,expiry:relativeDate(15),color:'#f8e9ee'},
 {id:'demo3',brand:'BHC',product:'뿌링클 + 콜라 1.25L',category:'음식점',amount:23000,expiry:relativeDate(28),color:'#fbf0d9'},
 {id:'demo4',brand:'GS25',product:'모바일 금액권 1만원',category:'편의점',amount:10000,expiry:relativeDate(0),color:'#e4eef8'},
 {id:'demo5',brand:'CGV',product:'영화 관람권',category:'문화생활',amount:15000,expiry:relativeDate(-2),color:'#efe9f7'},
 {id:'demo6',brand:'투썸플레이스',product:'스트로베리 초콜릿 생크림',category:'카페',amount:6700,expiry:relativeDate(10),used:true,color:'#f3e8e8'}];}
function source(){return demo?samples():records;}
function badge(item){const state=statusOf(item),d=daysLeft(item.expiry);return state==='used'?['사용 완료','used']:state==='expired'?['만료','expired']:[d===0?'오늘 만료':d===null?'날짜 확인':`D-${d}`,d!==null&&d<=7?'urgent':''];}
function render(){
 const locked=walletLoading;
 for(const selector of ['#uploadBtn','#heroUpload','#fileInput','#restoreBtn','#restoreInput','#mobileRestore','#backupBtn','#mobileBackup','#demoBtn','#shareBtn','#shareNav']){const control=$(selector);if(control)control.disabled=locked;}
 $('#grid').setAttribute('aria-busy',String(locked));
 if(locked){for(const id of ['headingCount','navCount','allTabCount','soonCount','unusedStat','soonStat','amountStat'])$('#'+id).textContent='…';$('#mainHeading').childNodes[0].textContent=sharedConfig?'가족 공유 지갑':'나의 기프티콘';$('#headingHelp').textContent=sharedConfig?'가족 지갑을 불러오고 있어요…':'지갑을 불러오고 있어요…';$('#grid').innerHTML='<div class="empty" role="status"><h3>지갑을 불러오는 중이에요…</h3><p>목록과 사진을 확인하고 있어요.</p></div>';return;}
 clearUrls(urls);const all=source(),unused=all.filter(x=>statusOf(x)==='unused'),soon=unused.filter(x=>daysLeft(x.expiry)!==null&&daysLeft(x.expiry)<=7);
 $('#mainHeading').childNodes[0].textContent=sharedConfig?'가족 공유 지갑':'나의 기프티콘';$('#headingHelp').textContent=sharedConfig?'가족과 함께 보는 지갑이에요. 변경 사항이 자동으로 동기화됩니다.':'받은 마음은 모아두고, 좋은 순간에 꺼내 쓰세요.';$('#shareBtn').textContent=sharedConfig?'공유 설정':'가족과 공유';
 $('#headingCount').textContent=all.length;$('#navCount').textContent=all.length;$('#allTabCount').textContent=all.length;$('#soonCount').textContent=soon.length;
 $('#unusedStat').innerHTML=`${unused.length}<small>개</small>`;$('#soonStat').innerHTML=`${soon.length}<small>개</small>`;$('#amountStat').innerHTML=`${money(unused.reduce((s,x)=>s+Number(x.amount||0),0))}<small>원</small>`;
 $('#demoNotice').hidden=!demo;$('#categorySelect').value=filters.category;
 document.querySelectorAll('[data-status]').forEach(b=>b.classList.toggle('selected',b.dataset.status===filters.status));
 $('#allNav').classList.toggle('active',!filters.soon&&filters.category==='all');$('#soonNav').classList.toggle('active',filters.soon);
 document.querySelectorAll('[data-category]').forEach(b=>b.classList.toggle('active',b.dataset.category===filters.category));
 $('#activeFilter').textContent=[filters.soon?'7일 이내 만료되는 미사용 기프티콘':'',filters.category!=='all'?filters.category:''].filter(Boolean).join(' · ');
 const search=$('#search').value.toLocaleLowerCase().replace(/\s/g,'');
 let items=all.filter(x=>(filters.status==='all'||statusOf(x)===filters.status)&&(filters.category==='all'||x.category===filters.category)&&(!filters.soon||soon.some(s=>s.id===x.id))&&(`${x.brand}${x.product}`.toLocaleLowerCase().replace(/\s/g,'').includes(search)));
 const sort=$('#sort').value;items.sort((a,b)=>sort==='brand'?a.brand.localeCompare(b.brand,'ko'):sort==='newest'?(b.createdAt||0)-(a.createdAt||0):a.expiry.localeCompare(b.expiry));
 $('#grid').innerHTML=items.length?items.map(item=>{const [label,cls]=badge(item);return `<button class="gift-card" data-id="${esc(item.id)}" aria-label="${esc(item.brand+' '+item.product+' 상세 보기')}"><div class="card-image"${item.color?` style="background:${item.color}"`:''}>${item.image?`<img src="${urlFor(item.image)}" alt="${esc(item.product)} 원본" loading="lazy">`:`<span class="sample-letter">${esc(item.brand.slice(0,1))}</span><span class="sample-label">${item.remoteImageId?'사진 불러오는 중':'SAMPLE GIFT'}</span>`}<span class="badge ${cls}">${label}</span></div><div class="card-info"><div class="card-brand">${esc(item.brand)} · ${esc(item.category)}</div><h3>${esc(item.product)}</h3><div class="card-bottom"><span>${esc(item.expiry.replaceAll('-','.'))}까지</span><strong>${item.amount===''?'금액 미입력':money(item.amount)+'원'}</strong></div></div></button>`;}).join(''):`<div class="empty"><div class="empty-icon">▧</div><h3>${all.length?'찾으시는 기프티콘이 없어요':'첫 번째 선물을 모아볼까요?'}</h3><p>${all.length?'검색어나 필터를 바꾸어 다시 찾아보세요.':'사진첩에 잠들어 있는 기프티콘을 꺼내보세요.<br>여러 장을 선택하면 한 번에 정리해드릴게요.'}</p><button class="secondary" id="emptyAction">${all.length?'필터 초기화':'사진첩에서 가져오기'}</button></div>`;
 $('#emptyAction')?.addEventListener('click',()=>all.length?resetFilters():$('#fileInput').click());
 document.querySelectorAll('.gift-card').forEach(b=>b.onclick=()=>showDetail(b.dataset.id));
}
function resetFilters(){filters={status:'all',category:'all',soon:false};$('#search').value='';render();}
$('#categoryNav').innerHTML=CATEGORIES.map((c,i)=>`<button class="nav" data-category="${c}"><span>${icons[i]}</span>${c}</button>`).join('');
$('#categorySelect').insertAdjacentHTML('beforeend',CATEGORIES.map(c=>`<option>${c}</option>`).join(''));
document.querySelectorAll('[data-category]').forEach(b=>b.onclick=()=>{filters.category=b.dataset.category;filters.soon=false;render();});
document.querySelectorAll('[data-status]').forEach(b=>b.onclick=()=>{filters.status=b.dataset.status;filters.soon=false;render();});
$('#allNav').onclick=resetFilters;$('#soonNav').onclick=()=>{filters={status:'unused',category:'all',soon:true};render();};
$('#categorySelect').onchange=e=>{filters.category=e.target.value;render();};$('#search').oninput=render;$('#sort').onchange=render;
$('#demoBtn').onclick=()=>{demo=!demo;resetFilters();};$('#exitDemo').onclick=()=>{demo=false;resetFilters();};
$('#uploadBtn').onclick=$('#heroUpload').onclick=()=>$('#fileInput').click();
function updateShareDialog(){const linked=!!sharedConfig;$('#shareStatus').textContent=linked?'이 기기에서 가족 공유 지갑에 연결돼 있어요. 가족이 저장한 내용은 약 8초 안에 반영됩니다.':'내 기기에만 저장 중이에요. 가족 공유를 시작하면 목록과 사진을 암호화해 동기화합니다.';$('#inviteField').hidden=!linked;$('#inviteUrl').value=linked?shareLink:'';$('#startShare').hidden=linked;$('#copyInvite').hidden=!linked;$('#leaveShare').hidden=!linked;}
$('#shareBtn').onclick=()=>{$('#shareDialog').showModal();updateShareDialog();};$('#shareNav').onclick=()=>$('#shareBtn').click();$('#closeShare').onclick=()=>$('#shareDialog').close();
$('#startShare').onclick=async()=>{if(sharedConfig||busy)return;const local=[...records];$('#startShare').disabled=true;$('#shareStatus').textContent='초대 링크와 암호화 키를 만들고 있어요…';try{const config={id:crypto.randomUUID(),token:randomSecret(),key:randomSecret()};const first=await encryptData(new TextEncoder().encode(JSON.stringify({items:[]})),config);const initial=await vaultFetch(config,vaultUrl(config.id),{method:'PUT',headers:{'content-type':'application/octet-stream','If-None-Match':'*'},body:first});if(!initial.ok)throw new Error('가족 지갑을 만들지 못했어요.');let etag=initial.headers.get('ETag');etag=await putVault(config,local,etag);saveShareConfig(config);await activateShared(config);$('#shareStatus').textContent='가족 공유 지갑을 만들었어요. 아래 초대 링크를 가족에게 보내주세요.';toast('가족 공유 지갑을 만들었어요.');}catch(e){failure(e);$('#shareStatus').textContent=e.message||'공유 지갑을 만들지 못했어요. 다시 시도해주세요.';}finally{$('#startShare').disabled=false;}};
$('#copyInvite').onclick=async()=>{if(!sharedConfig)return;try{await navigator.clipboard.writeText(shareLink);toast('초대 링크를 복사했어요. 가족에게 전달해주세요.');}catch{$('#inviteUrl').focus();$('#inviteUrl').select();toast('링크를 선택했어요. 복사해 가족에게 전달해주세요.');}};
$('#leaveShare').onclick=async()=>{if(!confirm('이 기기에서 공유 지갑 연결을 해제할까요? 가족 지갑은 삭제되지 않아요.'))return;sharedConfig=null;remoteEtag=null;if(remotePoll)clearInterval(remotePoll);remotePoll=null;try{localStorage.removeItem('moa.sharedWallet');}catch{}history.replaceState(null,'',location.pathname+location.search);records=await readAll();resetFilters();updateShareDialog();$('#shareDialog').close();toast('이 기기에서 공유 지갑 연결을 해제했어요.');};
async function imageHash(blob){const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');}
function timeout(p,ms){let timer;return Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(new Error('시간 초과')),ms))]).finally(()=>clearTimeout(timer));}
let enginePromise;
function loadEngine(){if(window.Tesseract)return Promise.resolve();if(enginePromise)return enginePromise;enginePromise=timeout(new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';s.onload=resolve;s.onerror=()=>reject(new Error('OCR 다운로드 실패'));document.head.append(s);}),30000).catch(e=>{enginePromise=null;throw e;});return enginePromise;}
async function terminateWorker(){const old=worker;worker=null;if(old)try{await old.terminate();}catch{}}
function reviewMarkup(d,i){return `<article class="review-row" data-index="${i}"><img class="review-preview" src="${urlFor(d.image,draftUrls)}" alt="등록할 기프티콘 ${i+1}"><div class="review-fields">${[['brand','브랜드명','text'],['product','상품명','text'],['expiry','유효기간','date'],['amount','금액 (선택)','number']].map(([key,label,type])=>`<label class="field${key==='product'?' wide':''}">${label}<input data-field="${key}" type="${type}" value="${esc(d[key])}" ${type==='number'?'min="0" step="1"':''} ${d.pending?'disabled':''} maxlength="200"></label>`).join('')}<label class="field wide">카테고리<select data-field="category" ${d.pending?'disabled':''}>${CATEGORIES.map(c=>`<option${c===d.category?' selected':''}>${c}</option>`).join('')}</select></label><div class="review-status">${esc(d.message||'정보를 확인해주세요.')}</div></div><details><summary>인식한 원문 보기</summary><pre>${esc(d.ocrText||'인식된 텍스트가 없습니다.')}</pre></details><div class="row-actions"><label><input type="checkbox" data-confirm ${d.confirmed?'checked':''} ${d.pending?'disabled':''}> 정보를 확인했어요</label><button class="danger" data-remove ${busy?'disabled':''}>목록에서 제외</button></div></article>`;}
function renderReview(){clearUrls(draftUrls);$('#reviewList').innerHTML=drafts.map(reviewMarkup).join('');$('#saveAll').disabled=busy||!drafts.length;$('#reviewSummary').textContent=`${drafts.filter(x=>x.confirmed).length} / ${drafts.length}개 확인`;
 document.querySelectorAll('.review-row').forEach(row=>{const i=Number(row.dataset.index);row.querySelector('img').onclick=()=>openImage(drafts[i]);row.querySelectorAll('[data-field]').forEach(input=>input.oninput=()=>{drafts[i][input.dataset.field]=input.value;drafts[i].confirmed=false;row.querySelector('[data-confirm]').checked=false;if(input.dataset.field==='brand'){drafts[i].category=categoryFor(input.value);row.querySelector('select').value=drafts[i].category;}updateReviewSummary();});row.querySelector('[data-confirm]').onchange=e=>{drafts[i].confirmed=e.target.checked;updateReviewSummary();};row.querySelector('[data-remove]').onclick=()=>{drafts.splice(i,1);renderReview();};});
}
function updateReviewSummary(){$('#reviewSummary').textContent=`${drafts.filter(x=>x.confirmed).length} / ${drafts.length}개 확인`;}
async function importFiles(files){
 if(!files.length)return; if(files.length>30){toast('한 번에 최대 30장까지 선택해주세요.');return;}
 const run=++generation;busy=true;drafts=[];$('#reviewDialog').showModal();$('#ocrProgress').textContent='사진을 준비하고 있어요…';$('#saveAll').disabled=true;
 try{
 let skipped=0;const hashes=new Set(records.map(x=>x.hash));
 for(const file of files){if(run!==generation)return;if(!/^image\/(jpeg|png|webp|gif|bmp|avif|heic|heif)$/i.test(file.type)||file.size>20*1024*1024){skipped++;continue;}
 const hash=await imageHash(file);if(hashes.has(hash)){skipped++;continue;}const img=new Image(),u=URL.createObjectURL(file);try{img.src=u;await img.decode();}catch{skipped++;continue;}finally{URL.revokeObjectURL(u);}hashes.add(hash);
 drafts.push({id:crypto.randomUUID(),brand:'',product:'',expiry:'',amount:'',category:'기타',image:file,hash,used:false,createdAt:Date.now(),pending:true,confirmed:false,message:'인식 대기 중'});}
 if(run!==generation)return;renderReview();if(!drafts.length){$('#ocrProgress').textContent='등록할 새 이미지가 없어요. 중복 사진, 지원하지 않는 형식, 20MB 초과 파일을 제외했어요.';return;}
 $('#ocrProgress').textContent='무료 OCR을 준비하고 있어요. 처음에는 언어 파일 다운로드로 시간이 걸릴 수 있어요.';
 try{await loadEngine();if(run!==generation)return;let startupError;const pendingWorker=window.Tesseract.createWorker('kor+eng',1,{logger:m=>{if(run===generation&&m.status==='recognizing text')$('#ocrProgress').textContent=`사진 정보 읽는 중 · ${Math.round(m.progress*100)}%`;},errorHandler:e=>{startupError=e;}});pendingWorker.then(w=>{if(run!==generation)w.terminate();}).catch(()=>{});worker=await timeout(pendingWorker,90000);if(startupError)throw startupError;
 for(let i=0;i<drafts.length;i++){if(run!==generation)return;const d=drafts[i];$('#ocrProgress').textContent=`${i+1} / ${drafts.length}번째 사진을 읽고 있어요…`;try{const result=await timeout(worker.recognize(d.image),90000);if(run!==generation)return;d.ocrText=result.data.text;Object.assign(d,parseOCR(d.ocrText));d.message='자동 추출 결과예요. 원본과 비교해 빠진 정보를 채워주세요.';}catch{d.message='자동 인식에 실패했어요. 원본을 보고 직접 입력할 수 있어요.';await terminateWorker();}d.pending=false;renderReview();if(!worker)break;}
 }catch{for(const d of drafts)if(d.pending)d.message='OCR을 불러오지 못했어요. 직접 입력하거나 인터넷 연결 후 다시 등록해주세요.';}
 if(run!==generation)return;for(const d of drafts)d.pending=false;$('#ocrProgress').textContent=`${drafts.length}장의 정보를 확인해주세요.${skipped?' 중복·지원 불가·용량 초과 사진 '+skipped+'장은 제외했어요.':''} 날짜와 금액은 원본 확인이 필요해요.`;
 }catch(e){failure(e);$('#ocrProgress').textContent='사진을 준비하지 못했어요. 다시 선택해주세요.';}
 finally{if(run===generation){busy=false;drafts.forEach(d=>d.pending=false);renderReview();await terminateWorker();}}
}
$('#fileInput').onchange=e=>{const files=[...e.target.files];e.target.value='';importFiles(files);};
function closeReview(){if(drafts.length&&!confirm('등록하지 않은 내용은 사라집니다. 닫을까요?'))return;generation++;busy=false;terminateWorker();$('#reviewDialog').close();clearUrls(draftUrls);drafts=[];}
$('#closeReview').onclick=closeReview;$('#reviewDialog').oncancel=e=>{e.preventDefault();closeReview();};
$('#saveAll').onclick=async()=>{if(busy)return;for(let i=0;i<drafts.length;i++){const error=validateItem(drafts[i]);if(error){$('#ocrProgress').textContent=`${i+1}번째 사진: ${error}`;return;}}if(drafts.some(x=>!x.confirmed)){$('#ocrProgress').textContent='모든 사진의 정보를 검토한 뒤 “정보를 확인했어요”를 체크해주세요.';return;}
 $('#saveAll').disabled=true;try{const changed=drafts.map(({pending,confirmed,message,...x})=>({...x,amount:x.amount===''?'':Number(x.amount)}));const items=sharedConfig?records.filter(x=>!changed.some(c=>c.id===x.id)).concat(changed):changed;await saveActive(items);$('#reviewDialog').close();clearUrls(draftUrls);drafts=[];demo=false;resetFilters();toast(`${changed.length}개의 기프티콘을 저장했어요.`);navigator.storage?.persist?.().catch(()=>{});}catch(e){failure(e);}finally{$('#saveAll').disabled=false;}};
function showDetail(id){detailId=id;const item=source().find(x=>x.id===id);if(!item)return;const [label,cls]=badge(item);$('#detailContent').innerHTML=`<div class="detail-layout"><div>${item.image?`<img class="detail-image" src="${urlFor(item.image)}" alt="${esc(item.product)} 원본"><button class="secondary" id="viewImage">원본 확대 보기</button>`:`<div class="demo-detail">${item.remoteImageId?'사진을 불러오는 중이에요.':'원본 사진이 없어요.'}</div>`}</div><div><span class="badge ${cls}">${label}</span><p class="card-brand" style="margin-top:20px">${esc(item.brand)} · ${esc(item.category)}</p><h3 class="detail-name">${esc(item.product)}</h3><div class="detail-meta">유효기간 ${esc(item.expiry)}<br>금액 ${item.amount===''?'미입력':money(item.amount)+'원'}</div><div class="detail-actions">${demo?'<p class="detail-meta">샘플은 실제로 사용할 수 없어요.</p>':`<button class="primary" id="toggleUsed">${item.used?'미사용으로 변경':'사용 완료로 변경'}</button><button class="secondary" id="editItem">정보 수정</button><button class="danger" id="deleteItem">삭제</button>`}</div></div></div>`;
 $('#viewImage')?.addEventListener('click',()=>openImage(item));$('.detail-image')?.addEventListener('click',()=>openImage(item));
 $('#toggleUsed')?.addEventListener('click',async()=>{if(remoteBusy)return;const button=$('#toggleUsed'),label=button.textContent;button.disabled=true;button.textContent='저장 중…';try{const items=records.map(x=>x.id===id?{...x,used:!x.used}:x);await saveActive(items);render();showDetail(id);toast(sharedConfig?'사용 상태를 가족과 공유했어요.':'사용 상태를 변경했어요.');}catch(e){failure(e);}finally{if(button.isConnected){button.disabled=false;button.textContent=label;}}});
 $('#deleteItem')?.addEventListener('click',async()=>{if(!confirm('이 기프티콘과 원본 사진을 삭제할까요? 백업이 없으면 복구할 수 없어요.'))return;try{await saveActive(records.filter(x=>x.id!==id),id);$('#detailDialog').close();render();toast('삭제했어요.');}catch(e){failure(e);}});
 $('#editItem')?.addEventListener('click',()=>{$('#detailDialog').close();drafts=[{...item,confirmed:false,pending:false}];busy=false;$('#ocrProgress').textContent='수정할 정보를 입력하고 확인해주세요.';renderReview();$('#reviewDialog').showModal();});
 if(!$('#detailDialog').open)$('#detailDialog').showModal();
}
$('#closeDetail').onclick=()=>$('#detailDialog').close();
function openImage(item){if(!item.image)return;if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(item.image);$('#fullImage').src=imageUrl;$('#imageDialog').showModal();$('#fullImage').onload=()=>{imageBase=Math.min($('#fullImage').naturalWidth,$('#imageStage').clientWidth-36);zoom=1;applyZoom();};}
function applyZoom(){$('#fullImage').style.width=`${imageBase*zoom}px`;$('#zoomLabel').textContent=`${Math.round(zoom*100)}%`;}
$('#zoomIn').onclick=()=>{zoom=Math.min(zoom+.25,4);applyZoom();};$('#zoomOut').onclick=()=>{zoom=Math.max(zoom-.25,.25);applyZoom();};
$('#fullscreenBtn').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('#imageDialog').requestFullscreen)await $('#imageDialog').requestFullscreen();else toast('이 브라우저는 전체화면 API를 지원하지 않아 확대 화면으로 표시해요.');}catch{toast('전체화면을 사용할 수 없어 확대 화면으로 표시해요.');}};
$('#closeImage').onclick=()=>$('#imageDialog').close();$('#imageDialog').onclose=()=>{if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=null;$('#fullImage').removeAttribute('src');};
function asDataURL(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});}
$('#backupBtn').onclick=async()=>{try{const data=sharedConfig?records:await readAll();if(!data.length){toast('백업할 기프티콘이 없어요.');return;}const gifts=[];for(const item of data)gifts.push({...item,image:item.image?await asDataURL(item.image):''});const blob=new Blob([JSON.stringify({format:'moa-gift-pocket',version:1,gifts})],{type:'application/json'});const u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=`moa-backup-${todayKey()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000);toast('원본 사진이 포함된 백업을 내려받았어요. 안전한 곳에 보관해주세요.');}catch(e){failure(e);}};
$('#restoreBtn').onclick=()=>$('#restoreInput').click();
$('#restoreInput').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>250*1024*1024)throw new Error('백업 파일이 너무 커요 (최대 250MB).');const data=JSON.parse(await file.text());if(data.format!=='moa-gift-pocket'||data.version!==1||!Array.isArray(data.gifts)||data.gifts.length>500)throw new Error('모아 백업 파일이 아니에요.');const restored=[],existing=new Set(records.map(x=>x.hash));for(const raw of data.gifts){if(typeof raw.brand!=='string'||typeof raw.product!=='string'||typeof raw.image!=='string'||(raw.image&&!/^data:image\/(png|jpeg|webp|gif|bmp|avif|heic|heif);base64,[A-Za-z0-9+/=]+$/.test(raw.image))||validateItem(raw))throw new Error('백업에 잘못된 정보가 있어요.');let image=null;if(raw.image){const [head,b64]=raw.image.split(',');if(b64.length>28*1024*1024)throw new Error('사진 파일이 너무 커요.');image=new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:head.slice(5,head.indexOf(';'))});}const hash=image?await imageHash(image):raw.hash||crypto.randomUUID();if(existing.has(hash))continue;existing.add(hash);restored.push({id:crypto.randomUUID(),brand:raw.brand.slice(0,200),product:raw.product.slice(0,200),expiry:raw.expiry,amount:raw.amount===''?'':Number(raw.amount),category:raw.category,used:raw.used===true,createdAt:Number(raw.createdAt)||Date.now(),image,hash,ocrText:String(raw.ocrText||'').slice(0,30000)});}if(!restored.length){toast('이미 저장된 사진이에요. 추가할 기프티콘이 없어요.');return;}await saveActive([...records,...restored]);demo=false;resetFilters();toast(`${restored.length}개를 복원했어요. 기존 기프티콘은 유지했어요.`);}catch(err){toast(err.message||'백업을 복원하지 못했어요.');}};
// Mobile users also need backup and restore controls.
const mobileTools=document.createElement('div');mobileTools.className='mobile-tools';mobileTools.innerHTML='<span>이 브라우저에 저장돼요</span><button id="mobileBackup">백업</button><button id="mobileRestore">복원</button>';document.querySelector('footer').before(mobileTools);$('#mobileBackup').onclick=()=>$('#backupBtn').click();$('#mobileRestore').onclick=()=>$('#restoreBtn').click();
let currentDay=todayKey();setInterval(()=>{if(currentDay!==todayKey()){currentDay=todayKey();render();if($('#detailDialog').open)showDetail(detailId);}},30000);
window.addEventListener('focus',async()=>{if(walletLoading||remoteBusy)return;const version=syncGeneration;try{if(sharedConfig)await refreshShared(true);else{const local=await readAll();if(walletLoading||remoteBusy||sharedConfig||version!==syncGeneration)return;records=local;render();}}catch{}});
window.addEventListener('beforeunload',e=>{if(busy||drafts.length){e.preventDefault();e.returnValue='';}});
async function loadWallet(){
 walletLoading=true;syncGeneration++;if(remotePoll)clearInterval(remotePoll);remotePoll=null;
 const saved=loadSavedShare();sharedConfig=saved;render();
 try{if(saved)await activateShared(saved);else{records=await readAll();walletLoading=false;render();}}
 catch(e){render();$('#headingHelp').textContent='지갑을 불러오지 못했어요. 다시 시도해주세요.';$('#grid').innerHTML='<div class="empty"><h3>목록을 불러오지 못했어요</h3><p>연결을 확인하고 다시 시도해주세요.</p><button id="retryWallet" class="primary">다시 불러오기</button></div>';$('#retryWallet').onclick=loadWallet;failure(e);}
}
await loadWallet();
