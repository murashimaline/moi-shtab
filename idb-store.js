/* KT-R05 S1 laboratory adapter. Not loaded by index.html; no legacy storage access. */
(function(root){
'use strict';
const defaultPolicy=typeof module!=='undefined'&&module.exports?require('./storage.js'):root.ProrabkaStorage;
const clone=x=>JSON.parse(JSON.stringify(x));
const problem=(status,message)=>Object.assign(Error(message),{status});
const demand=(yes,message,status='failed')=>{if(!yes)throw problem(status,message)};
const objectNameKey=value=>typeof value==='string'?value.normalize('NFC').replace(/[\p{White_Space}\uFEFF]+/gu,' ').trim().toLocaleLowerCase('ru').replace(/ё/g,'е').normalize('NFC'):'';
function uniqueNames(data,policy){
 if(policy.assertObjectNames)return policy.assertObjectNames(data.objects);
 const seen=new Set();for(const object of data.objects||[]){const key=objectNameKey(object.name);demand(key,'Укажите название объекта.');demand(!seen.has(key),'Объект с таким названием уже существует: «'+object.name+'»');seen.add(key);}
}
function stringify(value){
 const pending=[value],seen=new Set();
 while(pending.length){
  const item=pending.pop();
  demand(item===null||['string','boolean','number','object'].includes(typeof item),'Кандидат должен содержать только значения JSON.');
  if(typeof item==='number')demand(Number.isFinite(item),'Неконечное число не является значением JSON.');
  if(item===null||typeof item!=='object'||seen.has(item))continue;seen.add(item);
  const proto=Object.getPrototypeOf(item),array=Array.isArray(item);
  demand(array?Array.isArray(proto)&&proto.constructor?.name==='Array':proto===null||Object.getPrototypeOf(proto)===null&&proto.constructor?.name==='Object','Date/Map/классы не являются исходными значениями JSON.');
  demand(Object.getOwnPropertySymbols(item).length===0,'Символьные ключи нельзя сохранить в JSON.');
  for(const [key,descriptor]of Object.entries(Object.getOwnPropertyDescriptors(item))){
   if(array&&key==='length')continue;
   demand(descriptor.enumerable&&Object.hasOwn(descriptor,'value'),'Скрытые поля и getters нельзя сохранить как исходный JSON.');
   demand(!array||/^(0|[1-9]\d*)$/.test(key)&&Number(key)<item.length,'Дополнительные поля массива теряются в JSON.');
   pending.push(descriptor.value);
  }
 }
 return JSON.stringify(value,(_,v)=>{demand(v!==undefined&&typeof v!=='function'&&typeof v!=='symbol'&&typeof v!=='bigint'&&(typeof v!=='number'||Number.isFinite(v)),'Кандидат должен содержать только значения JSON без потери точности.');return v;});
}
function validateRaw(raw,policy=defaultPolicy){
 demand(typeof raw==='string','Нужен исходный JSON.');
 const data=policy.parseJsonSafely(raw);policy.validate(data);uniqueNames(data,policy);
 demand(policy.quantityJournal||!['quantityWorks','quantityFacts','quantityHistory'].some(name=>Object.hasOwn(data,name)),'Для количественного журнала нужна соответствующая строгая policy. База не преобразована.','blocked');
 return data;
}
// Reuse all existing synchronous policy checks and history builders, not a second UI-specific validator.
function prepareTransition(raw,candidate,recordChanges=[],policy=defaultPolicy){
 const before=validateRaw(raw,policy),input=validateRaw(typeof candidate==='string'?candidate:stringify(candidate),policy);
 let encoded=raw;
 const memory={getItem:()=>encoded,setItem:(key,value)=>{demand(key==='primary','Import/recovery is outside S1.');encoded=value;}};
 const engine=policy.createDataStore(memory,'primary',()=>clone(before));
 demand(!engine.status().blocked,'Подтверждённое состояние не прошло проверку.');
 const result=engine.commit(input,{recordChanges});demand(result.ok,result.error);
 validateRaw(encoded,policy);return encoded;
}
function validateRow(row){
 demand(row&&row.schema===1&&typeof row.raw==='string'&&typeof row.storageGeneration==='string'&&row.storageGeneration.length>0&&Number.isSafeInteger(row.revision)&&row.revision>=0&&Number.isSafeInteger(row.minWriterVersion)&&row.minWriterVersion>=1,'Метаданные canonical state повреждены.','blocked');
}
const revisionOf=row=>({storageGeneration:row.storageGeneration,revision:row.revision});
function response(row,extra={}){return {ok:true,status:'ok',value:JSON.parse(row.raw),raw:row.raw,expectedRevision:revisionOf(row),minWriterVersion:row.minWriterVersion,...extra};}
// Only IDB request callbacks execute inside this transaction. No async/await or external promises.
function transaction(db,mode,names,execute){
 return new Promise(resolve=>{
  let tx,outcome,reason;
  const stop=error=>{reason=error;try{tx.abort()}catch{resolve({ok:false,status:error.status||'failed',error:error.message,code:error.name});}};
  const guard=fn=>event=>{try{fn(event)}catch(error){stop(error)}};
  try{
   tx=db.transaction(names,mode);
   tx.onabort=()=>{const error=reason||tx.error||Error('Транзакция прервана.');resolve({ok:false,status:error.status||'failed',error:error.message,code:error.name});};
   tx.oncomplete=()=>resolve(outcome===undefined?{ok:false,status:'failed',error:'Транзакция не сформировала результат.'}:outcome);
   execute(tx,value=>{outcome=value},guard);
  }catch(error){if(tx)stop(error);else resolve({ok:false,status:error.status||'failed',error:error.message,code:error.name});}
 });
}
function connect(indexedDB,name){
 return new Promise((resolve,reject)=>{
  let abandoned=false,request;try{request=indexedDB.open(name,1)}catch(error){reject(error);return;}
  request.onupgradeneeded=()=>{if(abandoned){request.transaction.abort();return;}for(const store of ['canonical','operations','checkpoints'])request.result.createObjectStore(store);};
  request.onblocked=()=>{abandoned=true;reject(problem('blocked','Открытие IndexedDB заблокировано другой версией.'));};
  request.onerror=()=>reject(request.error||problem('blocked','IndexedDB недоступна.'));
  request.onsuccess=()=>{if(abandoned){request.result.close();return;}resolve(request.result);};
 });
}
async function open(options={}){
 let db;
 try{
  const {databaseName,storageGeneration,writerVersion=1,minWriterVersion=1,initialRaw,policy=defaultPolicy,testFaults=false}=options;
  demand(typeof databaseName==='string'&&databaseName.startsWith('prorabka-s1-')&&databaseName.length>12,'S1 работает только с явно названной изолированной БД prorabka-s1-*.','blocked');
  demand(typeof storageGeneration==='string'&&storageGeneration.length>0,'Нужно явно заданное тестовое поколение.','blocked');
  demand(Number.isSafeInteger(writerVersion)&&writerVersion>=1&&Number.isSafeInteger(minWriterVersion)&&minWriterVersion>=1,'Недопустимая версия writer.','blocked');
  demand(policy&&typeof policy.validate==='function'&&typeof policy.createDataStore==='function'&&typeof policy.parseJsonSafely==='function','Синхронная policy JSON v3 недоступна.','blocked');
  if(initialRaw!==undefined)validateRaw(initialRaw,policy);
  const factory=options.indexedDB===undefined?root.indexedDB:options.indexedDB;
  demand(factory&&typeof factory.open==='function','IndexedDB недоступна. Запись запрещена; fallback отсутствует.','blocked');
  db=await connect(factory,databaseName);db.onversionchange=()=>db.close();
  const initialized=await transaction(db,'readwrite',['canonical','operations','checkpoints'],(tx,done,guard)=>{
   const request=tx.objectStore('canonical').get('state');
   request.onsuccess=guard(()=>{
    let row=request.result;
    if(!row){
     demand(initialRaw!==undefined,'Изолированная база не инициализирована.','blocked');
     demand(writerVersion>=minWriterVersion,'Writer слишком стар для инициализации.','blocked');
     row={schema:1,storageGeneration,minWriterVersion,revision:0,raw:initialRaw};
     tx.objectStore('canonical').add(row,'state');
     // Synthetic seed checkpoint only. No restore/cut-over API in S1.
     tx.objectStore('checkpoints').add({storageGeneration,revision:0,raw:initialRaw},'synthetic-seed');
     if(testFaults&&options.initialFault==='afterSeedPut')throw Error('Synthetic initialization abort');
    }
    validateRow(row);demand(row.storageGeneration===storageGeneration,'Поколение базы не совпало.','blocked');validateRaw(row.raw,policy);done({ok:true,status:'ok',row});
   });
  });
  if(!initialized.ok){db.close();return initialized;}
  let confirmed=clone(initialized.row);
  const failed=(status,error,code)=>({ok:false,status,error,code,confirmed:response(confirmed)});
  const accept=row=>{confirmed=clone(row);};
  const store={
   capabilities:()=>({backend:'IndexedDB',synchronous:false,atomicPrimaryWrite:true,crossTabCompareAndSwap:true,fileTransactions:false,syntheticOnly:true,physicalDurabilityGuaranteed:false,importRestore:false}),
   confirmed:()=>response(confirmed),
   close:()=>db.close(),
   async readSnapshot(){
    const result=await transaction(db,'readonly',['canonical'],(tx,done,guard)=>{
     const request=tx.objectStore('canonical').get('state');request.onsuccess=guard(()=>{const row=request.result;validateRow(row);demand(row.storageGeneration===storageGeneration,'Поколение изменилось.','blocked');validateRaw(row.raw,policy);done({ok:true,status:'ok',row});});
    });
    if(!result.ok)return failed(result.status,result.error,result.code);accept(result.row);return response(confirmed,{canWrite:writerVersion>=confirmed.minWriterVersion});
   },
   async readRaw(){const result=await store.readSnapshot();return result;},
   validate:raw=>{try{return {ok:true,status:'ok',value:validateRaw(raw,policy)}}catch(error){return failed('failed',error.message,error.name)}},
   async prepareJsonExport(){return store.readRaw();},
   async requestPersistence(){
    try{const manager=options.storageManager===undefined?root.navigator?.storage:options.storageManager;return {granted:!!(await manager?.persist?.()),guaranteed:false};}catch(error){return {granted:false,guaranteed:false,error:error.message};}
   },
   async commit(expectedRevision,candidate,recordChanges=[],intent={}){
    let raw,changes,expected,operationId,requestKey;
    const inject=stage=>{if(testFaults&&intent.fault?.stage===stage){const error=Error('Synthetic '+stage);error.name=intent.fault.name||'AbortError';throw error;}};
    try{
     demand(Object.keys(intent).every(key=>['operationId','type','fault'].includes(key)),'Неизвестный intent; импорт/миграция не поддерживаются S1.','blocked');
     demand((intent.type||'save')==='save','Импорт/восстановление не включены в S1.','blocked');
     demand(!intent.fault||testFaults,'Инъекции отказов не разрешены.','blocked');
     operationId=intent.operationId;demand(typeof operationId==='string'&&operationId.length>0&&operationId.length<=200,'Нужен устойчивый operationId.');
     expected=clone(expectedRevision);demand(expected&&typeof expected.storageGeneration==='string'&&Number.isSafeInteger(expected.revision)&&expected.revision>=0,'Недопустимая ожидаемая ревизия.');
     raw=typeof candidate==='string'?candidate:stringify(candidate);validateRaw(raw,policy);changes=JSON.parse(stringify(recordChanges));
     requestKey=JSON.stringify({expected,raw,changes,type:'save'});inject('beforeTransaction');
    }catch(error){return failed(error.status||'failed',error.message,error.name);}
    const result=await transaction(db,'readwrite',['canonical','operations','checkpoints'],(tx,done,guard)=>{
     const canonical=tx.objectStore('canonical'),operations=tx.objectStore('operations'),read=canonical.get('state');
     read.onsuccess=guard(()=>{
      const current=read.result;validateRow(current);
      demand(current.storageGeneration===storageGeneration&&expected.storageGeneration===current.storageGeneration,'Поколение writer устарело.','blocked');
      demand(writerVersion>=current.minWriterVersion,'Версия writer ниже minWriterVersion.','blocked');
      validateRaw(current.raw,policy);inject('afterRead');
      const lookup=operations.get(operationId);lookup.onsuccess=guard(()=>{
       const previous=lookup.result;
       if(previous){demand(typeof previous.requestKey==='string'&&Number.isSafeInteger(previous.revision)&&previous.revision>0&&previous.revision<=current.revision,'Реестр операций повреждён.','blocked');demand(previous.requestKey===requestKey,'operationId уже использован для другого запроса.','conflict');done({ok:true,status:'ok',row:current,committed:false,alreadyApplied:true,appliedRevision:previous.revision});return;}
       demand(expected.revision===current.revision,'Ревизия изменилась: сохраните ввод и перечитайте базу.','conflict');
       demand(current.revision<Number.MAX_SAFE_INTEGER,'Предел монотонной ревизии достигнут.','blocked');
       const next={...current,revision:current.revision+1,raw:prepareTransition(current.raw,raw,changes,policy)};
       inject('beforePut');
       const write=canonical.put(next,'state');
       operations.add({requestKey,revision:next.revision},operationId);
       write.onsuccess=guard(()=>{inject('afterPut');done({ok:true,status:'ok',row:next,committed:true,alreadyApplied:false,appliedRevision:next.revision});});
      });
     });
    });
    // The only successful path is after transaction.complete. Request success is not commit success.
    if(!result.ok)return failed(result.status,result.error,result.code);
    accept(result.row);return response(confirmed,{committed:result.committed,alreadyApplied:result.alreadyApplied,appliedRevision:result.appliedRevision});
   }
  };
  return {ok:true,status:'ok',store,canWrite:writerVersion>=confirmed.minWriterVersion};
 }catch(error){db?.close();return {ok:false,status:error.status||'blocked',error:error.message,code:error.name};}
}
const api={open,validateRaw,prepareTransition,objectNameKey};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ProrabkaIdbS1=api;
})(globalThis);
