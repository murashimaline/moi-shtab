const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {fixture}=require('./schedule-physical-fixture.cjs');
const root=path.join(__dirname,'..'),out=path.resolve(process.env.BROWSER_OUTPUT||'.browser-results'),key='moiShtab_v03';
const cases=[
 {name:'fixed',options:{},progress:'30%',fact:'0.3 кг'},
 {name:'ratio',options:{plan:'3',quantity:'1',fixedQuantity:'1'},progress:'100/3 % (точная доля)',fact:'1 кг'},
 {name:'missing',options:{noFact:true},progress:'Нет данных',fact:'Нет данных'},
 {name:'long',options:{plan:'123456789012345678901234567890.123456789',quantity:'123456789012345678901234567890.123456789',fixedQuantity:'123456789012345678901234567890.123456789'},progress:'100%',fact:'123456789012345678901234567890.123456789 кг'}
];
let server,browser;const results=[],failures=[];
const snapshot=p=>p.evaluate(()=>({local:Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])),session:Object.fromEntries(Object.keys(sessionStorage).sort().map(k=>[k,sessionStorage.getItem(k)])),confirmed:persistence.readSnapshot(),memory:JSON.stringify(db)}));
(async()=>{
 fs.mkdirSync(out,{recursive:true});server=http.createServer((req,res)=>{const file=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','storage.js','quantity-journal.js','quantity-ui.js','recovery.js'].includes(file))return res.writeHead(404).end();res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(fs.readFileSync(path.join(root,file)))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
 for(const width of [320,390,1440])for(const entry of cases){
  const data=fixture({...entry.options,single:true});if(entry.name==='long')data.schedule[0].title='Очень длинное название строительной работы — '+ 'монтажинженерныхсистем'.repeat(3);
  const context=await browser.newContext({viewport:{width,height:1000},isMobile:width<=390,hasTouch:width<=390});await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await context.addInitScript(({data,key})=>{if(location.protocol==='http:'&&localStorage.getItem(key)===null){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem(key+'_before_import','untouched synthetic backup')}},{data,key});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));await p.goto(origin);await p.evaluate(()=>{setActiveObject('a');showPage('schedule')});const before=await snapshot(p);
   await p.locator('.sg-work-button').filter({hasText:data.schedule[0].title}).first().focus();await p.keyboard.press('Enter');
   const fields=p.locator('#scheduleWorkBody');assert.equal(await fields.locator('dt').filter({hasText:'Зафиксированный объём'}).locator('xpath=following-sibling::dd[1]').innerText(),entry.fact);assert.equal(await fields.locator('dt').filter({hasText:'Физическая готовность'}).locator('xpath=following-sibling::dd[1]').innerText(),entry.progress);
   const geometry=await p.evaluate(()=>{
    const bounds=el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}))};
    const pairs=[...document.querySelectorAll('#scheduleWorkBody dt')].map(dt=>{const dd=dt.nextElementSibling,a=dt.getBoundingClientRect(),b=dd.getBoundingClientRect(),label=bounds(dt),value=bounds(dd);return {label:dt.textContent,labelOverflow:Math.max(0,...label.map(r=>r.right-a.right),...label.map(r=>a.left-r.left)),valueOverflow:Math.max(0,...value.map(r=>r.right-b.right),...value.map(r=>b.left-r.left)),gap:Math.min(...value.map(r=>r.left))-Math.max(...label.map(r=>r.right))}});
    const dialog=document.getElementById('scheduleWorkDialog'),body=document.getElementById('scheduleWorkBody');return {pairs,pageOverflow:document.documentElement.scrollWidth-innerWidth,dialogOverflow:dialog.scrollWidth-dialog.clientWidth,bodyOverflow:body.scrollWidth-body.clientWidth};
   });
   await p.locator('#scheduleWorkDialog').screenshot({path:path.join(out,'card-'+width+'-'+entry.name+'.png')});
   const bad=geometry.pairs.filter(v=>v.labelOverflow>0.5||v.valueOverflow>0.5||v.gap<8);const passed=!bad.length&&geometry.pageOverflow<=1&&geometry.dialogOverflow<=1&&geometry.bodyOverflow<=1;
   results.push({width,case:entry.name,passed,...geometry});if(!passed)failures.push({width,case:entry.name,bad,pageOverflow:geometry.pageOverflow,dialogOverflow:geometry.dialogOverflow,bodyOverflow:geometry.bodyOverflow});
   assert.deepEqual(await snapshot(p),before);await p.keyboard.press('Escape');assert.equal(await p.locator('#scheduleWorkDialog').isVisible(),false);assert.deepEqual(await snapshot(p),before);assert.deepEqual(errors,[]);
   console.log('F02 R01 card '+width+' '+entry.name+' '+(passed?'PASS':'FAIL')+' '+JSON.stringify(geometry.pairs.find(v=>v.label==='Зафиксированный объём')));
  }finally{await context.close()}
 }
 assert.deepEqual(failures,[],'Card labels/values must remain inside their columns with at least 8px visible separation and no horizontal overflow');console.log('F02 R01 card geometry: 12/12 PASS');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{fs.writeFileSync(path.join(out,'f02-card-geometry.json'),JSON.stringify(results,null,2));await browser?.close();await new Promise(r=>server?server.close(r):r())});
