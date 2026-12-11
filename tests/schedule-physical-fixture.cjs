const q=require('../quantity-journal.js');
function fixture(options={}){
 let data={version:3,objects:[{id:'a',name:'Объект А'},{id:'b',name:'Объект Б'}],workers:[],tasks:[],works:[{id:'legacy',date:'2026-12-01',objectId:'a',title:'Legacy',volume:'999 кг',photos:['data:image/png;base64,AA==']}],goals:[],attendance:[],payments:[],expenses:[],schedule:[
  {id:'leaf',objectId:'a',title:'Монтаж',start:'2026-12-01',end:'2026-12-20',status:'В работе',progress:12.5,actualStart:'2026-12-02'},
  {id:'parent',objectId:'a',title:'Этап со стадиями',start:'2026-12-01',end:'2026-12-20',status:'В работе',substeps:[{id:' legacy:α/1 ',title:'Монтаж',start:'2026-12-01',end:'2026-12-20',status:'Задержка'},{title:'Legacy без ID',start:'2026-12-01',end:'2026-12-20',status:'Выполнено'}]},
  {id:'other',objectId:'b',title:'Монтаж',start:'2026-12-01',end:'2026-12-20',status:'В работе'}
 ]};let count=0;
 function apply(collection,id,values){const before=data[collection]?.find(r=>r.id===id)||null;const op='op_'+(++count);data=q.command(data,{operationId:op,collection,id,before,values,reason:before?'Проверка исправления':''},()=> 'hist_'+count).value;}
 apply('quantityWorks','qw',{objectId:'a',name:'Количество листа',targetKind:'schedule',scheduleId:'leaf',planQuantity:options.plan===undefined?'1':options.plan,planUnit:options.planUnit||'кг',notes:''});
 if(!options.noFact)apply('quantityFacts','qf',{objectId:'a',workId:'qw',quantity:options.quantity||options.fixedQuantity||'0.3',fixedQuantity:options.fixed===false?'0':options.fixedQuantity||'0.3',unit:options.factUnit||'кг',fixed:options.fixed!==false,precision:'period',from:'2026-12-01',to:'2026-12-03',notes:''});
 if(!options.single){
  apply('quantityWorks','qs',{objectId:'a',name:'Количество стадии',targetKind:'stage',scheduleId:'parent',stageId:' legacy:α/1 ',planQuantity:'3',planUnit:'м²',notes:''});
  apply('quantityFacts','sf',{objectId:'a',workId:'qs',quantity:'2',fixedQuantity:'1',unit:'м²',fixed:true,precision:'day',from:'2026-12-01',to:'2026-12-01',notes:''});
  apply('quantityWorks','qb',{objectId:'b',name:'Только объект Б',targetKind:'schedule',scheduleId:'other',planQuantity:'1',planUnit:'кг',notes:''});
  apply('quantityFacts','bf',{objectId:'b',workId:'qb',quantity:'1.3',fixedQuantity:'1.3',unit:'кг',fixed:true,precision:'day',from:'2026-12-01',to:'2026-12-01',notes:''});
  apply('quantityWorks','independent',{objectId:'a',name:'Не создавать строку графика',targetKind:'independent',planQuantity:'1',planUnit:'кг',notes:''});
  // An unfixed draft must not increase the physical amount.
  apply('quantityFacts','draft',{objectId:'a',workId:'qw',quantity:'999',fixedQuantity:'0',unit:'кг',fixed:false,precision:'day',from:'2026-12-01',to:'2026-12-01',notes:''});
 }
 return data;
}
function correct(data,values){return q.command(data,{operationId:'correction',collection:'quantityFacts',id:'qf',before:data.quantityFacts.find(f=>f.id==='qf'),values,reason:'Уточнение'},()=> 'history_correction').value;}
module.exports={fixture,correct};
