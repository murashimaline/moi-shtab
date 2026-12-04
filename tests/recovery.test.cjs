const {test}=require('node:test'),assert=require('node:assert/strict');
const S=require('../storage.js'),R=require('../recovery.js');
const blank=()=>({version:3,objects:[],workers:[],tasks:[],works:[],goals:[],attendance:[],payments:[],expenses:[]});
const key='db',bytes=s=>Buffer.from(s),legacy='old legacy\r\n';
function fixture(raw=JSON.stringify(blank())){
 const values=new Map([[key+'_before_import',legacy]]);if(raw!==null)values.set(key,raw);
 const disk={values,writes:[],mode:'',get length(){return values.size},key:i=>[...values.keys()][i]??null,
 getItem(k){if(k.startsWith(R.prefix(key))&&this.mode==='mismatch'&&values.has(k))return values.get(k)+' ';if(k.startsWith(R.prefix(key))&&this.mode==='read'&&values.has(k))throw Error('read denied');return values.get(k)??null},
 setItem(k,v){this.writes.push(k);if(k.startsWith(R.prefix(key))&&['checkpoint','quota'].includes(this.mode))throw Error(this.mode==='quota'?'QuotaExceededError':'checkpoint denied');if(k===key&&this.mode==='primary')throw Error('primary denied');values.set(k,v);if(k.startsWith(R.prefix(key))&&this.mode==='foreign')values.set(key,'foreign');}}
 return {values,disk,store:S.create(disk,key,blank)};
}
function prepare(h,raw=JSON.stringify({...blank(),custom:'incoming'})){
 const input=h.store.prepareImport(bytes(raw)),source=h.store.assertImportSource();
 return [input,source===null?null:h.store.verifyExternalCopy(bytes(source),bytes(source))];
}
for(const mode of ['checkpoint','quota','mismatch','read','primary'])test('recovery fault '+mode+' preserves primary, legacy, confirmed and retry retains old points',()=>{
 const h=fixture(),raw=h.values.get(key),before=h.store.readSnapshot(),args=prepare(h);h.disk.mode=mode;
 const result=h.store.commitImport(...args);assert.equal(result.ok,false);assert.equal(h.values.get(key),raw);assert.equal(h.values.get(key+'_before_import'),legacy);assert.deepEqual(h.store.readSnapshot(),before);
 assert.equal(h.disk.writes.includes(key),mode==='primary');assert.equal(Boolean(result.checkpointVerified),mode==='primary');
 h.disk.mode='';const old=new Map(h.values),retry=h.store.commitImport(...prepare(h));assert.equal(retry.ok,true,retry.error);
 for(const [k,v]of old)if(k!==key)assert.equal(h.values.get(k),v);
 assert.equal(h.store.readRecovery(retry.recoveryKey),raw);assert.equal(h.store.readPreviousBackup(),legacy);
});
test('foreign source during checkpoint does not overwrite foreign value or old backup',()=>{
 const h=fixture(),args=prepare(h);h.disk.mode='foreign';const result=h.store.commitImport(...args);
 assert.equal(result.ok,false);assert.equal(h.values.get(key),'foreign');assert.equal(h.values.get(key+'_before_import'),legacy);assert.equal(h.disk.writes.includes(key),false);
});
test('successive imports, reload and crash before primary retain every unique source point',()=>{
 const h=fixture();let prior=h.values.get(key);const points=[];
 for(let i=0;i<4;i++){
  if(i===1){h.disk.mode='primary';const failed=h.store.commitImport(...prepare(h));assert.equal(failed.checkpointVerified,true);points.push([failed.recoveryKey,prior]);h.disk.mode='';h.store=S.create(h.disk,key,blank);}
  const result=h.store.commitImport(...prepare(h,JSON.stringify({...blank(),custom:'я😀'.repeat(i+1)})));assert.equal(result.ok,true,result.error);points.push([result.recoveryKey,prior]);prior=h.values.get(key);
  h.store=S.create(h.disk,key,blank);
 }
 assert.equal(new Set(points.map(p=>p[0])).size,5);assert.equal(h.store.listRecovery().length,5);
 for(const [name,source]of points)assert.equal(h.store.readRecovery(name),source);
 assert.equal(h.store.readPreviousBackup(),legacy);
});
test('collision exhaustion never overwrites existing immutable checkpoint',()=>{
 const h=fixture(),raw=h.values.get(key),now=Date.now,stamp=now();Date.now=()=>stamp;
 try{const name=R.prefix(key)+stamp+'_fixed';h.values.set(name,'keep');const proof=R.verifyExternal(raw,bytes(raw),bytes(raw));assert.throws(()=>R.replace(h.disk,key,raw,'new',proof,{crypto:{randomUUID:()=> 'fixed'}}),/свободный/);assert.equal(h.values.get(name),'keep');assert.deepEqual(h.disk.writes,[]);}finally{Date.now=now;}
});
test('missing crypto cannot fall back to weak checkpoint ID',()=>{
 const h=fixture(),raw=h.values.get(key),proof=R.verifyExternal(raw,bytes(raw),bytes(raw));assert.throws(()=>R.replace(h.disk,key,raw,'new',proof,{crypto:null}),/Криптографическое/);assert.deepEqual(h.disk.writes,[]);
});
test('incoming bytes are private immutable copies; BOM is parsed but remains part of file identity',()=>{
 const h=fixture(),source=bytes('\ufeff'+JSON.stringify(blank())),token=h.store.prepareImport(source),copy=Buffer.from(source);source.fill(0);
 assert.equal(R.sameInput(token,copy),true);assert.equal(R.sameInput(token,source),false);assert.equal(JSON.parse(R.readInput(token)).version,3);
 assert.throws(()=>h.store.prepareImport(Uint8Array.from([0xc3,0x28])),/encoded|encoding|UTF/i);
 assert.equal(h.store.commitImport(token,prepare(h)[1]).ok,true);
});
test('ordinary importing cannot bypass original bytes or external source proof',()=>{
 const h=fixture(),before=h.store.readSnapshot(),input=h.store.prepareImport(bytes(JSON.stringify(blank())));
 for(const result of [h.store.commit(blank(),{importing:true}),h.store.commitImport({},{}),h.store.commitImport(input,{}),h.store.commitImport(input,null)])assert.equal(result.ok,false);
 assert.deepEqual(h.disk.writes,[]);assert.deepEqual(h.store.readSnapshot(),before);
});
for(const raw of ['{broken','{"version":3,"notes":"1e-400',JSON.stringify({...blank(),custom:1}).replace('"custom":1','"custom":9007199254740993'),JSON.stringify({...blank(),quantityWorks:[],quantityFacts:[],quantityHistory:[]})])test('D02 is not ordinary import for source '+raw.slice(0,55),()=>{
 const h=fixture(raw),input=h.store.prepareImport(bytes(JSON.stringify(blank()))),before=h.store.readSnapshot();assert.equal(h.store.commitImport(input,null).ok,false);assert.deepEqual(h.disk.writes,[]);assert.equal(h.values.get(key),raw);assert.equal(h.values.get(key+'_before_import'),legacy);assert.deepEqual(h.store.readSnapshot(),before);
});
for(const incoming of ['{broken',JSON.stringify({...blank(),custom:1}).replace('"custom":1','"custom":1e-400'),JSON.stringify({...blank(),quantityFacts:[]}),JSON.stringify({...blank(),attendance:[{id:'a',workerId:'missing',date:'2026-01-01'}]}),JSON.stringify({...blank(),objects:[{id:'x',name:'A'},{id:'x',name:'B'}]})])test('invalid input causes zero writes '+incoming.slice(-70),()=>{
 const h=fixture();assert.throws(()=>h.store.prepareImport(bytes(incoming)));assert.deepEqual(h.disk.writes,[]);
});
test('closed financial period rejected before first checkpoint',()=>{
 const data={...blank(),workers:[{id:'w',name:'Worker'}],advanceReports:{'2026-01':{status:'approved'}},payments:[{id:'p',workerId:'w',date:'2026-01-01',amount:9000,kind:'Выплата'}]};const h=fixture(JSON.stringify(data));
 const incoming={...data,payments:[]},result=h.store.commitImport(...prepare(h,JSON.stringify(incoming)));assert.equal(result.ok,false);assert.match(result.error,/закрыт/);assert.deepEqual(h.disk.writes,[]);
});
test('external proof is exact, raw-bound, single-use and refuses lone surrogates',()=>{
 const h=fixture(),raw=h.values.get(key);assert.throws(()=>h.store.verifyExternalCopy(bytes(raw),bytes(raw+' ')),/не совпадает/);
 const args=prepare(h);assert.equal(h.store.commitImport(...args).ok,true);assert.equal(h.store.commitImport(...args).ok,false);
 for(const s of ['\ud800','\udfff','а\ud800б'])assert.throws(()=>R.exactUtf8(s),/суррогат/);
 assert.equal(Buffer.from(R.exactUtf8('Русский 😀')).toString(),'Русский 😀');
 const unsafe=fixture(JSON.stringify(blank()).slice(0,-1)+',"custom":"\ud800"}');assert.throws(()=>unsafe.store.assertImportSource(),/суррогат/);assert.deepEqual(unsafe.disk.writes,[]);
});
test('checkpoint envelope roundtrips every UTF16 code unit without UTF8 normalization',()=>{
 const h=fixture(),name=R.prefix(key)+'synthetic',raw='\ud800\udfff\udfff\u0000😀';h.values.set(name,JSON.stringify({format:'prorabka-local-recovery-v1',key:name,createdAt:'synthetic',codeUnits:raw.length,raw}));assert.equal(h.store.readRecovery(name),raw);assert.throws(()=>R.exactUtf8(h.store.readRecovery(name)),/суррогат/);
});
test('unknown recovery data is listed honestly and never repaired or deleted',()=>{
 const h=fixture(),name=R.prefix(key)+'broken';h.values.set(name,'bad');assert.equal(h.store.listRecovery()[0].readable,false);assert.equal(h.values.get(name),'bad');assert.deepEqual(h.disk.writes,[]);
});
test('primary readback failure cannot claim success or overwrite confirmed with uncertain data',()=>{
 const h=fixture(),before=h.store.readSnapshot(),args=prepare(h),get=h.disk.getItem;let written=false;
 const set=h.disk.setItem;h.disk.setItem=function(k,v){set.call(this,k,v);if(k===key)written=true};h.disk.getItem=function(k){if(written&&k===key)throw Error('post-primary read denied');return get.call(this,k)};
 const r=h.store.commitImport(...args);assert.equal(r.ok,false);assert.equal(r.checkpointVerified,true);assert.equal(r.primaryMayHaveChanged,true);assert.deepEqual(h.store.readSnapshot(),before);assert.equal(h.values.get(key+'_before_import'),legacy);assert.equal(h.store.readRecovery(r.recoveryKey),JSON.stringify(blank()));
 h.disk.getItem=get;assert.notEqual(h.values.get(key),JSON.stringify(blank()));assert.equal(h.store.commit(before).ok,false);
});
test('known source change A to B to A remains locked even when bytes return',()=>{
 const h=fixture(),args=prepare(h),raw=h.values.get(key);h.store.observe({key,newValue:'foreign'});h.values.set(key,raw);assert.equal(h.store.commitImport(...args).ok,false);assert.deepEqual(h.disk.writes,[]);
});
test('first import has no previous primary to checkpoint; legacy is still unchanged',()=>{
 const h=fixture(null),result=h.store.commitImport(...prepare(h));assert.equal(result.ok,true,result.error);assert.equal(result.checkpointVerified,false);assert.equal(result.recoveryKey,null);assert.equal(h.store.readPreviousBackup(),legacy);
});
test('PR28 frozen synthetic quantity policy preserves journal through recovery primitive; main fails closed',()=>{
 const cp=require('node:child_process'),vm=require('node:vm');const sha='0e27feb9cf752e05bd837dd1f145b68d7b99dd85';
 const source=file=>cp.execFileSync('git',['show',sha+':'+file],{cwd:require('node:path').join(__dirname,'..'),encoding:'utf8'});
 const qc={module:{exports:{}}};vm.runInNewContext(source('quantity-journal.js'),qc);const sc={module:{exports:{}},ProrabkaQuantity:qc.module.exports};vm.runInNewContext(source('storage.js'),sc);const future=sc.module.exports,q=future.quantityJournal;
 const data={...blank(),objects:[{id:'a',name:'A'}],schedule:[]};let next=data;
 for(const [collection,id,values]of [['quantityWorks','w',{objectId:'a',name:'Work',targetKind:'independent',planQuantity:'1',planUnit:'кг',notes:''}],['quantityFacts','f',{objectId:'a',workId:'w',quantity:'0.3',unit:'кг',precision:'day',from:'2026-11-27',to:'2026-11-27',fixed:false,fixedQuantity:'0',notes:''}]])next=q.command(next,{operationId:'op_'+id,collection,id,before:null,values},()=> 'hist_'+id).value;
 const canonical=JSON.stringify(future.validate(next)),h=fixture(canonical),raw=h.values.get(key);assert.equal(h.store.status().blocked,true);assert.equal(h.store.commitImport(h.store.prepareImport(bytes(JSON.stringify(blank()))),null).ok,false);assert.equal(h.values.get(key),raw);
 // Test the isolated recovery protocol under the future policy, without copying its runtime into main.
 const incoming=future.validate(JSON.parse(canonical)),proof=R.verifyExternal(raw,bytes(raw),bytes(raw)),result=R.replace(h.disk,key,raw,JSON.stringify(incoming),proof);
 const restored=future.validate(JSON.parse(h.values.get(key)));for(const name of ['quantityWorks','quantityFacts','quantityHistory'])assert.equal(JSON.stringify(restored[name]),JSON.stringify(next[name]));assert.equal(h.store.readRecovery(result.recoveryKey),raw);
});
