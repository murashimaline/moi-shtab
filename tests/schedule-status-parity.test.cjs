const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),c=vm.createContext({today:()=> '2026-11-25',TextEncoder,Blob});
vm.runInContext(html.slice(html.indexOf('function scheduleScreenDate('),html.indexOf('function scheduleFlatRows()')),c);
vm.runInContext(html.slice(html.indexOf('const shtXmlEsc'),html.indexOf('function exportScheduleXlsx()')),c);
const unescape=s=>s.replaceAll('&quot;','"').replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>');
const cell=(xml,ref)=>xml.match(new RegExp('<c r="'+ref+'"[^>]*?(?:/>|>[\\s\\S]*?</c>)'))?.[0]||'';
for(const [date,start,end,status,want]of [
 ['2026-11-25','2026-11-01','2026-12-05','Задержка','Задержка'],['2026-12-05','2026-11-01','2026-12-05','Задержка','Задержка'],['2026-12-06','2026-11-01','2026-12-05','Задержка','Просрочено'],
 ['2027-01-01','2026-12-01','2026-12-31','В работе','Просрочено'],['2024-02-29','2024-02-01','2024-02-29','Задержка','Задержка'],['2024-03-01','2024-02-01','2024-02-29','Задержка','Просрочено'],
 ['2026-12-06','','','Задержка','Задержка'],['2026-12-06','2026-02-30','2026-12-05','В работе','В работе'],['2026-12-06','2026-12-07','2026-12-05','Задержка','Задержка'],
 ['2026-12-06','2026-11-01','2026-12-05','Выполнено','Выполнено'],['2026-12-06','2026-11-01','2026-12-05','Unknown','Нет данных'],['2026-12-06','2026-12-01','2026-12-06','Запланировано','Запланировано']
])test('K01 UI/XLSX cached status '+JSON.stringify([date,start,end,status]),()=>{
 const record={title:'Synthetic',start,end,status},ui=c.scheduleGetState(record,date),book=c.ganttWorkbook([record],c.ganttDate(date),c.ganttDate(date));
 assert.equal((book.sheet2.match(/Расхождения «Выполнено» и готовность/g)||[]).length,1);assert.equal(ui.title,want);assert.equal(unescape(cell(book.sheet2,'J17').match(/<v>(.*?)<\/v>/s)[1]),want);
 const source=cell(book.sheet2,'H17');assert.ok(source.includes(status));assert.ok(!cell(book.sheet2,'F17').includes('<v>'));assert.ok(!cell(book.sheet2,'G17').includes('<v>'));assert.ok(!cell(book.sheet2,'I17').includes('<v>'));
 if(want==='Задержка'&&ui.valid)assert.equal(unescape(cell(book.sheet2,'K17').match(/<v>(.*?)<\/v>/s)[1]),'Отмечена задержка');
 if(want==='Просрочено')assert.ok(cell(book.sheet2,'K17').includes('Просрочено +1 дн.'));
 assert.ok(book.sheet2.includes('Задержка'));assert.ok(cell(book.sheet2,'J17').includes('AND(OR(H17=&quot;Задержка&quot;'));
});
