// Synthetic regression helper goes through the real file choosers and confirmation.
async function importJson(page,file){
 await page.locator('#importFile').setInputFiles(file);
 await page.waitForFunction(()=>['ready','error'].includes(document.getElementById('backupStatus').dataset.state));
 if(await page.locator('#backupStatus').getAttribute('data-state')==='error')return;
 const raw=await page.evaluate(()=>localStorage.getItem('moiShtab_v03'));
 if(raw!==null){
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'prorabka-source-')),source=path.join(dir,'external-source.json');fs.writeFileSync(source,raw);
  await page.locator('#recoverySourceFile').setInputFiles(source);
  await page.waitForFunction(()=>['first','error'].includes(document.getElementById('recoverySourceStatus').dataset.state));
  await page.locator('#recoverySourceReadback').setInputFiles(source);
  await page.waitForFunction(()=>['verified','error'].includes(document.getElementById('recoverySourceStatus').dataset.state));
 }
 await page.locator('#recoveryImportConfirm').click();
 await page.waitForFunction(()=>['success','error','ready'].includes(document.getElementById('backupStatus').dataset.state)&&!document.getElementById('recoveryImportConfirm').disabled||document.getElementById('backupStatus').dataset.state==='success');
}
module.exports={importJson};
