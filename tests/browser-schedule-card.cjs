const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {fixture}=require('./schedule-physical-fixture.cjs');
const root=path.join(__dirname,'..'),out=path.resolve(process.env.BROWSER_OUTPUT||'.browser-results'),key='moiShtab_v03';
const baselineRef=process.env.F02_CARD_BASELINE==='1'?'52d919ed4b2138e99693937b073a117834db1757':null;
const index=baselineRef?require('node:child_process').execFileSync('git',['show',baselineRef+':index.html'],{cwd:root}):fs.readFileSync(path.join(root,'index.html'));
const source={baselineRef,sha256:require('node:crypto').createHash('sha256').update(index).digest('hex')};
const cases=[
 {name:'fixed',options:{},progress:'30%',fact:'0.3 кг'},
 {name:'ratio',options:{plan:'3',quantity:'1',fixedQuantity:'1'},progress:'100/3 % (точная доля)',fact:'1 кг'},
 {name:'missing',options:{noFact:true},progress:'Нет данных',fact:'Нет данных'},
 {name:'long-number',options:{plan:'123456789012345678901234567890.123456789',quantity:'123456789012345678901234567890.123456789',fixedQuantity:'123456789012345678901234567890.123456789'},progress:'100%',fact:'123456789012345678901234567890.123456789 кг'},
 {name:'audit-title',title:'Очень длинное название строительной работы — '+'монтажинженерныхсистем'.repeat(3),options:{},progress:'30%',fact:'0.3 кг'},
 {name:'unbroken-title',title:'монтажинженерныхсистем'.repeat(6),options:{},progress:'30%',fact:'0.3 кг'},
 {name:'spaced-title',title:'Монтаж инженерных систем и строительных конструкций '.repeat(4).trim(),options:{},progress:'30%',fact:'0.3 кг'}
];
let server,browser;const results=[],failures=[];
const snapshot=p=>p.evaluate(()=>({local:Object.fromEntries(Object.keys(localStorage).sort().map(k=>[k,localStorage.getItem(k)])),session:Object.fromEntries(Object.keys(sessionStorage).sort().map(k=>[k,sessionStorage.getItem(k)])),confirmed:persistence.readSnapshot(),memory:JSON.stringify(db)}));
const viewport=p=>p.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,innerWidth,visualWidth:visualViewport.width,visualHeight:visualViewport.height,offsetLeft:visualViewport.offsetLeft,offsetTop:visualViewport.offsetTop,scale:visualViewport.scale}));
const fits=(r,v)=>r.left>=v.offsetLeft-1&&r.right<=v.offsetLeft+v.visualWidth+1&&r.top>=v.offsetTop-1&&r.bottom<=v.offsetTop+v.visualHeight+1;
(async()=>{
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'f02-card-source.json'),JSON.stringify(source,null,2));server=http.createServer((req,res)=>{const file=req.url==='/'?'index.html':req.url.slice(1);if(!['index.html','storage.js','quantity-journal.js','quantity-ui.js','recovery.js'].includes(file))return res.writeHead(404).end();res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':'text/html; charset=utf-8');res.end(file==='index.html'?index:fs.readFileSync(path.join(root,file)))});await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
 for(const width of [320,390,1440])for(const entry of cases){
  const data=fixture({...entry.options,single:true});if(entry.title)data.schedule[0].title=entry.title;
  const context=await browser.newContext({viewport:{width,height:1000},isMobile:width<=390,hasTouch:width<=390});await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await context.addInitScript(({data,key})=>{if(location.protocol==='http:'&&localStorage.getItem(key)===null){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem(key+'_before_import','untouched synthetic backup')}},{data,key});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  try{
   await p.clock.setFixedTime(new Date('2026-12-11T12:00:00Z'));await p.goto(origin);await p.evaluate(()=>{setActiveObject('a');showPage('schedule')});const before=await snapshot(p),pageBefore=await viewport(p);
   const sources=await p.evaluate(()=>[...document.querySelectorAll('#page-schedule *')].filter(e=>!e.closest('.sg-calendar')&&e.getBoundingClientRect().right>document.documentElement.clientWidth+1).slice(-20).map(e=>({tag:e.tagName,id:e.id,class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})));
   await p.screenshot({path:path.join(out,'graph-'+width+'-'+entry.name+'.png')});
   await p.locator('.sg-work-button').filter({hasText:data.schedule[0].title}).first().focus();await p.keyboard.press('Enter');
   const fields=p.locator('#scheduleWorkBody');assert.equal(await fields.locator('dt').filter({hasText:'Зафиксированный объём'}).locator('xpath=following-sibling::dd[1]').innerText(),entry.fact);assert.equal(await fields.locator('dt').filter({hasText:'Физическая готовность'}).locator('xpath=following-sibling::dd[1]').innerText(),entry.progress);
   const geometry=await p.evaluate(()=>{
    const bounds=el=>{const range=document.createRange();range.selectNodeContents(el);return [...range.getClientRects()].filter(r=>r.width>0&&r.height>0).map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}))};
    const pairs=[...document.querySelectorAll('#scheduleWorkBody dt')].map(dt=>{const dd=dt.nextElementSibling,a=dt.getBoundingClientRect(),b=dd.getBoundingClientRect(),label=bounds(dt),value=bounds(dd);return {label:dt.textContent,labelOverflow:Math.max(0,...label.map(r=>r.right-a.right),...label.map(r=>a.left-r.left)),valueOverflow:Math.max(0,...value.map(r=>r.right-b.right),...value.map(r=>b.left-r.left)),gap:Math.min(...value.map(r=>r.left))-Math.max(...label.map(r=>r.right))}});
    const dialog=document.getElementById('scheduleWorkDialog'),body=document.getElementById('scheduleWorkBody'),title=document.getElementById('scheduleWorkTitle');const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};return {pairs,dialog:rect(dialog),title:rect(title),titleLines:bounds(title),titleText:title.textContent,titleOverflow:title.scrollWidth-title.clientWidth,titleVerticalOverflow:title.scrollHeight-title.clientHeight,dialogOverflow:dialog.scrollWidth-dialog.clientWidth,bodyOverflow:body.scrollWidth-body.clientWidth};
   });
   const pageOpen=await viewport(p);await p.screenshot({path:path.join(out,'card-'+width+'-'+entry.name+'.png')});
   const bad=geometry.pairs.filter(v=>v.labelOverflow>0.5||v.valueOverflow>0.5||v.gap<8);
   const pageFits=v=>v.scrollWidth<=v.clientWidth+1&&Math.abs(v.clientWidth-width)<=1&&Math.abs(v.visualWidth-width)<=1&&Math.abs(v.scale-1)<=0.01;
   const titleFits=geometry.titleText===data.schedule[0].title&&geometry.titleOverflow<=1&&geometry.titleVerticalOverflow<=1&&geometry.titleLines.length>0&&geometry.titleLines.every(r=>r.left>=geometry.title.left-0.5&&r.right<=geometry.title.right+0.5);
   const passed=!bad.length&&pageFits(pageBefore)&&pageFits(pageOpen)&&fits(geometry.dialog,pageOpen)&&titleFits&&geometry.dialogOverflow<=1&&geometry.bodyOverflow<=1;
   results.push({width,case:entry.name,passed,pageBefore,pageOpen,sources,...geometry});if(!passed)failures.push({width,case:entry.name,bad,pageBefore,pageOpen,dialog:geometry.dialog,titleFits});
   assert.deepEqual(await snapshot(p),before);
   if(passed){
    // Real pointer actions: close, reopen the full title, scroll to the final control and edit without saving.
    await p.locator('#scheduleWorkClose').click();await p.locator('.sg-work-button').filter({hasText:data.schedule[0].title}).first().evaluate(e=>e.scrollIntoView({block:'center'}));await p.locator('.sg-work-button').filter({hasText:data.schedule[0].title}).first().click();
    await p.locator('#scheduleWorkEdit').scrollIntoViewIfNeeded();const control=await p.locator('#scheduleWorkEdit').boundingBox(),visible=await viewport(p);assert.ok(fits({left:control.x,right:control.x+control.width,top:control.y,bottom:control.y+control.height},visible));
    await p.screenshot({path:path.join(out,'card-'+width+'-'+entry.name+'-bottom.png')});await p.locator('#scheduleWorkEdit').click();assert.equal(await p.locator('#scheduleForm [name=title]').inputValue(),data.schedule[0].title);
   }else await p.keyboard.press('Escape');
   assert.equal(await p.locator('#scheduleWorkDialog').isVisible(),false);assert.deepEqual(await snapshot(p),before);assert.ok(pageFits(await viewport(p))||!passed);assert.deepEqual(errors,[]);
   console.log('F02 R02 card '+width+' '+entry.name+' '+(passed?'PASS':'FAIL')+' '+JSON.stringify({pageBefore,pageOpen,dialog:geometry.dialog,label:geometry.pairs.find(v=>v.label==='Зафиксированный объём')}));
  }finally{await context.close()}
 }
 assert.deepEqual(failures,[],'Document must fit clientWidth/visualViewport before and after opening; full dialog, title and controls must remain accessible; preserve R01 label gap');console.log('F02 R02 card geometry and pointer controls: 21/21 PASS');
})().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{fs.writeFileSync(path.join(out,'f02-card-geometry.json'),JSON.stringify(results,null,2));await browser?.close();await new Promise(r=>server?server.close(r):r())});
