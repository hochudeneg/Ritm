const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await b.newPage({viewport:{width:1160,height:940},timezoneId:'Europe/Moscow'})
 const errors=[]
 p.on('pageerror',err=>errors.push(err.message))
 p.setDefaultTimeout(3000)
 await p.clock.install({time:new Date('2027-01-19T13:00:00+03:00')})
 await p.goto(pathToFileURL(path.resolve(__dirname,'../src/app.html')).href)
 const click=x=>p.locator(x).first().click()
 const field=(k,v)=>p.fill('[name="'+k+'"]',v)
 const get=async sel=>(await p.locator(sel).first().innerText()).replace(/\s/g,'')
 const db=()=>p.evaluate(()=>JSON.parse(localStorage.ritm))
 const set=(k,v)=>p.locator('[data-key="'+k+'"]').fill(v)
 const save=()=>click('button[type=submit]')

 const open=()=>click('nav [data-go=assistant]')
 await open()
 assert.match(await get('#compareCosts'),/Нетзаписей/)
 await click('[data-go=budget]')
 await set('basis','60000')
 const data=await db(),plan=data.plans['2027-01']
 Object.assign(plan,{income:60000,price:10000,fee:2000})
 plan.limits[0]=2000
 plan.limits[1]=4000
 const bank=plan.payments[0]
 Object.assign(bank,{day:20,amount:5000,uid:'first'})
 plan.payments.push({...bank,name:'Банк <2>',uid:'second',day:24,amount:16000})
 data.opening=3000000
 data.entries=[
 {id:1,date:'2026-12-10T12:00',category:'Транспорт',amount:-100000},
 {id:2,date:'2026-12-25T12:00',category:'Транспорт',amount:-100000},
 {id:3,date:'2027-01-19T12:00',category:'Продукты и питание',amount:-300000},
 {id:4,date:'2027-01-08T12:00',category:'Кредиты',slot:'2027-01/first',amount:-200000}
 ]
 data.oneOff=[{date:'2027-01-23T12:00',amount:-100000,category:'Транспорт',planId:'ride'}]
 const reload=async()=>{await p.evaluate(d=>localStorage.ritm=JSON.stringify(d),data);await p.reload();await open()}
 await reload()
 assert.equal(await get('#noIncome'),'−6000₽')
 assert.match(await get('#loanCheck'),/Дефицит3000₽/)
 await click('nav [data-go=home]')
 assert.match(await get('#rt-content'),/безпоступленийнехватает3000₽/)
 await click('#rt-content [data-go=assistant]')
 assert.match(await get('#overLimit'),/\+1000₽/)
 assert.match(await get('#compareCosts'),/\+4000₽/)
 assert.match(await get('#incomeOptions'),/заказов—3илиуроков—15/)
 for(const width of [650,850,1052,1160,1280]){
    await p.setViewportSize({width,height:940})
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if(process.env.RITM_PREVIEW)await p.screenshot({path:path.resolve(__dirname,'../build/assistant-'+width+'.png'),fullPage:true})
 }
 data.gross={'2027-01':{work:7000000,school:1000000}}
 data.entries.push({id:5,date:'2027-01-18T09:00',category:'Кредиты',slot:'2027-01/first',amount:-300000,automatic:true})
 await reload()
 assert.equal(await get('#noIncome'),'−6000₽')
 assert.match(await get('#incomeOptions'),/заказов—1илиуроков—5/)
 data.skipped['2027-01/second']=true
 await reload()
 assert.equal(await get('#noIncome'),'10000₽')
 assert.equal(await p.locator('#loanCheck .rt-warn').count(),0)
 assert.match(await get('#loanCheck'),/Нетоткрытыхвзносов/)
 data.entries.push({id:6,date:'2027-01-30T12:00',category:'Основная работа',amount:2000000})
 await reload()
 assert.equal(await get('#noIncome'),'10000₽')
 assert.match(await get('#rt-content'),/Сожидаемымидоходами70000₽/)
 assert.deepEqual(errors,[])
 console.log('OK: forecast, loan shortfall, pending and skipped payments, comparisons, income options, layout')
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
