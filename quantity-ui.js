/* Separate F01 form. Session buffers are never journal records or backups. */
(function(){
'use strict';
const q=ProrabkaStorage.quantityJournal,prefix='prorabka.quantity.form.v1:',states={work:{},fact:{}};
const panel=document.createElement('details');panel.id='quantityJournal';panel.className='panel';
panel.innerHTML=`<summary style="min-height:44px;cursor:pointer"><b>Количественный журнал физического факта</b></summary>
<p>Отдельный журнал объёмов. Зафиксировано прорабом — не означает проверено, принято или оплачено. Исторический текст журнала работ не переносится автоматически.</p>
<p>Временная копия формы хранится только в этой вкладке, не входит в JSON базы и не является резервной копией. После закрытия вкладки или очистки браузера она может отсутствовать.</p>
<p id="quantityContext" role="status"></p><div id="quantityNotice" role="status" aria-live="polite"></div><div id="quantityBuffers"></div>
<form id="quantityWorkForm"><h3>Работа и необязательный рабочий план</h3><div class="quantity-fields">
<label>Объект<select name="objectId" required></select></label><label>Связь с графиком<select name="target"></select></label><p id="quantitySelectedTarget" style="overflow-wrap:anywhere"></p>
<label>Название работы<input name="name" required></label><label>Рабочий план, количество (не договорной объём)<input name="planQuantity" inputmode="decimal" placeholder="Не задан"></label>
<label>Единица рабочего плана<input name="planUnit" placeholder="Например, м²"></label><label>Примечание<input name="notes"></label></div>
<button class="btn" type="submit">Сохранить работу и рабочий план</button><button class="btn secondary" type="button" data-new="work">Новая работа</button><button class="btn secondary" type="button" data-copy="work">Показать значения для копирования</button></form>
<form id="quantityFactForm"><h3>Объём за день или период</h3><div class="quantity-fields">
<label>Объект<select name="objectId" required></select></label><label>Работа<select name="workId" required></select></label><p id="quantitySelectedWork" style="overflow-wrap:anywhere"></p>
<label>Количество всего<input name="quantity" inputmode="decimal" required placeholder="0.3"></label><label>Единица<input name="unit" required placeholder="Например, м²"></label>
<label>Точность периода<select name="precision"><option value="day">Точный день</option><option value="period">Заданный период</option></select></label>
<label>Дата / начало периода<input name="from" type="date" required></label><label>Конец периода (для периода)<input name="to" type="date"></label>
<label>Зафиксировать из общего количества (пусто — всё)<input name="fixedQuantity" inputmode="decimal"></label><label>Примечание<input name="notes"></label></div>
<button class="btn secondary" type="submit" data-intent="draft">Сохранить черновик в журнале</button><button class="btn" type="submit" data-intent="fix">Зафиксировать физический факт</button>
<button class="btn secondary" type="button" data-new="fact">Новая самостоятельная операция</button><button class="btn secondary" type="button" data-copy="fact">Показать значения для копирования</button></form>
<label>Поиск в количественном журнале<input id="quantitySearch" type="search"></label><div id="quantityList"></div><textarea id="quantityCopy" readonly hidden aria-label="Значения формы для копирования"></textarea>`;
document.getElementById('page-works').append(panel);
const style=document.createElement('style');style.textContent='#quantityJournal{overflow-wrap:anywhere}#quantityJournal form{border-top:1px solid #dbe4ee;margin-top:20px;padding-top:10px}.quantity-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:12px}.quantity-fields>*{min-width:0}#quantityJournal input,#quantityJournal select,#quantityJournal button{min-height:44px}#quantityJournal textarea{width:100%;min-height:100px}#quantityJournal article{border-top:1px solid #dbe4ee;padding:12px 0}#quantityJournal button{margin:4px;max-width:100%;white-space:normal}@media(max-width:600px){.quantity-fields{grid-template-columns:minmax(0,1fr)}#quantityJournal input,#quantityJournal select{font-size:16px}}';document.head.append(style);
const forms={work:document.getElementById('quantityWorkForm'),fact:document.getElementById('quantityFactForm')};
const fields={work:['objectId','target','name','planQuantity','planUnit','notes'],fact:['objectId','workId','quantity','unit','precision','from','to','fixedQuantity','notes']};
let busy=false;
const notice=text=>document.getElementById('quantityNotice').textContent=text;
const read=type=>Object.fromEntries(fields[type].map(key=>[key,forms[type].elements[key].value]));
const find=(collection,id)=>(db[collection]||[]).find(row=>row.id===id);
const pendingIds=new Set();
const allocate=()=>{try{for(let i=0;i<sessionStorage.length;i++){const key=sessionStorage.key(i);if(key.startsWith(prefix)){const suffix=key.slice(prefix.length);if(/^[a-zA-Z0-9_-]+$/.test(suffix))pendingIds.add(suffix);try{const value=JSON.parse(sessionStorage.getItem(key));if(typeof value.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(value.id))pendingIds.add(value.id);}catch{}}}}catch{}const value=ProrabkaStorage.createIdAllocator(q.names.flatMap(name=>db[name]||[]).concat((db.quantityHistory||[]).map(e=>({id:e.operationId})),Array.from(pendingIds,id=>({id}))))();pendingIds.add(value);return value;};
async function fingerprint(raw){
 if(!crypto.subtle)throw Error('Проверка временной копии недоступна.');
 const bytes=new Uint8Array(raw.length*2);for(let i=0;i<raw.length;i++){const n=raw.charCodeAt(i);bytes[2*i]=n&255;bytes[2*i+1]=n>>8;}
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
}
async function meta(type){
 const state=states[type];if(state.meta)return state.meta;if(state.pending)return state.pending;
 state.pending=(async()=>{
  const origin=persistence.status().raw;if(!sourceUsable())throw Error('Исходная база изменилась; требуется перезагрузка после сохранения введённого отдельно.');const operationId=allocate(),id=state.id||allocate();
  const value={version:1,type,operationId,id,revision:JSON.stringify(db._revision||null),fingerprint:await fingerprint(origin||''),originObjectId:read(type).objectId,editing:Boolean(state.before),recordObjectId:state.before?.objectId||'',recordFingerprint:await fingerprint(JSON.stringify(state.before||null))};
  if(states[type]!==state)throw Error('Форма изменилась.');state.meta=value;return value;
 })();try{return await state.pending}finally{state.pending=null;}
}
async function buffer(type){
 const state=states[type];try{
  const m=await meta(type);if(states[type]!==state)return false;if(!sourceUsable())throw Error('Конфликт или блокировка исходной базы. Прежний буфер не перезаписан.');
  const currentRaw=persistence.readRaw()||'',currentFingerprint=await fingerprint(currentRaw);if(states[type]!==state)return false;if(!sourceUsable()||m.revision!==JSON.stringify(db._revision||null)||m.fingerprint!==currentFingerprint||(persistence.readRaw()||'')!==currentRaw)throw Error('Конфликт исходной базы. Прежний буфер не перезаписан.');
  const payload={...m,originObjectId:read(type).objectId,intent:state.intent||(state.before?.fixed?'fix':'draft'),values:read(type)};
  const encoded=JSON.stringify(payload);if(encoded.length>64000)throw Error('Форма превышает предел временного буфера.');
  sessionStorage.setItem(prefix+m.operationId,encoded);
  if(sessionStorage.getItem(prefix+m.operationId)!==encoded)throw Error('Прочитанное значение не совпало.');
  notice('Временная копия формы сохранена в этой вкладке. Она не входит в JSON базы.');return true;
 }catch(error){if(states[type]!==state)return false;notice('Временную копию сохранить не удалось. До закрытия страницы сведения есть только в форме; обновление может их потерять. '+error.message);return false;}
}
function removeBuffer(operationId){try{sessionStorage.removeItem(prefix+operationId);}catch{notice('Основная запись сохранена. Временный буфер удалить не удалось; повтор операции будет распознан по ID.');}}
function options(select,rows,selected){if(selected&&!rows.some(([value])=>value===selected))rows=[...rows,[selected,'Прежняя цель недоступна · '+selected,true]];select.replaceChildren(...rows.map(([value,label,disabled])=>{const o=new Option(label,value);o.disabled=!!disabled;return o}));select.value=selected??'';}
function targets(objectId){
 const values=[['independent','Самостоятельный вид работ без графика']];
 for(const parent of db.schedule.filter(p=>p.objectId===objectId)){
  if(!parent.substeps?.length)values.push([JSON.stringify(['schedule',parent.id]),'Этап: '+parent.title+' · '+parent.id]);
  for(const stage of parent.substeps||[]){const reliable=Object.hasOwn(stage,'id')&&typeof stage.id==='string'&&stage.id.trim().length>0&&parent.substeps.filter(s=>Object.hasOwn(s,'id')&&s.id===stage.id).length===1;
   values.push([reliable?JSON.stringify(['stage',parent.id,stage.id]):'unavailable','Стадия: '+stage.title+' · '+parent.title+(reliable?' · '+stage.id:' · нет однозначного ID'),!reliable]);}
 }return values;
}
function occupied(type){const state=states[type];return !!(state.dirty||state.meta||state.pending||state.id);}
function sourceUsable(){try{const status=persistence.status();return !status.blocked&&!status.conflict&&!status.numberBlocked&&persistence.readRaw()===status.raw;}catch{return false;}}
function requireContext(type){const objectId=read(type).objectId;if(activeObjectId&&objectId!==activeObjectId)throw Error('Контекст не совпадает с активным объектом '+objName(activeObjectId)+' ['+activeObjectId+']. Форма относится к '+objName(objectId)+' ['+objectId+']. Явно выберите нужный объект или режим «Все объекты».');}
function selectors(){
 for(const type of ['work','fact']){const state=states[type],select=forms[type].elements.objectId;let selected=select.value;
  if(!occupied(type)&&state.context!==activeObjectId){selected=activeObjectId||'';if(type==='work')forms.work.elements.target.value='independent';else forms.fact.elements.workId.value='';}
  options(select,[['','Выберите объект'],...db.objects.map(o=>[o.id,o.name])],selected);state.context=activeObjectId;
 }
 document.getElementById('quantityContext').textContent=['work','fact'].map(type=>{const objectId=read(type).objectId;return (type==='work'?'Работа':'Объём')+': '+(objectId?objName(objectId)+' ['+objectId+']':'объект не выбран')+(activeObjectId&&objectId!==activeObjectId?' — контекст не совпадает с активным объектом, сохранение запрещено.':'');}).join(' · ');
 const wf=forms.work.elements;options(wf.target,targets(wf.objectId.value),wf.target.value||'independent');
 document.getElementById('quantitySelectedTarget').textContent='Связь: '+(wf.target.selectedOptions[0]?.label||'не выбрана');
 const ff=forms.fact.elements,workId=ff.workId.value;options(ff.workId,[['','Выберите работу'],...(db.quantityWorks||[]).filter(w=>w.objectId===ff.objectId.value).map(w=>[w.id,w.name+' · '+w.id])],workId);
 document.getElementById('quantitySelectedWork').textContent=find('quantityWorks',ff.workId.value)?.name||'Работа не выбрана.';
}
function historyText(collection,row){
 if(!row)return 'Записи ещё не было';
 if(collection==='quantityWorks')return 'Название: '+row.name+'; рабочий план: '+(row.planQuantity===null?'не задан':row.planQuantity+' '+row.planUnit)+'; примечание: '+(row.notes||'нет');
 return 'Объём: '+row.quantity+' '+row.unit+'; '+(row.precision==='day'?'дата: '+row.from:'период: '+row.from+' — '+row.to)+'; '+(row.fixed?'зафиксировано прорабом: '+row.fixedQuantity+' '+row.unit:'черновик, физический факт не зафиксирован')+'; примечание: '+(row.notes||'нет');
}
function render(){
 selectors();const search=document.getElementById('quantitySearch').value.toLocaleLowerCase('ru'),list=document.getElementById('quantityList');list.replaceChildren();
 for(const work of db.quantityWorks||[]){if(activeObjectId&&work.objectId!==activeObjectId||!work.name.toLocaleLowerCase('ru').includes(search))continue;
  const article=document.createElement('article'),title=document.createElement('h3');title.textContent=work.name+' · '+objName(work.objectId);article.append(title);
  const p=document.createElement('p');try{const summary=q.summary(db,work.id);p.textContent='Зафиксировано: '+(summary.totals.map(([u,n])=>n+' '+u).join('; ')||'Нет данных')+'. Готовность: '+summary.progress+'. '+summary.reason;}catch(error){p.textContent='Агрегат недоступен: '+error.message;}article.append(p);
  const plan=document.createElement('p');plan.textContent='Рабочий план: '+(work.planQuantity===null?'не задан':work.planQuantity+' '+work.planUnit)+' (не договорной объём)';article.append(plan);
  button(article,'Изменить работу / план',()=>edit('work',work));
  for(const fact of (db.quantityFacts||[]).filter(f=>f.workId===work.id)){
   const f=document.createElement('p');f.textContent=(fact.fixed?'Зафиксировано прорабом: '+fact.fixedQuantity:'Черновик в журнале')+'; всего '+fact.quantity+' '+fact.unit+'; '+fact.from+(fact.precision==='period'?' — '+fact.to:'')+'. Это не проверка, приёмка или оплата.';article.append(f);button(article,'Изменить объём / дату',()=>edit('fact',fact));
  }
  const history=document.createElement('details'),label=document.createElement('summary');label.textContent='История изменений';history.append(label);
  for(const e of db.quantityHistory||[])if(e.collection==='quantityWorks'&&e.targetId===work.id||e.collection==='quantityFacts'&&(e.after.workId===work.id||e.before?.workId===work.id)){const pre=document.createElement('pre');pre.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';pre.textContent=e.at+'\nБыло: '+historyText(e.collection,e.before)+'\nСтало: '+historyText(e.collection,e.after)+(e.reason?'\n'+e.reason:'');history.append(pre);}article.append(history);list.append(article);
 }
}
function button(parent,label,action){const b=document.createElement('button');b.type='button';b.className='btn secondary';b.textContent=label;b.onclick=action;parent.append(b);}
function reset(type){states[type]={};forms[type].reset();forms[type].elements.objectId.disabled=false;if(type==='work')forms.work.elements.target.disabled=false;if(type==='fact')forms.fact.querySelector('[data-intent=draft]').disabled=false;render();}
function edit(type,row){
 if(occupied(type)){notice('Сначала сохраните или явно завершите текущую форму; временный буфер не удалён.');return;}
 reset(type);states[type]={id:row.id,before:JSON.parse(JSON.stringify(row))};
 const values=type==='work'?{...row,planQuantity:row.planQuantity??'',target:row.targetKind==='independent'?'independent':JSON.stringify(row.targetKind==='stage'?['stage',row.scheduleId,row.stageId]:['schedule',row.scheduleId])}:{...row,fixedQuantity:row.fixed?row.fixedQuantity:''};
 forms[type].elements.objectId.value=row.objectId;selectors();for(const key of fields[type])forms[type].elements[key].value=values[key]??'';
 if(type==='work'){forms.work.elements.objectId.disabled=true;forms.work.elements.target.disabled=true;}
 if(type==='fact')forms.fact.querySelector('[data-intent=draft]').disabled=row.fixed;
 panel.open=true;forms[type].scrollIntoView({block:'start'});
}
function values(type,intent,v=read(type)){
 if(type==='work'){const target=v.target==='independent'?['independent']:JSON.parse(v.target);const result={name:v.name,objectId:v.objectId,targetKind:target[0],planQuantity:v.planQuantity===''?null:v.planQuantity,planUnit:v.planUnit,notes:v.notes};if(target[0]!=='independent')result.scheduleId=target[1];if(target[0]==='stage')result.stageId=target[2];return result;}
 return {objectId:v.objectId,workId:v.workId,quantity:v.quantity,unit:v.unit,precision:v.precision,from:v.from,to:v.precision==='day'?v.from:v.to,fixed:intent==='fix',fixedQuantity:intent==='fix'?(v.fixedQuantity||v.quantity):'0',notes:v.notes};
}
async function saveForm(type,intent){
 if(busy)return;busy=true;const state=states[type];state.intent=intent;const controls=Array.from(forms[type].querySelectorAll('input,select,button')),disabled=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);
 try{
  requireContext(type);if(!sourceUsable())throw Error('Конфликт или блокировка исходной базы. Буфер требует проверки.');await buffer(type);const m=await meta(type),collection=type==='work'?'quantityWorks':'quantityFacts';
  const request={operationId:m.operationId,collection,id:m.id,before:state.before||null,values:values(type,intent)};
  const previous=(db.quantityHistory||[]).find(e=>e.operationId===m.operationId);
  if(!previous&&(m.revision!==JSON.stringify(db._revision||null)||m.fingerprint!==await fingerprint(persistence.readRaw()||'')))throw Error('Исходная база изменилась. Временная форма требует проверки; автоматическая запись запрещена.');
  if(type==='fact'&&intent==='fix'&&!confirm('Зафиксировать физический объём по вашему сообщению? Это не подтверждение проверки, приёмки или оплаты.'))return;
  requireContext(type);if(!sourceUsable())throw Error('Исходная база заблокирована или изменилась.');const result=q.command(db,request,allocate);
  if(!result.alreadySaved){db=result.value;if(!save({recordChanges:[{collection,id:m.id,mode:state.before?'edit':'create',...(state.before?{previous:JSON.stringify(state.before)}:{})}]}))return;}
  const confirmed=persistence.readSnapshot();if(!sourceUsable()||!confirmed[collection]?.some(r=>r.id===m.id&&q.equal(r,result.value[collection].find(x=>x.id===m.id))))throw Error('Не удалось подтвердить основную запись. Форма сохранена для проверки.');
  removeBuffer(m.operationId);reset(type);notice((type==='work'?'Работа и рабочий план сохранены с историей.':intent==='fix'?'Физический факт зафиксирован прорабом. Это не приёмка и не оплата.':'Черновик сохранён в журнале.')+' Объект: '+objName(request.values.objectId)+' ['+request.values.objectId+'].');await offers();
 }catch(error){notice('Данные не сохранены: '+error.message+' Текущая форма не очищена.');}finally{controls.forEach((el,index)=>el.disabled=states[type]===state?disabled[index]:false);busy=false;}
}
function validateBuffer(b){
 if(!b||Object.keys(b).some(k=>!['version','type','operationId','id','revision','fingerprint','originObjectId','editing','recordObjectId','recordFingerprint','intent','values'].includes(k))||typeof b.editing!=='boolean'||typeof b.recordObjectId!=='string'||typeof b.recordFingerprint!=='string'||! /^[a-f0-9]{64}$/.test(b.recordFingerprint)||b.version!==1||!Object.hasOwn(forms,b.type)||typeof b.operationId!=='string'||! /^[a-zA-Z0-9_-]+$/.test(b.operationId)||typeof b.id!=='string'||! /^[a-zA-Z0-9_-]+$/.test(b.id)||typeof b.fingerprint!=='string'||! /^[a-f0-9]{64}$/.test(b.fingerprint)||typeof b.revision!=='string'||b.originObjectId!==b.values?.objectId||!['draft','fix'].includes(b.intent)||!b.values||Object.keys(b.values).length!==fields[b.type].length||!fields[b.type].every(k=>typeof b.values[k]==='string'))throw Error('Неизвестный или повреждённый формат временной формы.');
}
async function offers(){
 const box=document.getElementById('quantityBuffers');box.replaceChildren();
 try{const entries=[];for(let i=0;i<sessionStorage.length;i++){const key=sessionStorage.key(i);if(key.startsWith(prefix))entries.push([key,sessionStorage.getItem(key)]);}
  for(const [key,raw]of entries){const item=document.createElement('article');box.append(item);let b;
   try{if(raw.length>64000)throw Error('Превышен предел буфера.');b=JSON.parse(raw);validateBuffer(b);if(key!==prefix+b.operationId)throw Error('ID ключа и операции расходятся.');}
   catch(error){item.textContent='Временная форма требует проверки: '+error.message;button(item,'Показать содержимое',()=>showCopy(raw));button(item,'Удалить этот временный буфер',()=>{if(confirm('Удалить только этот временный буфер?')){sessionStorage.removeItem(key);offers()}});continue;}
   const text=document.createElement('p');text.textContent='Временная форма: '+(b.type==='work'?'работа':'объём')+' · '+(b.values.name||b.values.quantity)+' · '+(db.objects.find(o=>o.id===b.values.objectId)?.name||'объект отсутствует');item.append(text);
   const saved=(db.quantityHistory||[]).find(e=>e.operationId===b.operationId);
   const sameOperation=saved&&saved.targetId===b.id&&saved.collection===(b.type==='work'?'quantityWorks':'quantityFacts')&&q.equal(saved.request.values,values(b.type,b.intent,b.values));
   if(saved&&!sameOperation){text.textContent+=' · конфликт ID операции: содержимое отличается. Применение запрещено.';button(item,'Просмотреть / скопировать',()=>showCopy(raw));continue;}
   if(saved){button(item,'Просмотреть / скопировать',()=>showCopy(raw));text.textContent+=' · операция уже сохранена в основной базе; повторной записи не будет.';button(item,'Проверить результат и убрать буфер',()=>{const current=persistence.readSnapshot();if(sourceUsable()&&current.quantityHistory?.some(e=>e.operationId===b.operationId&&q.equal(e.request.values,values(b.type,b.intent,b.values)))){removeBuffer(b.operationId);offers()}});continue;}
   let referencesMatch=true;const existing=find(b.type==='work'?'quantityWorks':'quantityFacts',b.id);
   if(b.editing){referencesMatch=!!existing&&existing.objectId===b.recordObjectId&&b.recordFingerprint===await fingerprint(JSON.stringify(existing));}else referencesMatch=!existing;
   if(b.type==='work'&&b.values.target!=='independent'){try{const t=JSON.parse(b.values.target);if(!Array.isArray(t)||!['schedule','stage'].includes(t[0])||t.length!==(t[0]==='stage'?3:2))throw Error();q.resolve(db,{objectId:b.values.objectId,targetKind:t[0],scheduleId:t[1],...(t[0]==='stage'?{stageId:t[2]}:{})});}catch{referencesMatch=false;}}
   const matches=sourceUsable()&&referencesMatch&&b.revision===JSON.stringify(db._revision||null)&&b.fingerprint===await fingerprint(persistence.readRaw()||'')&&sourceUsable()&&db.objects.some(o=>o.id===b.values.objectId)&&(!activeObjectId||activeObjectId===b.values.objectId)&&(b.type!=='fact'||!b.values.workId||(db.quantityWorks||[]).some(w=>w.id===b.values.workId&&w.objectId===b.values.objectId));
   text.textContent+=matches?' · можно просмотреть и восстановить в форму без сохранения в базу.':' · конфликт или блокировка: исходная база/объект изменились либо недоступны. Требуется проверка; применение запрещено.';
   button(item,'Просмотреть / скопировать',()=>showCopy(raw));
   if(matches)button(item,'Восстановить в форму',async()=>{if(states[b.type].meta||states[b.type].pending||states[b.type].dirty||states[b.type].id){notice('Текущая форма уже содержит операцию. Завершите её явно.');return;}try{const latest=persistence.readRaw()||'';if(!sourceUsable()||b.revision!==JSON.stringify(db._revision||null)||b.fingerprint!==await fingerprint(latest)||(persistence.readRaw()||'')!==latest||!sourceUsable()||sessionStorage.getItem(key)!==raw||(activeObjectId&&activeObjectId!==b.values.objectId)||states[b.type].meta||states[b.type].pending||states[b.type].dirty||states[b.type].id)throw Error('Исходная база, вкладка или текущая форма изменилась. Буфер требует проверки.');}catch(error){notice('Восстановление формы отклонено: '+error.message+' Временный буфер сохранён для просмотра.');return;}const collection=b.type==='work'?'quantityWorks':'quantityFacts',old=find(collection,b.id);if(old)edit(b.type,old);else reset(b.type);for(const field of fields[b.type])forms[b.type].elements[field].value=b.values[field];selectors();for(const field of fields[b.type])forms[b.type].elements[field].value=b.values[field];pendingIds.add(b.id);pendingIds.add(b.operationId);states[b.type].meta={...b};states[b.type].intent=b.intent;panel.open=true;notice('Временная форма восстановлена. Проверьте значения и отдельно нажмите сохранение. Основная база не изменена.');});
   button(item,'Удалить временную форму',()=>{if(confirm('Удалить эту временную форму?')){sessionStorage.removeItem(key);offers()}});
  }
 }catch(error){notice('Временные формы прочитать не удалось: '+error.message+' Буферы не удалены.');}
}
function showCopy(text){const area=document.getElementById('quantityCopy');area.hidden=false;area.value=text;area.focus();area.select();}
for(const type of ['work','fact']){
 forms[type].addEventListener('input',()=>{states[type].dirty=true;buffer(type)});
 forms[type].addEventListener('change',()=>{states[type].dirty=true;selectors();buffer(type)});
 forms[type].addEventListener('submit',e=>{e.preventDefault();saveForm(type,e.submitter?.dataset.intent||'draft')});
}
panel.querySelectorAll('[data-new]').forEach(b=>b.onclick=async()=>{const type=b.dataset.new;if(states[type].dirty&&!await buffer(type)&&!confirm('Временная копия недоступна. Очистить живую форму и начать новую операцию?'))return;reset(type);notice('Новая самостоятельная операция. Прежние временные буферы сохранены для явного просмотра.');offers()});
panel.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>showCopy(JSON.stringify(read(b.dataset.copy),null,2)));
document.getElementById('quantitySearch').oninput=render;
const previousRender=renderAll;renderAll=function(){previousRender();render();};render();offers();
})();
