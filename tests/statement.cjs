const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const samplePdf=require('./sample.cjs')
const {pathToFileURL}=require('node:url')
const local=file=>path.resolve(__dirname,'..',file)
;(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await b.newPage({viewport:{width:1160,height:940}})
 const errors=[]
 p.on('pageerror',err=>errors.push(err.message))
 p.setDefaultTimeout(6000)
 const assets={'/':'src/app.html','/statement.mjs':'src/statement.mjs','/pdf.min.mjs':'build/pdfjs/build/pdf.min.mjs','/pdf.worker.min.mjs':'build/pdfjs/build/pdf.worker.min.mjs'}
 await p.route('**/*',route=>{
    const url=new URL(route.request().url()),file=assets[url.pathname]
    if(url.origin!=='https://ritm.invalid'||!file)return route.abort()
    return route.fulfill({path:local(file),contentType:url.pathname==='/'?'text/html; charset=utf-8':'text/javascript; charset=utf-8'})
 })
 await p.goto('https://ritm.invalid/')
 const click=sel=>p.locator(sel).first().click()
 const db=()=>p.evaluate(()=>JSON.parse(localStorage.ritm))
 const load=async(args={})=>{
    const picker=p.waitForEvent('filechooser')
    await click('[data-import]')
    await (await picker).setFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from(samplePdf(args))})
    await p.waitForFunction(()=>document.querySelector('.bank-preview')||document.querySelector('dialog h2')?.textContent==='Импорт остановлен')
 }
 const checkSize=async label=>{
    for(const [width,height] of [[650,500],[850,670],[1160,940]]){
       await p.setViewportSize({width,height})
       assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
          [...document.querySelectorAll('dialog[open],.bank-list')].every(el=>el.scrollWidth<=el.clientWidth+1)))
       if(process.env.RITM_PREVIEW)await p.screenshot({path:local('build/'+label+'-'+width+'.png')})
    }
 }
 const original={version:1,opening:1000,entries:[{id:1,amount:300,date:'2026-01-02T10:00',category:'Преподавание',note:''}],plans:{},templates:[]}
 await p.evaluate(s=>localStorage.ritm=JSON.stringify(s),original)
 await p.reload();await click('[data-go=accounts]')
 await load({closing:'103,00'})
 assert.match(await p.locator('dialog').innerText(),/не совпадает/)
 await click('dialog [data-close]');assert.deepEqual(await db(),original)
 await load()
 assert.equal(await p.locator('.bank-row').count(),3,await p.locator('dialog').innerText())
 await checkSize('statement')
 await p.keyboard.press('Escape');assert.deepEqual(await db(),original)
 await load({name:'<img src=x>'})
 assert.equal(await p.locator('.bank-list img').count(),0)
 await click('[data-apply]')
 const stored=await db(),w=stored.wallets[1]
 assert.equal(stored.entries.length,4)
 assert.deepEqual(stored.entries[0],original.entries[0])
 assert.equal(stored.entries[1].category,'Продукты и питание')
 assert.equal(stored.entries[2].bank.posted,'2026-01-02')
 assert.equal(stored.entries[3].category,'Другой доход')
 assert.equal(stored.wallets[1].opening,10000)
 assert.equal(stored.entries.slice(1).reduce((n,t)=>n+t.amount,10000),10200)
 assert(!JSON.stringify(stored).includes('0'.repeat(18)+'01'))
 assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.ritmBeforeImport)),original)
 await checkSize('imported')
 await p.reload();await click('[data-go=accounts]');await load()
 assert.equal(await p.locator('[data-apply]').count(),0)
 assert.match(await p.locator('dialog').innerText(),/уже в журнале/)
 await click('dialog [data-close]');assert.deepEqual(await db(),stored)
 const manual=structuredClone(stored)
 manual.entries[1].automatic=true
 manual.entries[1].verified=false
 manual.entries[1].slot='2026-01/test'
 delete manual.entries[1].bank
 await p.evaluate(s=>localStorage.ritm=JSON.stringify(s),manual)
 await p.reload();await click('nav [data-go=journal]');await load()
 assert.equal(await p.locator('[data-match]').count(),1)
 await p.selectOption('[data-match]','0');await click('[data-apply]')
 assert.equal((await db()).entries.length,4);assert((await db()).entries[1].verified)
 const mod=await import(pathToFileURL(local('src/statement.mjs')))
 const row=stored.entries[1].bank
 const nextRow={...row,amount:-100,posted:'2026-01-04',date:'2026-01-04T10:00',balance:10100}
 const overlap=mod.reconcile({key:w.sber.key,from:'2026-01-03',to:'2026-01-04',opening:9900,income:300,expense:100,closing:10100,
    rows:[stored.entries[3].bank,nextRow]})
 const plan=mod.prepareImport(stored,overlap)
 assert.equal(plan.additions.length,1);assert.equal(plan.shift,0)
 const extended=mod.applyImport(stored,plan,'other',50)
 assert.equal(extended.wallets[1].sber.closing,10100)
 assert.equal(extended.entries.length,5)
 assert.throws(()=>mod.prepareImport(stored,{...overlap,closing:10099}),/не сходятся/)
 const earlier=mod.reconcile({key:w.sber.key,from:'2025-12-31',to:'2025-12-31',opening:9000,income:1000,expense:0,closing:10000,
    rows:[{...row,amount:1000,posted:'2025-12-31',date:'2025-12-31T12:00',balance:10000}]})
 const before=mod.applyImport(stored,mod.prepareImport(stored,earlier),'other',60)
 assert.equal(before.wallets[1].opening,9000)
 assert.equal(before.entries.slice(1).reduce((n,t)=>n+t.amount,9000),10200)
 assert.equal(mod.prepareImport(before,earlier).additions.length,0)
 assert.throws(()=>mod.prepareImport(stored,{...overlap,from:'2026-01-07',to:'2026-01-07'}),/пропуск/)
 assert.deepEqual(errors,[])
 console.log('OK: PDF, balances, overlap, cancellation, backup, account separation, duplicates, matching, layouts')
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
