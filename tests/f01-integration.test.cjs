const {test}=require('node:test'),assert=require('node:assert/strict'),S=require('../storage.js');
const {fixture,corrected}=require('./f01-integration-fixture.cjs');
function setup(){const data=fixture(),raw=JSON.stringify(data,null,2)+'\r\n',values=new Map([['db',raw],['db_before_import','legacy backup'],['db_recovery_v1_old','untouched']]);const adapter={mode:'',writes:[],getItem(k){const v=values.get(k)??null;return this.mode==='readback'&&k.startsWith('db_recovery_v1_')&&k!=='db_recovery_v1_old'&&v!==null?v+' ':v},setItem(k,v){this.writes.push(k);if(this.mode==='quota'&&k.startsWith('db_recovery_v1_')||this.mode==='primary'&&k==='db')throw Error('synthetic quota');values.set(k,v)}};const store=S.create(adapter,'db',fixture);return {data,raw,values,adapter,store};}
function args(h,data=corrected(h.store.readSnapshot())){return [h.store.prepareImport(Buffer.from(JSON.stringify(data))),h.store.verifyExternalCopy(Buffer.from(h.raw),Buffer.from(h.raw))];}
test('I02 full protected import preserves quantity correction, history, legacy volume, links, documents and accruals',()=>{
 const h=setup(),next=corrected(h.data),input=args(h,next);assert.equal(h.store.commitImport(input[0],null).ok,false);assert.deepEqual(h.adapter.writes,[]);
 const r=h.store.commitImport(...input);assert.equal(r.ok,true,r.error);assert.equal(h.store.readRecovery(r.recoveryKey),h.raw);assert.equal(h.values.get('db_before_import'),'legacy backup');assert.equal(h.values.get('db_recovery_v1_old'),'untouched');
 for(const name of ['quantityWorks','quantityFacts','quantityHistory','works','expenses','attendance','financeHistory','custom'])assert.deepEqual(r.value[name],next[name]);
 assert.deepEqual(r.value.attendance.map(a=>S.attendanceAccrualCents(a)),[900000,600000]);assert.equal(S.quantityJournal.summary(r.value,'qw').progress,'60%');assert.equal(r.value.works[0].volume,'0,3 кг');assert.equal(r.value.quantityFacts.length,1);
 assert.deepEqual(S.create(h.adapter,'db',fixture).readSnapshot(),r.value);
});
for(const mode of ['quota','primary','readback'])test('I02 '+mode+' refuses without losing quantitative/history/backup state',()=>{const h=setup(),before=h.store.readSnapshot(),input=args(h);h.adapter.mode=mode;const r=h.store.commitImport(...input);assert.equal(r.ok,false);assert.equal(h.values.get('db'),h.raw);assert.deepEqual(h.store.readSnapshot(),before);assert.equal(h.values.get('db_before_import'),'legacy backup');assert.equal(h.values.get('db_recovery_v1_old'),'untouched');assert.equal(h.adapter.writes.includes('db'),mode==='primary');if(mode==='primary')assert.equal(h.store.readRecovery(r.recoveryKey),h.raw);});
test('I02 old image cannot erase journal, forged history and unknown collections refuse before checkpoint',()=>{
 for(const mutate of [n=>{delete n.quantityWorks;delete n.quantityFacts;delete n.quantityHistory;delete n.quantityJournalVersion},n=>{n.quantityHistory[0].after.name='forged'},n=>{n.quantityFacts={opaque:true}}]){
  const h=setup(),n=corrected(h.data);mutate(n);let result;try{result=h.store.commitImport(...args(h,n))}catch(error){result={ok:false,error:error.message}}assert.equal(result.ok,false);assert.deepEqual(h.adapter.writes,[]);assert.equal(h.values.get('db'),h.raw);
 }
});
