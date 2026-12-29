import test from 'node:test';
import assert from 'node:assert/strict';
import {walletChanges,applyWalletChanges,saveWalletChanges} from '../dist/sync.js';

test('사용 완료 저장이 충돌해도 최신 버전으로 재시도하고 가족의 수정을 유지한다',async()=>{
  const original=[{id:'a',used:false,product:'커피'}];
  const changes=walletChanges(original,[{...original[0],used:true}]);
  let writes=0;
  const result=await saveWalletChanges(changes,async()=>({items:[{id:'a',used:false,product:'가족이 수정한 커피'},{id:'b',used:false}],etag:`v${writes}`}),async(items,etag)=>{
    assert.equal(etag,`v${writes}`);
    assert.equal(items[0].used,true);
    assert.equal(items[0].product,'가족이 수정한 커피');
    assert.equal(items[1].id,'b');
    if(writes++===0)throw Object.assign(new Error('conflict'),{code:'conflict'});
    return 'saved';
  });
  assert.equal(writes,2);assert.equal(result.etag,'saved');assert.equal(result.items[0].used,true);
});
test('정보 수정, 등록, 삭제는 가족이 새로 등록한 항목을 보존한다',()=>{
  const before=[{id:'a',used:false,product:'커피'},{id:'b',used:false}];
  const changes=walletChanges(before,[{...before[0],product:'라떼'},{id:'c',used:false}]);
  const result=applyWalletChanges([{...before[0],used:true},before[1],{id:'d'}],changes);
  assert.deepEqual(result,[{id:'a',used:true,product:'라떼'},{id:'d'},{id:'c',used:false}]);
});
test('가족이 삭제한 항목을 수정으로 되살리지 않는다',()=>{
  const changes=walletChanges([{id:'a',used:false}],[{id:'a',used:true}]);
  assert.throws(()=>applyWalletChanges([],changes),/삭제/);
});
test('계속 충돌하거나 연결 오류가 나면 성공으로 처리하지 않는다',async()=>{
  let writes=0;
  await assert.rejects(saveWalletChanges({removed:[],edits:[]},async()=>({items:[],etag:'v1'}),async()=>{writes++;throw Object.assign(new Error('conflict'),{code:'conflict'});}),/conflict/);
  assert.equal(writes,3);
  await assert.rejects(saveWalletChanges({removed:[],edits:[]},async()=>{throw new Error('offline');},async()=>{}),/offline/);
});
