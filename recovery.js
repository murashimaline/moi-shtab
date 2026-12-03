/* Local recovery protocol. No deletion, legacy backup overwrite, or cross-key atomicity claim. */
(function(root){
'use strict';
const inputs=new WeakMap(),proofs=new WeakMap();
const demand=(condition,message)=>{if(!condition)throw Error(message)};
function exactUtf8(raw){
 demand(typeof raw==='string','Исходная строка отсутствует.');
 for(let i=0;i<raw.length;i++){const c=raw.charCodeAt(i);if(c>=0xd800&&c<=0xdbff){const next=raw.charCodeAt(++i);demand(next>=0xdc00&&next<=0xdfff,'Точная UTF-8 выгрузка невозможна: непарный UTF-16 суррогат. Исходная строка не изменена; нужен отдельный режим Д02.');}else demand(c<0xdc00||c>0xdfff,'Точная UTF-8 выгрузка невозможна: непарный UTF-16 суррогат. Исходная строка не изменена; нужен отдельный режим Д02.');}
 return new TextEncoder().encode(raw);
}
function bytes(value){
 if(ArrayBuffer.isView(value))return new Uint8Array(value.buffer,value.byteOffset,value.byteLength).slice();
 demand(Object.prototype.toString.call(value)==='[object ArrayBuffer]','Нужны исходные байты файла.');return new Uint8Array(value).slice();
}
const equalBytes=(a,b)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
function prepareInput(value){
 const original=bytes(value),text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(original);
 const token=Object.freeze({kind:'incoming-json-v3',byteLength:original.length});inputs.set(token,{original,text});return token;
}
function readInput(token){const input=inputs.get(token);demand(input,'Входящий файл не подготовлен из исходных байтов.');return input.text.charCodeAt(0)===0xfeff?input.text.slice(1):input.text;}
function sameInput(token,value){const input=inputs.get(token);return !!input&&equalBytes(input.original,bytes(value));}
function verifyExternal(raw,first,second){
 const expected=exactUtf8(raw);demand(equalBytes(expected,bytes(first))&&equalBytes(expected,bytes(second)),'Выбранная внешняя копия не совпадает с текущим исходным JSON по байтам.');
 const proof=Object.freeze({kind:'verified-external-source'});proofs.set(proof,raw);return proof;
}
const prefix=key=>key+'_recovery_v1_';
function readPoint(storage,name,key){
 demand(typeof name==='string'&&name.startsWith(prefix(key)),'Неизвестный recovery ключ.');const encoded=storage.getItem(name);demand(encoded!==null,'Локальная recovery точка отсутствует.');const point=JSON.parse(encoded);
 demand(point&&point.format==='prorabka-local-recovery-v1'&&point.key===name&&typeof point.createdAt==='string'&&typeof point.raw==='string'&&point.codeUnits===point.raw.length,'Локальная recovery точка повреждена; автоматическое исправление запрещено.');return point;
}
function list(storage,key){
 demand(typeof storage.key==='function'&&Number.isInteger(storage.length),'Список recovery недоступен: адаптер не поддерживает перечисление ключей.');
 const keys=[];for(let i=0;i<storage.length;i++){const name=storage.key(i);if(typeof name==='string'&&name.startsWith(prefix(key)))keys.push(name);}
 return keys.sort().reverse().map(name=>{try{const p=readPoint(storage,name,key);return {key:name,createdAt:p.createdAt,codeUnits:p.codeUnits,readable:true};}catch(error){return {key:name,readable:false,error:error.message};}});
}
function replace(storage,key,source,encoded,proof,{crypto=root.crypto,check=()=>{}}={}){
 let recoveryKey=null,verified=false,attempted=false,stage='preflight';
 const current=()=>{check();demand(storage.getItem(key)===source,'Исходная база изменилась. Импорт отклонён, чужие изменения не перезаписываются.');};
 try{
  if(source!==null){demand(proofs.has(proof)&&proofs.get(proof)===source,'Перед заменой выберите и повторно откройте внешнюю копию исходной базы.');exactUtf8(source);}
  current();
  if(source!==null){
   demand(crypto&&typeof crypto.randomUUID==='function','Криптографическое создание уникального recovery ключа недоступно.');
   for(let i=0;i<16;i++){const id=crypto.randomUUID();demand(typeof id==='string'&&/^[a-zA-Z0-9_-]+$/.test(id),'Некорректный ID recovery точки.');const candidate=prefix(key)+Date.now()+'_'+id;if(storage.getItem(candidate)===null){recoveryKey=candidate;break;}}
   demand(recoveryKey,'Не удалось выбрать свободный recovery ключ; старые точки не перезаписаны.');current();demand(storage.getItem(recoveryKey)===null,'Recovery ключ уже занят.');
   const point={format:'prorabka-local-recovery-v1',key:recoveryKey,createdAt:new Date().toISOString(),codeUnits:source.length,raw:source},record=JSON.stringify(point);
   stage='checkpointWrite';storage.setItem(recoveryKey,record);stage='checkpointReadback';demand(storage.getItem(recoveryKey)===record&&readPoint(storage,recoveryKey,key).raw===source,'Read-back локальной recovery точки не совпал по UTF-16. Основная база не записана.');verified=true;
  }
  stage='sourceRecheck';current();stage='primaryWrite';attempted=true;storage.setItem(key,encoded);
  stage='primaryReadback';demand(storage.getItem(key)===encoded,'Запись основной базы не подтверждена read-back. Сохраните форму; исходник доступен в recovery точке, требуется перечитывание.');
  if(proof)proofs.delete(proof);return {recoveryKey,checkpointVerified:verified};
 }catch(error){Object.assign(error,{recoveryKey,checkpointVerified:verified,stage,primaryMayHaveChanged:attempted});throw error;}
}
const api={exactUtf8,prepareInput,readInput,sameInput,verifyExternal,replace,list,readPoint,prefix};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ProrabkaRecovery=api;
})(globalThis);
