const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const out=path.resolve(process.env.BROWSER_OUTPUT||'.browser-results');
const start='2026-12-27',end='2026-12-30',date='2026-01-15';
const key='moiShtab_v03';
const data={
 version:3,objects:[{id:'site',name:'Тестовый объект'}],tasks:[],goals:[],
 workers:[{id:'worker',name:'Тестовый рабочий',rate:6000}],
 attendance:[{id:'shift',workerId:'worker',objectId:'site',date,status:'Смена',shifts:1,ratePerShift:6000}],
 payments:[],
 expenses:[{id:'expense',objectId:'site',date,amount:1234.5,category:'Материалы',paymentSource:'accountable',notes:'Тестовый расход'},
  {id:'archive',objectId:'site',date:'2025-10-05',amount:2,category:'Материалы',receipts:[{id:'doc',name:'Синтетический файл',data:'data:application/pdf;base64,JVBERi0xLjQK'}]}],
 warehouse:[{id:'tool',objectId:'site',name:'Тестовый инструмент',baseQty:5,unit:'шт.'}],
 warehouseMovements:[{id:'issue',itemId:'tool',date,kind:'issue',qty:2}],
 works:[{id:'work',date,objectId:'site',photos:['data:image/png;base64,AA==']}],
 financeHistory:[{at:'2026-01-15',collection:'expenses',id:'expense',action:'create',before:'null',after:'{"amount":1234.5}'}],
 schedule:[
  {id:'phase',objectId:'site',title:'Фундамент',start,end,status:'Запланировано',assignee:'Мастер',
   substeps:[
    {id:'a',title:'Армирование',start,end,status:'В работе',notes:'Проверить крепления'},
    {id:'b',title:'Армирование',start:'2026-12-28',end:'2027-01-03',status:'В работе'}
   ]},
  {id:'late',objectId:'site',title:'Земляные работы / разработка котлована и вывоз грунта',start,end,status:'Выполнено',assignee:'Бригадир'},
  {id:'day',objectId:'site',title:'Приёмка арматуры',start:'2026-12-29',end:'2026-12-29',status:'Запланировано'},
  {id:'delay',objectId:'site',title:'Подготовка основания',start:'2027-01-01',end:'2027-01-05',status:'Задержка'},
  {id:'unknown',objectId:'site',title:'Проверка отметок',start:'2027-01-03',end:'2027-01-04'},
  {id:'outside',objectId:'site',title:'Монтаж опалубки',start:'2027-02-01',end:'2027-02-02',status:'Запланировано'}
 ]
};
let server,browser;

(async()=>{
 fs.mkdirSync(out,{recursive:true});
 server=http.createServer((req,res)=>{
  const file=req.url==='/'?'index.html':req.url.slice(1);
  if(!['index.html','storage.js','recovery.js','quantity-journal.js','quantity-ui.js'].includes(file))return res.writeHead(404).end();
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');
  res.end(fs.readFileSync(path.join(root,file)));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
 const context=await browser.newContext({acceptDownloads:true});
 async function seed(ctx,fixture){
  await ctx.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await ctx.addInitScript(({key,fixture})=>{
   localStorage.setItem(key,JSON.stringify(fixture,null,2));
   localStorage.setItem(key+'_before_import','Предимпортная копия');
  },{key,fixture});

 }
 await seed(context,data);
 const page=await context.newPage(),errors=[],dialogs=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('dialog',dialog=>{dialogs.push(dialog.message());return dialog.dismiss()});
 await page.clock.setFixedTime(new Date("2027-01-01T12:00:00Z"));
 await page.goto(origin);
 const snapshot=(target=page)=>target.evaluate(key=>[
  localStorage.getItem(key),localStorage.getItem(key+'_before_import'),JSON.stringify(db),
  persistence.status(),persistence.readSnapshot()
 ],key);
 const before=await snapshot();
 async function download(pageName,button,name,target=page){
  await target.evaluate(pageName=>showPage(pageName),pageName);
  const control=target.locator('#'+button);
  const [file]=await Promise.all([target.waitForEvent('download'),target.viewportSize().width>400?control.click():control.tap()]);
  await file.saveAs(path.join(out,name));
 }
 await page.evaluate(()=>setActiveObject('site'));
 assert.equal(await page.evaluate(()=>activeObjectId),'site');
 await page.locator('#scheduleViewStart').evaluate((el,value)=>el.value=value,start);
 await page.locator('#scheduleViewDays').evaluate(el=>el.value='60');
 await context.setOffline(true);
 await download('schedule','exportScheduleExcel','d01-schedule.xlsx');
 await context.setOffline(false);
 for(const [name,schedule] of [['empty',[]],['mobile',[data.schedule[2]]]]){
  const mobile=await browser.newContext({acceptDownloads:true,viewport:{width:393,height:852},isMobile:true,hasTouch:true});
  await seed(mobile,{...data,schedule});
  const target=await mobile.newPage();
  target.on('pageerror',error=>errors.push(error.message));
  target.on('dialog',dialog=>{dialogs.push(dialog.message());return dialog.dismiss()});
  await target.clock.setFixedTime(new Date('2027-01-01T12:00:00Z'));
  await target.goto(origin);
  await target.evaluate(()=>setActiveObject('site'));
  await target.locator('#scheduleViewStart').evaluate((el,value)=>el.value=value,start);
  const original=await snapshot(target);
  await mobile.setOffline(true);
  await download('schedule','exportScheduleExcel',`vg01-${name}.xlsx`,target);
  assert.deepEqual(await snapshot(target),original);
  await mobile.close();
  console.log(`VG01: ${name} workbook downloaded offline on a mobile viewport: PASS`);
 }
 await page.evaluate(()=>{
  document.getElementById('expenseFrom').value='2026-01-01';
  document.getElementById('expenseTo').value='2026-01-31';
  document.getElementById('advanceMonth').value='2026-01';
 });
 await download('finance','exportExpensesExcel','d01-expenses.xlsx');
 await download('finance','exportMissingExpenses','d01-missing-expenses.xlsx');
 await download('finance','exportAdvanceMissing','d01-advance-missing.xlsx');
 await download('warehouse','exportWarehouseExcel','d01-warehouse.xls');
 await download('timesheet','exportTimesheetExcel','d01-timesheet.xls');
 assert.deepEqual(await snapshot(),before);
 // K01: same assessment date, selected object on screen, all objects in export.
 for(const width of [1440,390,320])for(const [date,want]of [['2026-11-25','Задержка'],['2026-12-05','Задержка'],['2026-12-06','Просрочено']]){
  const ctx=await browser.newContext({acceptDownloads:true,viewport:{width,height:1000}});
  const fixture={...data,objects:[...data.objects,{id:'k01-other',name:'K01 other'}],schedule:[{id:'k01',objectId:'site',title:'K01 future delay',start:'2026-11-01',end:'2026-12-05',status:'Задержка'},{id:'k01-b',objectId:'k01-other',title:'K01 other scope',start:'2026-11-01',end:'2026-12-05',status:'Задержка'}]};
  await seed(ctx,fixture);const target=await ctx.newPage();target.on('pageerror',e=>errors.push(e.message));await target.clock.setFixedTime(new Date(date+'T12:00:00Z'));await target.goto(origin);await target.evaluate(()=>{setActiveObject('site');showPage('schedule')});
  const original=await snapshot(target);assert.equal(await target.locator('.sg-status').first().textContent(),want);assert.equal(await target.getByRole('button',{name:'K01 other scope',exact:true}).count(),0);
  const xml=await target.evaluate(()=>ganttWorkbook(scheduleFlatRows(),ganttDate(today()),ganttDate(today())).sheet2);
  const cached=await target.evaluate(xml=>{const doc=new DOMParser().parseFromString(xml,'application/xml');return doc.querySelector('c[r="J17"] v').textContent},xml);assert.equal(cached,want);
  const name='k01-'+width+'-'+date;const waiting=target.waitForEvent('download');await target.locator('#exportScheduleAll').click();await(await waiting).saveAs(path.join(out,name+'.xlsx'));await target.screenshot({path:path.join(out,name+'.png'),fullPage:true});
  if(width===1440&&date==='2026-11-25'){
   await target.evaluate(()=>document.getElementById('backupDetails').hidden=false);const json=target.waitForEvent('download');await target.locator('#exportBtn').click();await(await json).saveAs(path.join(out,'k01.json'));
   assert.equal(fs.readFileSync(path.join(out,'k01.json'),'utf8'),original[0]);
   await target.evaluate(()=>showPage('timesheet'));const xmlFile=target.waitForEvent('download');await target.locator('#exportTimesheetExcel').click();await(await xmlFile).saveAs(path.join(out,'k01-timesheet.xls'));
  }
  assert.deepEqual(await snapshot(target),original);await ctx.close();console.log('K01 '+width+' '+date+' '+want+' UI/XLSX, scope and source unchanged PASS');
 }
 const {fixture}=require('./schedule-physical-fixture.cjs');
 for(const width of [1440,390,320]){
  const ctx=await browser.newContext({viewport:{width,height:950},isMobile:width<400,hasTouch:width<400});
  const sample=fixture();
  sample.schedule[0].notes='=1+1';
  sample.schedule[1].substeps[1].title='@legacy & <test>';
  await seed(ctx,sample);
  const target=await ctx.newPage();
  target.on('pageerror',e=>errors.push(e.message));
  await target.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));
  await target.goto(origin);
  await target.evaluate(()=>{setActiveObject('a');showPage('works');document.getElementById('quantityJournal').open=true});
  await target.locator('#quantityWorkForm [name=name]').fill('Несохранённая форма');
  await target.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('prorabka.quantity.form.v1:')));
  const state=()=>target.evaluate(()=>JSON.stringify([localStorage,sessionStorage,persistence.readSnapshot(),db]));
  await target.evaluate(()=>showPage('schedule'));
  for(const scope of ['a','b','all']){
   if(scope!=='all')await target.evaluate(id=>{setActiveObject(id);showPage('schedule')},scope);
   const initial=await state();
   const name='f03-'+width+'-'+scope;
   if(scope!=='all'){
    const shown=await target.locator('.sg-row:not(.sg-parent) .sg-progress').allInnerTexts();
    fs.writeFileSync(path.join(out,name+'.json'),JSON.stringify(shown));
    await target.screenshot({path:path.join(out,name+'.png'),fullPage:true});
   }
   assert.equal(await target.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),true);
   await download('schedule',scope==='all'?'exportScheduleAll':'exportScheduleExcel',name+'.xlsx',target);
   assert.equal(await state(),initial);
  }
  const initial=await state();
  await target.evaluate(()=>{URL.createObjectURL=()=>{throw Error('synthetic refusal')}});
  const refused=target.waitForEvent('dialog');let unexpected=false;
  target.on('download',()=>{unexpected=true});
  target.once('dialog',d=>d.dismiss());
  await target.locator('#exportScheduleExcel').click();
  assert.match((await refused).message(),/synthetic refusal/);
  assert.equal(await state(),initial);assert.equal(unexpected,false);
  await ctx.close();console.log('F03 '+width+' selected A/B, all, refusal and snapshots PASS');
 }
 assert.deepEqual(errors,[]);
 assert.deepEqual(dialogs,[]);
 console.log('VG01: desktop XLSX and five export regressions, storage unchanged: PASS');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{
 if(browser)await browser.close();
 if(server)server.close();
});
