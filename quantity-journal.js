/* F01 domain contract. Node and browser share the same implementation. */
(function(root){
'use strict';
const names=['quantityWorks','quantityFacts','quantityHistory'];
const copy=x=>JSON.parse(JSON.stringify(x));
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const equal=(a,b)=>stable(a)===stable(b);
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]+$/.test(x);
// CPU R05 formal criterion; not a promise about every font. Preserve original ID bytes.
const reliableStageId=value=>typeof value==='string'&&/[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{M}\u2800\u3164\uffa0\u115f\u1160]/u.test(value);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const demand=(condition,message)=>{if(!condition)throw Error(message);};
function decimal(value){
 demand(typeof value==='string'&&value.length<=4096,'Количество должно быть точной десятичной строкой (до 4096 символов).');
 const m=/^\+?(\d+)(?:[.,](\d+))?(?:[eE]([+-]?\d+))?$/.exec(value.trim());
 demand(m,'Укажите неотрицательное десятичное количество.');
 const exponent=Number(m[3]||0),scale=(m[2]||'').length-exponent;
 demand(Number.isSafeInteger(exponent)&&Math.abs(scale)<=4096,'Превышен предел точной арифметики.');
 demand(typeof BigInt==='function','Точная арифметика недоступна в этом браузере.');
 let n=BigInt(m[1]+(m[2]||'')),s=Math.max(scale,0);
 if(scale<0){demand(m[1].length+(m[2]||'').length-scale<=4096,'Слишком большое количество.');n*=10n**BigInt(-scale);}
 while(s&&n%10n===0n){n/=10n;s--;}
 return {n,s};
}
function format({n,s}){
 demand(n>=0n&&n.toString().length<=4096&&s<=4096,'Превышен предел точной суммы.');
 let digits=n.toString().padStart(s+1,'0');
 return s?digits.slice(0,-s)+'.'+digits.slice(-s):digits;
}
const canonical=x=>{const result=format(decimal(x));demand(result.length<=4096,'Каноническая запись превышает предел 4096 символов.');return result;};
function align(a,b){const s=Math.max(a.s,b.s);return [a.n*10n**BigInt(s-a.s),b.n*10n**BigInt(s-b.s),s];}
function add(a,b){const [x,y,s]=align(decimal(a),decimal(b));return canonical(format({n:x+y,s}));}
const compare=(a,b)=>{const [x,y]=align(decimal(a),decimal(b));return x<y?-1:x>y?1:0;};
function resolve(data,work){
 demand((data.objects||[]).some(x=>x.id===work.objectId),'Объект работы отсутствует.');
 if(work.targetKind==='independent'){demand(!Object.hasOwn(work,'scheduleId')&&!Object.hasOwn(work,'stageId'),'Самостоятельная работа не должна иметь скрытую связь с графиком.');return;}
 const parents=(data.schedule||[]).filter(x=>x.id===work.scheduleId&&x.objectId===work.objectId);
 demand(parents.length===1,'Этап удалён, перемещён или неоднозначен.');
 if(work.targetKind==='schedule'){demand(!(parents[0].substeps||[]).length&&!Object.hasOwn(work,'stageId'),'Факт родительского этапа со стадиями не допускается: выберите надёжную листовую стадию.');return;}
 demand(work.targetKind==='stage'&&reliableStageId(work.stageId),'Стадия должна иметь непустой однозначный постоянный ID.');
 demand((parents[0].substeps||[]).filter(x=>Object.hasOwn(x,'id')&&x.id===work.stageId).length===1,'Стадия отсутствует или не имеет однозначного постоянного ID.');
}
function checkRow(kind,row){
 demand(row&&id(row.id)&&id(row.objectId),'Некорректная идентичность количественной записи.');
 demand(typeof row.notes==='string','Некорректное примечание.');
 if(kind==='quantityWorks'){
  demand(typeof row.name==='string'&&row.name.trim()&&['independent','schedule','stage'].includes(row.targetKind),'Укажите работу и тип её связи.');
  demand(row.planQuantity===null||typeof row.planQuantity==='string','Некорректный рабочий план.');
  if(row.planQuantity!==null)canonical(row.planQuantity);
  demand(typeof row.planUnit==='string'&&(row.planQuantity===null||row.planUnit.trim()),'Укажите единицу рабочего плана.');
 }else{
  demand(id(row.workId)&&typeof row.unit==='string'&&row.unit.trim(),'Укажите работу и единицу факта.');
  canonical(row.quantity);canonical(row.fixedQuantity);
  demand(typeof row.fixed==='boolean'&&compare(row.fixedQuantity,row.quantity)<=0,'Зафиксированная часть превышает введённый объём.');
  demand(row.state===(row.fixed?(compare(row.fixedQuantity,row.quantity)<0?'partial':'fixed'):'draft'),'Состояние факта не соответствует фиксации.');
  demand(row.fixed||compare(row.fixedQuantity,'0')===0,'Черновик не может содержать зафиксированный объём.');
  demand(['day','period'].includes(row.precision)&&date(row.from)&&date(row.to)&&row.from<=row.to&&(row.precision!=='day'||row.from===row.to),'Проверьте дату или границы и точность периода.');
 }
}
function validate(data){
 const present=names.filter(name=>Object.hasOwn(data,name));
 if(!present.length)return;
 // No new marker/schema or guessed migration: unresolved pre-existing names block writes.
 // A complete journal must prove its structure and history below; never fall back to opaque.
 demand(present.length===names.length&&names.every(name=>Array.isArray(data[name]))&&data.quantityHistory.length>0,'Неоднозначный формат Ф01: возможна коллизия с прежними пользовательскими полями quantityWorks/quantityFacts/quantityHistory. Исходный JSON не изменён; требуется отдельное решение.');
 const works=data.quantityWorks||[],facts=data.quantityFacts||[],history=data.quantityHistory||[];
 for(const name of names){demand(data[name]===undefined||Array.isArray(data[name]),'Некорректная коллекция '+name);const ids=new Set();for(const row of data[name]||[]){demand(row&&id(row.id)&&!ids.has(row.id),'Повторный или неверный ID в '+name);ids.add(row.id);}}
 const bindings=new Set();
 for(const w of works){checkRow('quantityWorks',w);resolve(data,w);if(w.targetKind!=='independent'){const key=JSON.stringify([w.objectId,w.targetKind,w.scheduleId,w.stageId]);demand(!bindings.has(key),'Цель графика уже имеет количественную идентичность.');bindings.add(key);}}
 for(const f of facts){checkRow('quantityFacts',f);const work=works.find(w=>w.id===f.workId);demand(work&&work.objectId===f.objectId,'Факт ссылается на отсутствующую работу или другой объект.');}
 const operations=new Set(),state=new Map();
 for(const e of history){
  demand(id(e.operationId)&&!operations.has(e.operationId)&&['quantityWorks','quantityFacts'].includes(e.collection),'Неоднозначная операция истории.');operations.add(e.operationId);
  demand(typeof e.at==='string'&&Number.isFinite(Date.parse(e.at))&&new Date(e.at).toISOString()===e.at&&typeof e.reason==='string','Некорректные реквизиты исправления.');
  demand(e.after&&id(e.targetId)&&e.after.id===e.targetId&&e.request&&typeof e.request==='object','Некорректные снимки истории.');
  demand(e.request.operationId===e.operationId&&e.request.collection===e.collection&&e.request.id===e.targetId&&equal(e.request.before,e.before),'История и запрос операции расходятся.');
  demand(e.request.reason===undefined||typeof e.request.reason==='string','Некорректная причина исправления.');
  demand(e.request.values&&typeof e.request.values==='object'&&!Array.isArray(e.request.values),'В истории отсутствуют поля запроса.');
  const expected={...e.before,...e.request.values,id:e.targetId};
  for(const key of e.collection==='quantityWorks'?['planQuantity']:['quantity','fixedQuantity'])if(expected[key]!==null&&(!e.before||expected[key]!==e.before[key]))expected[key]=canonical(expected[key]);
  if(e.collection==='quantityFacts')expected.state=expected.fixed?(compare(expected.fixedQuantity,expected.quantity)<0?'partial':'fixed'):'draft';
  demand(equal(expected,e.after)&&e.reason===(e.request.reason||''),'Запрос и результат исправления расходятся.');
  checkRow(e.collection,e.after);
  const key=e.collection+':'+e.targetId,previous=state.get(key)||null;
  demand(equal(previous,e.before),'Цепочка истории количества повреждена.');
  if(previous){const editable=e.collection==='quantityWorks'?['name','planQuantity','planUnit','notes']:['objectId','workId','quantity','unit','precision','from','to','fixed','fixedQuantity','state','notes'];for(const key of Object.keys(previous))if(!editable.includes(key))demand(equal(previous[key],e.after[key]),'История не может терять дополнительные поля или переназначать идентичность работы.');}
  demand(!equal(e.before,e.after),'Пустое исправление не допускается.');state.set(key,e.after);
 }
 for(const name of names.slice(0,2)){
  for(const row of data[name]||[])demand(equal(state.get(name+':'+row.id),row),'Запись количества не соответствует своей истории.');
  for(const [key] of state)if(key.startsWith(name+':'))demand((data[name]||[]).some(r=>name+':'+r.id===key),'Удаление количественной истории или записи запрещено.');
 }
}
function protect(before,after){
 const old=before.quantityHistory||[],next=after.quantityHistory||[];
 demand(next.length>=old.length&&old.every((e,i)=>equal(e,next[i])),'Прежняя количественная история должна сохраняться без изменений, в том числе при восстановлении.');
}
function command(data,request,allocate){
 validate(data);
 const prior=(data.quantityHistory||[]).find(e=>e.operationId===request.operationId);
 if(prior){demand(equal(prior.request,request),'ID операции уже использован с другим содержимым.');return {value:data,alreadySaved:true};}
 demand(id(request.operationId)&&['quantityWorks','quantityFacts'].includes(request.collection),'Некорректная операция.');
 const rows=data[request.collection]||[],old=rows.find(r=>r.id===request.id);
 demand(equal(old||null,request.before),'Исходная запись изменилась. Откройте форму заново.');
 const values=request.values,row={...old,...values,id:request.id};
 demand(id(row.id),'Не создан ID новой записи.');
 const allowed=request.collection==='quantityWorks'?['name','objectId','targetKind','scheduleId','stageId','planQuantity','planUnit','notes']:['objectId','workId','quantity','unit','precision','from','to','fixed','fixedQuantity','notes'];
 demand(Object.keys(values).every(k=>allowed.includes(k)),'Неизвестное редактируемое поле.');
 if(old&&request.collection==='quantityWorks')demand(['objectId','targetKind','scheduleId','stageId'].every(k=>old[k]===row[k]),'Постоянную идентичность работы нельзя переназначать.');
 if(request.collection==='quantityWorks'&&row.planQuantity!==null&&(!old||old.planQuantity!==row.planQuantity))row.planQuantity=canonical(row.planQuantity);
 if(request.collection==='quantityFacts'){if(!old||old.quantity!==row.quantity)row.quantity=canonical(row.quantity);if(!old||old.fixedQuantity!==row.fixedQuantity)row.fixedQuantity=canonical(row.fixedQuantity);row.state=row.fixed?(compare(row.fixedQuantity,row.quantity)<0?'partial':'fixed'):'draft';}
 if(old&&equal(old,row))return {value:data,alreadySaved:true};
 const next=copy(data);for(const name of names)next[name]=next[name]||[];
 next[request.collection]=old?next[request.collection].map(r=>r.id===old.id?row:r):[...next[request.collection],row];
 next.quantityHistory.push({id:allocate(),operationId:request.operationId,collection:request.collection,targetId:row.id,at:new Date().toISOString(),reason:request.reason||'',before:old||null,after:copy(row),request:copy(request)});
 validate(next);return {value:next,alreadySaved:false};
}
function summary(data,workId){
 const w=(data.quantityWorks||[]).find(w=>w.id===workId);demand(w,'Работа не найдена.');
 const facts=(data.quantityFacts||[]).filter(f=>f.workId===workId&&f.fixed),totals=new Map();
 for(const f of facts)totals.set(f.unit,add(totals.get(f.unit)||'0',f.fixedQuantity));
 let progress='Нет данных',reason='Нет зафиксированного физического факта.';
 if(facts.length){reason=w.planQuantity===null?'Не задан рабочий план.':compare(w.planQuantity,'0')===0?'Рабочий план равен нулю.':totals.size!==1||!totals.has(w.planUnit)?'Единицы плана и факта несопоставимы.':'';
  if(!reason){const [a,b]=align(decimal(totals.get(w.planUnit)),decimal(w.planQuantity));const n=a*100n;progress=n%b===0n?(n/b).toString()+'%':n.toString()+'/'+b.toString()+' % (точная доля)';}}
 return {totals:[...totals],progress,reason};
}
const api={reliableStageId,names,resolve,equal,canonical,add,compare,validate,protect,command,summary};
if(typeof module!=='undefined')module.exports=api;else root.ProrabkaQuantity=api;
})(typeof globalThis!=='undefined'?globalThis:this);
