const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const q=require('../quantity-journal.js'),{fixture,correct}=require('./schedule-physical-fixture.cjs');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),c=vm.createContext({today:()=> '2026-12-11'});
vm.runInContext(html.slice(html.indexOf('function scheduleScreenDate('),html.indexOf('function scheduleFlatRows(')),c);
function model(data,object='a',engine=q){const before=JSON.stringify(data),rows=c.scheduleScreenRows(data.schedule,object,'2026-12-11'),physical=c.schedulePhysicalRows(data,rows,engine);assert.equal(JSON.stringify(data),before);return {rows,physical,leaf:physical.get(rows.find(r=>r.source.id==='leaf')?.key)};}
for(const [options,progress,fact]of [
 [{},'30%','0.3 кг'],[{noFact:true},'Нет данных','Нет данных'],[{fixed:false},'Нет данных','Нет данных'],[{plan:null},'Нет данных','0.3 кг'],[{plan:'0'},'Нет данных','0.3 кг'],
 [{factUnit:'м'},'Нет данных','Нет данных'],[{quantity:'0',fixedQuantity:'0'},'0%','0 кг'],[{quantity:'1',fixedQuantity:'1'},'100%','1 кг'],[{quantity:'1.3',fixedQuantity:'1.3'},'130%','1.3 кг'],
 [{quantity:'1',fixedQuantity:'0.3'},'30%','0.3 кг'],[{plan:'3',quantity:'1',fixedQuantity:'1'},'100/3 % (точная доля)','1 кг'],[{plan:'1e-400',quantity:'1e-400',fixedQuantity:'1e-400'},'100%',null]
])test('F02 read-only plan/fixed/progress '+JSON.stringify(options),()=>{const data=fixture({...options,single:true}),{leaf,rows}=model(data);assert.equal(leaf.progress,progress);if(fact!==null)assert.equal(leaf.fact,fact);if(progress==='Нет данных')assert.ok(leaf.reason);assert.equal(rows[0].state.title,'В работе');assert.equal(data.schedule[0].progress,12.5);});
test('F02 stable object and stage pair, partial, drafts, parent and independent identities',()=>{const data=fixture(),m=model(data);assert.equal(m.rows.length,4);assert.equal(m.leaf.progress,'30%');const stage=m.rows.find(r=>r.source.id===' legacy:α/1 ');assert.equal(m.physical.get(stage.key).progress,'100/3 % (точная доля)');assert.equal(m.physical.get(m.rows.find(r=>r.context).key).progress,'Нет сводной готовности');assert.equal(m.physical.get(m.rows.find(r=>r.source.title==='Legacy без ID').key).progress,'Нет данных');assert.equal(model(data,'b').physical.values().next().value.progress,'130%');assert.equal(m.rows[0].source.title,stage.source.title);});
test('F02 rename and reordering never substitute matching by title or position',()=>{const data=fixture();data.schedule.reverse();data.schedule.find(r=>r.id==='leaf').title='Renamed';data.schedule.find(r=>r.id==='parent').substeps.reverse();assert.equal(model(data).leaf.progress,'30%');});
test('F02 correction uses current fixed amount and preserves the complete history',()=>{const data=fixture(),before=JSON.stringify(data),next=correct(data,{quantity:'0.6',fixedQuantity:'0.6'});assert.equal(model(next).leaf.progress,'60%');assert.equal(JSON.stringify(data),before);assert.equal(next.quantityFacts.filter(f=>f.id==='qf').length,1);q.protect(data,next);});
for(const mutate of [d=>d.quantityWorks.push({...d.quantityWorks[0],id:'duplicate'}),d=>d.schedule.push({...d.schedule[0]}),d=>d.schedule[1].substeps.push({...d.schedule[1].substeps[0]}),d=>d.quantityFacts[0].objectId='b',d=>d.quantityHistory[0].after.name='forged'])test('F02 uncertain model returns no percentage '+mutate,()=>{const data=fixture();mutate(data);assert.equal(model(data).leaf.progress,'Нет данных');});
test('F02 legacy graph without collections is readable and no collections are created',()=>{const data=fixture();for(const name of q.names)delete data[name];assert.equal(model(data).leaf.progress,'Нет данных');assert.equal(Object.hasOwn(data,'quantityFacts'),false);});
test('F02 unavailable exact aggregate is an explained limitation, never zero',()=>{const m=model(fixture(),'a',{...q,summary(){throw Error('Технический предел точности')}});assert.equal(m.leaf.progress,'Нет данных');assert.match(m.leaf.reason,/предел точности/);assert.equal(m.leaf.workId,'qw');assert.equal(m.leaf.plan,'1 кг');});

// Verify the actual worksheet cells against the approved F02 projection.
c.objName=id=>id;c.TextEncoder=TextEncoder;c.Blob=Blob;
vm.runInContext(html.slice(html.indexOf('const shtXmlEsc'),html.indexOf('function exportScheduleXlsx(')),c);
function sheet(data){
 const raw=JSON.stringify(data);
 const xml=c.physicalSheet(data,data.schedule.filter(r=>r.id==='leaf'),'A','2026-12-11',q);
 assert.equal(JSON.stringify(data),raw);
 assert.ok(!xml.includes('<f>'));
 return xml;
}
for(const [options,want] of [
 [{},'30%'],[{fixed:false},'Нет данных'],[{noFact:true},'Нет данных'],[{plan:null},'Нет данных'],[{plan:'0'},'Нет данных'],[{factUnit:'м'},'Нет данных'],
 [{quantity:'1',fixedQuantity:'0.3'},'30%'],[{fixedQuantity:'0'},'0%'],[{fixedQuantity:'1'},'100%'],[{fixedQuantity:'1.3'},'130%'],
 [{plan:'3',fixedQuantity:'1'},'100/3 % (точная доля)'],[{plan:'1e-400',fixedQuantity:'1e-400'},'100%'],
 [{plan:'123456789012345678901.123456789',fixedQuantity:'123456789012345678901.123456789'},'100%']
])test('F03 exact text and reason '+JSON.stringify(options),()=>{
 const data=fixture({...options,single:true}),xml=sheet(data),m=model(data).leaf;
 assert.equal(m.progress,want);
 for(const [col,value] of Object.entries({D:m.plan,E:m.fact,F:want,G:m.reason})){
  const cell=xml.split('r="'+col+'5"')[1].split('</c>')[0];
  assert.ok(cell.includes('t="inlineStr"')&&cell.includes('>'+value+'</t>'),cell);
 }
});
test('F03 corrected fact with history and literal formula prefixes',()=>{
 const data=correct(fixture(),{quantity:'0.6',fixedQuantity:'0.6'});
 for(const prefix of '=+-@'){
  data.schedule[0].title=prefix+'1+1';
  const xml=sheet(data);assert.ok(xml.includes('>60%</t>')&&xml.includes('>'+prefix+'1+1</t>'));
 }
 assert.equal(data.quantityHistory.at(-1).before.fixedQuantity,'0.3');
});
