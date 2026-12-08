const S=require('../storage.js'),q=S.quantityJournal;
function fixture(){
 let data={version:3,objects:[{id:'a',name:'Объект А',manager:'Исторический'}],workers:[{id:'w',name:'Рабочий',rate:9000}],tasks:[],goals:[],works:[{id:'legacy',objectId:'a',date:'2026-01-01',title:'Историческая работа',volume:'0,3 кг',photos:['data:image/png;base64,AA=='],extra:'keep'}],attendance:[{id:'shift-a',workerId:'w',date:'2026-01-01',shifts:1,ratePerShift:9000},{id:'shift-b',workerId:'w',date:'2026-01-02',shifts:1,ratePerShift:6000}],payments:[],expenses:[{id:'e',date:'2026-01-01',amount:12.34,receipts:[{name:'Чек',data:'data:application/pdf;base64,AA=='}]}],custom:{nested:['keep',null]}};
 const event={at:'old',collection:'expenses',id:'e',action:'create',before:'null',after:'{"amount":12.34}'};data.financeHistory=[event,event];
 for(const [collection,id,values]of [['quantityWorks','qw',{objectId:'a',name:'Объём',targetKind:'independent',planQuantity:'1',planUnit:'кг',notes:''}],['quantityFacts','qf',{objectId:'a',workId:'qw',quantity:'0.3',unit:'кг',precision:'day',from:'2026-01-01',to:'2026-01-01',fixed:true,fixedQuantity:'0.3',notes:''}]])data=q.command(data,{operationId:'op_'+id,collection,id,before:null,values},()=> 'hist_'+id).value;
 return S.validate(data);
}
function corrected(data){return q.command(data,{collection:'quantityFacts',id:'qf',operationId:'correct',before:data.quantityFacts[0],values:{quantity:'0.6',fixedQuantity:'0.6',notes:'Исправление'},reason:'Контроль'},()=> 'hist_correct').value;}
module.exports={fixture,corrected};
