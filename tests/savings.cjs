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

 const open=()=>click('nav [data-go=savings]')
 const pot=k=>click('[data-pot="'+k+'"]')
 const amount=async n=>{await field('amount',String(n));await save()}
 await click('[data-new=opening]');await amount(60000)
 await click('[data-go=budget]');await set('basis','60000')
 await open()
 await pot('date');await field('payday','2027-01-29');await save()
 assert.equal(await get('#daily'),'5400₽')
 await pot('new');await field('label','Рабочий ноутбук');await field('deadline','2027-06')
 await field('pace','6000');await amount(33000)
 await pot('add');await amount(3000)
 assert.equal(await get('#daily'),'5400₽')
 await p.reload();await open()
 assert.match(await get('#rt-content'),/нужно5000₽вмесяц/)
 assert.match(await get('#rt-content'),/Прогноз·05.2027/)
 for(const width of [650,850,1160]){
   await p.setViewportSize({width,height:940})
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   if(process.env.RITM_PREVIEW)await p.screenshot({path:path.resolve(__dirname,'../build/savings-'+width+'.png'),fullPage:true})
 }
 await pot('add');await amount(5000)
 assert.equal(await get('#daily'),'5200₽')
 await pot('back');await amount(8100)
 assert.match(await get('dialog [role=alert]'),/меньше/)
 await amount(8000)
 assert.equal(await get('#daily'),'5400₽')
 assert.equal((await db()).entries.length,0)
 await pot('edit');await click('[data-drop]');await click('[data-drop]')
 const data=await db()
 assert.equal(data.savings.goals.length,0)
 const plan=data.plans['2027-01']
 plan.payments[0].amount=5000
 plan.payments[0].auto=true
 plan.payments[1].amount=2000
 data.oneOff=[{amount:-100000,date:'2027-01-25T10:00',planId:'test',category:'Другое'}]
 await p.evaluate(d=>localStorage.ritm=JSON.stringify(d),data)
 await p.reload();await open()
 assert.equal(await get('#daily'),'4600₽')
 assert.equal((await db()).entries.length,1)
 await p.clock.setSystemTime(new Date('2027-01-30T14:00:00+03:00'))
 await open()
 assert.equal(await p.locator('#daily').count(),0)
 await click('[data-go=goal]')
 assert.equal(await p.locator('#growth').count(),1)
 assert.deepEqual(errors,[])
 console.log('OK: savings, reload, forecast, reserve, payments, payday and layouts')
 }finally{await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
