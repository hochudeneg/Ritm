const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const local=file=>path.resolve(__dirname,'..',file)
;(async()=>{
 const {organize,prepareImport,applyImport}=await import(pathToFileURL(local('src/statement.mjs')))
 const test=[
   ['2027-01-02',-58000,'Пятёрочка 42','Супермаркеты'],
   ['2027-01-03',-4000,'Магнит','Супермаркеты'],
   ['2027-01-04',25000,'Пятёрочка 42','Возврат, отмена операции'],
   ['2027-01-05',-72000,'KARTA-VKLAD','Прочие операции'],
   ['2027-01-06',14000,'SBERBANK ONL@IN VKLAD-KARTA','Прочие операции'],
   ['2027-01-07',450000,'Перевод от отправителя','Перевод СБП'],
   ['2027-01-08',-12345,'SBSCR_Пример','Прочие операции'],
   ['2026-12-30',-40000,'Магнит','Супермаркеты']
 ]
 const entries=test.map(([day,amount,note,label],i)=>({id:i+10,date:day+'T12:15',amount,note,
    category:amount>0?'Другой доход':'Другое',wallet:'bank',bank:{key:'test',date:day+'T12:15',posted:day,code:'000000',amount,
       balance:100,ref:String(i),label,description:note+'. Операция по карте ****0000'}}))
 organize(entries)
 assert.equal(entries[0].category,'Продукты и питание')
 assert.equal(entries[2].category,'Продукты и питание')
 assert.equal(entries[2].flow,'refund')
 assert.equal(entries.filter(t=>t.flow==='own').length,2)
 assert.equal(entries[6].category,'Подписки')
 assert.equal(entries[5].merchant,undefined)
 const b=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await b.newPage({viewport:{width:1160,height:900}})
 const errors=[]
 p.on('pageerror',err=>errors.push(err.message))
 p.setDefaultTimeout(4000)
 await p.clock.install({time:new Date('2027-01-20T13:00:00')})
 await p.goto(pathToFileURL(local('src/app.html')).href)
 const original={version:1,opening:0,entries,templates:[],plans:{},wallets:[{id:'main',name:'Основной счёт',kind:'Карта'},
    {id:'bank',name:'Сбер',opening:200000,kind:'Банковский счёт'}]}
 await p.evaluate(s=>localStorage.ritm=JSON.stringify(s),original)
 await p.reload()
 const click=sel=>p.locator(sel).first().click()
 const go=k=>click('nav [data-go='+k+']')
 const db=()=>p.evaluate(()=>JSON.parse(localStorage.ritm))
 const set=(k,v)=>p.selectOption('[data-filter='+k+']',v)
 const fill=(k,v)=>p.fill('[data-filter='+k+']',v)
 const rows=()=>p.locator('.entry').count()
 const cash=async sel=>(await p.locator(sel).first().innerText()).replace(/\s/g,'')
 const checkTotals=async(i,e)=>{assert.equal(await cash(i),'4500₽');assert.equal(await cash(e),'493,45₽')}
 const bal=await cash('[data-new=opening]')
 await go('analytics');await checkTotals('[data-total=income]','[data-total=expense]')
 assert.equal(await cash('[data-total=net]'),'4006,55₽')
 await go('calendar');await checkTotals('[data-month-in]','[data-month-out]')
 await go('budget');assert.match(await cash('[data-spent="0"]'),/Потрачено370₽/)
 await go('journal');await checkTotals('[data-income]','[data-expense]')
 await set('type','own');assert.equal(await rows(),2);assert.equal(await cash('[data-income]'),'0₽')
 await set('type','refund');assert.equal(await rows(),1);assert.equal(await cash('[data-expense]'),'−250₽')
 await click('.entry');await p.selectOption('[name=flow]','');await click('button[type=submit]')
 assert.equal(await rows(),0);await set('type','income');assert.equal(await rows(),2)
 await click('[data-id="12"]');await p.selectOption('[name=flow]','refund')
 await p.selectOption('dialog [name=category]','Продукты и питание');await click('button[type=submit]')
 await click('[data-clear-filters]');await fill('q','отправител');assert.equal(await rows(),1)
 await fill('q','пятерочка');assert.equal(await rows(),2)
 await click('[data-clear-filters]');await set('cat','Продукты и питание');assert.equal(await rows(),3)
 await click('[data-more]');await fill('min','41,10');await fill('max','580');assert.equal(await rows(),2)
 await fill('max','10');assert.equal(await rows(),0);assert(await p.locator('[role=alert]').count())
 await fill('max','600');await fill('from','2027-01-03');await fill('to','2027-01-04');assert.equal(await rows(),1)
 await set('wallet','main');assert.equal(await rows(),0)
 await click('[data-clear-filters]');await set('scope','all');assert.equal(await rows(),8)
 await click('[data-selecting]')
 for(const [width,height] of [[650,640],[850,770],[1160,900]]){
    await p.setViewportSize({width,height})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if(process.env.RITM_PREVIEW)await p.screenshot({path:local('build/journal-'+width+'.png'),fullPage:true})
 }
 await fill('q','магнит')
 await click('[data-all]');await click('[data-batch]')
 await p.selectOption('dialog [name=batch]','category')
 await p.selectOption('dialog [name=category]','Подарки')
 await click('dialog [name=learn]');await click('dialog [type=submit]')
 const updated=await db()
 assert.equal(updated.entries.filter(t=>t.category==='Подарки').length,2)
 assert.deepEqual(updated.rules,[{key:'Магнит',category:'Подарки'}])
 assert.equal(await cash('[data-new=opening]'),bal)
 const statement={key:'other',from:'2027-01-10',to:'2027-01-10',opening:4000,closing:0,
    rows:[{...entries[1].bank,description:'МАГНИТ RUS. Операция по карте ****0000'}]}
 const plan=prepareImport(updated,statement)
 assert.equal(plan.additions[0].category,'Подарки')
 assert.equal(applyImport(updated,plan,'other',99).entries.at(-1).merchant,'Магнит')
 await click('.entry');await p.selectOption('dialog [name=category]','Здоровье и быт');await click('dialog [type=submit]')
 assert.equal((await db()).rules[0].category,'Здоровье и быт')
 await click('[data-rules]');await click('[data-forget]');await click('dialog [data-close]')
 assert.equal((await db()).rules.length,0)
 await click('[data-clear-filters]');await set('type','own')
 await click('[data-selecting]');await click('[data-all]');await click('[data-batch]')
 await p.selectOption('dialog [name=batch]','ordinary');await click('dialog [type=submit]')
 assert.equal(await rows(),0)
 assert.equal(await cash('[data-new=opening]'),bal)
 assert.deepEqual(errors,[])
 console.log('OK: own transfers, refunds, merchant rules, report totals, search, filters, multi-edit and layouts')
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
