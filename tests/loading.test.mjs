import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
const extract=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const loading=extract('async function loadWallet(){','await loadWallet();');
const activation=extract('async function activateShared(', 'async function refreshShared(');
const refresh=extract('async function refreshShared(', 'async function saveActive(');
function context(overrides={}){
 const nodes=new Map(),frames=[];
 const c={walletLoading:true,syncGeneration:0,remotePoll:null,remoteReadBusy:false,remoteBusy:false,sharedConfig:null,records:[],remoteEtag:null,
  $:s=>{if(!nodes.has(s))nodes.set(s,{childNodes:[{}]});return nodes.get(s);},
  loadSavedShare:()=>({id:'family'}),readAll:async()=>{throw new Error('Local wallet must not be read');},
  readVault:async()=>({items:[{id:'shared'}],etag:'v1'}),updateShareDialog(){},toast(){},failure(){},setInterval:()=>1,clearInterval(){},
  render(){frames.push({loading:c.walletLoading,ids:c.records.map(x=>x.id)});},...overrides};
 vm.createContext(c);vm.runInContext(activation+refresh+loading,c);return {c,frames};
}
test('공유 지갑 시작 시 로컬 목록을 읽거나 노출하지 않는다',async()=>{
 const {c,frames}=context({records:[{id:'old-local'}]});
 await c.loadWallet();
 assert.deepEqual(frames.filter(f=>!f.loading).map(f=>f.ids),[['shared']]);
 assert.equal(c.walletLoading,false);
});
test('공유 조회 실패 시 로컬 목록이나 0개를 확정 표시하지 않고 재시도한다',async()=>{
 const {c,frames}=context({readVault:async()=>{throw new Error('offline');}});
 await c.loadWallet();
 assert.equal(c.walletLoading,true);assert.equal(frames.some(f=>!f.loading),false);
 assert.equal(typeof c.$('#retryWallet').onclick,'function');
 c.readVault=async()=>({items:[{id:'shared'}],etag:'v1'});
 await c.$('#retryWallet').onclick();assert.equal(c.records.length,1);assert.equal(c.walletLoading,false);
});
test('개인 지갑은 로컬 목록이 준비된 뒤 표시한다',async()=>{
 const {c,frames}=context({loadSavedShare:()=>null,readAll:async()=>[{id:'local'}]});
 await c.loadWallet();assert.deepEqual(frames.filter(f=>!f.loading).map(f=>f.ids),[['local']]);
});
test('겹친 자동 조회를 막고 저장 전에 시작한 조회 결과는 버린다',async()=>{
 let resolve,calls=0;
 const {c}=context({walletLoading:false,sharedConfig:{id:'family'},records:[{id:'saved'}],readVault:()=>{calls++;return new Promise(r=>resolve=r);}});
 const pending=c.refreshShared(true);await c.refreshShared(true);assert.equal(calls,1);
 c.syncGeneration++;resolve({items:[{id:'stale'}],etag:'old'});await pending;
 assert.equal(c.records[0].id,'saved');assert.equal(c.remoteReadBusy,false);
});
