import test from 'node:test';
import assert from 'node:assert/strict';
import {parseOCR,categoryFor,daysLeft,statusOf,validDate,todayKey,validateItem} from '../dist/core.js';
test('한국 시간 자정 기준 D-day와 만료 경계',()=>{
 assert.equal(todayKey(new Date('2026-12-04T15:00:00Z')),'2026-12-05');
 assert.equal(daysLeft('2026-12-04','2026-12-04'),0);
 assert.equal(daysLeft('2026-12-05','2026-12-04'),1);
 assert.equal(statusOf({expiry:'2026-12-04'},'2026-12-04'),'unused');
 assert.equal(statusOf({expiry:'2026-12-03'},'2026-12-04'),'expired');
 assert.equal(statusOf({expiry:'2026-12-03',used:true},'2026-12-04'),'used');
});
test('잘못된 날짜를 자동 보정해 저장하지 않음',()=>{
 assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2024-02-29'),true);assert.equal(validDate('2026-02-29'),false);assert.equal(daysLeft(''),null);
});
test('유효기간 범위에서 종료일을 추출',()=>{
 const r=parseOCR('STARBUCKS\n상품명: 카페 아메리카노 T\n유효기간 2026. 12. 01 ~ 2027. 02. 28\n금액 4,700원\n발행일 2026. 11. 30');
 assert.equal(r.brand,'스타벅스');assert.equal(r.product,'카페 아메리카노 T');assert.equal(r.amount,4700);assert.equal(r.expiry,'2027-02-28');assert.equal(r.category,'카페');
});
test('브랜드 별칭과 알 수 없는 브랜드',()=>{
 assert.equal(categoryFor('파리바게트'),'디저트');assert.equal(categoryFor('GS25'),'편의점');assert.equal(categoryFor('모르는 가게'),'기타');assert.equal(categoryFor('CUSTOM'),'기타');assert.equal(categoryFor('CGV'),'문화생활');assert.equal(categoryFor('신세계'),'상품권');assert.equal(categoryFor('교촌'),'음식점');
});
test('인식 안 된 정보는 빈 값으로 검토 요청',()=>{
 assert.deepEqual(parseOCR('인식 불가능'),{brand:'',product:'',amount:'',expiry:'',category:'기타'});
 assert.ok(validateItem({brand:'',product:'',expiry:'',amount:'',category:'기타'}));
});
test('연말·윤년과 금액 검증',()=>{
 assert.equal(daysLeft('2027-01-01','2026-12-31'),1);assert.equal(daysLeft('2024-03-01','2024-02-28'),2);
 const item={brand:'브랜드',product:'상품',expiry:'2027-01-01',amount:'',category:'기타'};
 assert.equal(validateItem(item),'');assert.ok(validateItem({...item,amount:-1}));assert.ok(validateItem({...item,expiry:'2027-13-01'}));
});
