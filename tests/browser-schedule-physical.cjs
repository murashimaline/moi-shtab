const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {fixture}=require('./schedule-physical-fixture.cjs');
const root=path.join(__dirname,'..'),out=path.resolve(process.env.BROWSER_OUTPUT||'.browser-results'),key='moiShtab_v03';
let server,browser;const results=[];
const snapshot=p=>p.evaluate(()=>({local:Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])),drafts:Object.fromEntries(Object.keys(sessionStorage).filter(k=>k.startsWith('prorabka.quantity.form.v1:')).sort().map(k=>[k,sessionStorage.getItem(k)])),confirmed:persistence.readSnapshot(),memory:JSON.stringify(db)}));
const row=(p,title)=>p.locator('.sg-row').filter({has:p.getByRole('button',{name:title,exact:true})});
(async()=>{
 fs.mkdirSync(out,{recursive:true});server=http.createServer((req,res)=>{const file=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','storage.js','quantity-journal.js','quantity-ui.js','recovery.js'].includes(file))return res.writeHead(404).end();res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,file)))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
 for(const width of [1440,390,320]){
  const context=await browser.newContext({viewport:{width,height:1000},isMobile:width<=390,hasTouch:width<=390,acceptDownloads:true});await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await context.addInitScript(({data,key})=>{if(localStorage.getItem(key)===null){const raw=JSON.stringify(data,null,2);localStorage.setItem(key,raw);localStorage.setItem(key+'_before_import','untouched legacy backup');const name=key+'_recovery_v1_f02_seed';localStorage.setItem(name,JSON.stringify({format:'prorabka-local-recovery-v1',key:name,createdAt:'2026-12-01T00:00:00.000Z',codeUnits:raw.length,raw}));}},{data:fixture(),key});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('dialog',d=>d.accept());await p.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));await p.goto(origin);
  try{
   await p.evaluate(()=>{setActiveObject('a');showPage('works');document.getElementById('quantityJournal').open=true});await p.locator('#quantityWorkForm [name=name]').fill('Несохранённый черновик прораба');await p.waitForFunction(()=>Object.keys(sessionStorage).some(k=>k.startsWith('prorabka.quantity.form.v1:')));
   const before=await snapshot(p);await p.evaluate(()=>showPage('schedule'));
   assert.equal(await p.locator('.sg-row').count(),4);assert.match(await row(p,'Монтаж').first().locator('.sg-progress').innerText(),/^30%\s+План: 1 кг\s+Зафиксировано: 0.3 кг/);
   assert.match(await row(p,'Монтаж').nth(1).locator('.sg-progress').innerText(),/^100\/3 % \(точная доля\)/);assert.equal(await row(p,'Этап со стадиями').locator('.sg-progress').innerText(),'Нет сводной готовности');
   assert.equal(await row(p,'Legacy без ID').locator('.sg-progress').innerText(),'Нет данных');assert.equal(await p.getByRole('button',{name:'Не создавать строку графика',exact:true}).count(),0);
   assert.equal(await p.locator('.sg-fact .sg-no-fact').count(),4);assert.equal(await p.locator('.sg-fact .sg-plan-bar, .sg-progress progress, .sg-progress .meter').count(),0);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   await row(p,'Монтаж').first().getByRole('button').click();const detail=await p.locator('#scheduleWorkBody').innerText();assert.match(detail,/Физическая готовность\s+30%/);assert.match(detail,/Зафиксированный объём\s+0.3 кг/);assert.match(detail,/Историческое поле готовности.*\s+12.5/);assert.match(detail,/не интерпретируется как процент/);assert.match(detail,/Факт с\s+Нет данных/);await p.locator('#scheduleWorkClose').click();
   await row(p,'Legacy без ID').getByRole('button').click();assert.match(await p.locator('#scheduleWorkBody').innerText(),/Нет однозначного постоянного ID/);await p.locator('#scheduleWorkClose').click();
   await p.locator('#scheduleSearch').fill('Монтаж');await p.locator('#scheduleSort').selectOption('title');await p.locator('#scheduleSearch').fill('');await p.locator('#scheduleStatus').selectOption('delayed');await p.locator('#scheduleStatus').selectOption('');
   await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(out,'f02-'+width+'.png'),fullPage:true});assert.deepEqual(await snapshot(p),before);
   await p.evaluate(()=>{setActiveObject('b');showPage('schedule')});assert.equal(await p.locator('.sg-row').count(),1);assert.match(await p.locator('.sg-progress').innerText(),/^130%/);assert.equal(await p.locator('.sg-status').first().textContent(),'В работе');assert.deepEqual(await snapshot(p),before);
   await p.evaluate(()=>{setActiveObject('a');showPage('works');document.getElementById('quantityJournal').open=true});assert.equal(await p.locator('#quantityWorkForm [name=name]').inputValue(),'Несохранённый черновик прораба');
   await p.locator('#quantityList article').filter({has:p.getByRole('heading',{name:'Количество листа · Объект А',exact:true})}).getByRole('button',{name:'Изменить объём / дату',exact:true}).first().click();
   await p.locator('#quantityFactForm [name=quantity]').fill('0.6');await p.locator('#quantityFactForm [name=fixedQuantity]').fill('0.6');await p.locator('#quantityFactForm [data-intent=fix]').click();await p.waitForFunction(()=>db.quantityFacts.find(f=>f.id==='qf').fixedQuantity==='0.6');
   const corrected=await snapshot(p);assert.equal(corrected.confirmed.quantityFacts.filter(f=>f.id==='qf').length,1);assert.equal(corrected.confirmed.quantityHistory.at(-1).before.fixedQuantity,'0.3');assert.deepEqual(corrected.confirmed.schedule,before.confirmed.schedule);assert.deepEqual(corrected.confirmed.works,before.confirmed.works);
   await p.evaluate(()=>showPage('schedule'));assert.match(await row(p,'Монтаж').first().locator('.sg-progress').innerText(),/^60%/);assert.deepEqual(await snapshot(p),corrected);
   await p.reload();await p.evaluate(()=>{setActiveObject('a');showPage('schedule')});assert.match(await row(p,'Монтаж').first().locator('.sg-progress').innerText(),/^60%/);assert.deepEqual(await snapshot(p),corrected);
   assert.deepEqual(errors,[]);results.push({width,passed:true,userAgent:await p.evaluate(()=>navigator.userAgent)});console.log('F02 '+width+' physical quantities, exact ratios, IDs, context, correction, readonly snapshots and reload PASS');
  }finally{await context.close();}
 }
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{fs.writeFileSync(path.join(out,'f02-results.json'),JSON.stringify(results,null,2));await browser?.close();await new Promise(r=>server?server.close(r):r())});
