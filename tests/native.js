window.testResult=null
;(async()=>{
try{
const host=chrome.webview.hostObjects.sync.ledger, initial=JSON.parse(host.Read())
if(!document.querySelector('[data-new=expense]'))return document.body.innerText
document.querySelector('[data-changes]').click()
const versions=document.querySelectorAll('dialog .release')
if(versions.length<8||!versions[0].innerText.includes('Импорт')||!versions[7].textContent.includes('0.0.1'))throw Error('Release notes missing')
document.querySelector('dialog [data-close]').click()
document.querySelector('[data-new=expense]').click()
document.querySelector('[name=amount]').value="123,45"
document.querySelector('[name=note]').value="Проверка"
document.querySelector('form').requestSubmit()
const after=JSON.parse(host.Read())
const label=document.querySelector('.entry').innerText
document.querySelector('nav [data-go=calendar]').click()
const count=document.querySelectorAll('.cal-day').length
const summary=[initial.entries?.length||0,after.entries.length,after.entries.at(-1).amount,label,count,document.querySelector('[data-month-out]').innerText]
const input=document.querySelector('#statementFile'),dt=new DataTransfer()
dt.items.add(new File([samplePdf()], 'test.pdf',{type:'application/pdf'}))
input.files=dt.files
await input.onchange()
if(!document.querySelector('.bank-preview'))throw Error(document.querySelector('dialog').innerText)
if(document.querySelector('[data-apply]'))document.querySelector('[data-apply]').click()
else document.querySelector('dialog [data-close]').click()
const saved=JSON.parse(host.Read())
if(saved.entries.filter(t=>t.bank).length!==3||saved.wallets[1].sber.closing!==10200)throw Error('PDF import failed')
return [...summary,'PDF OK']
}catch(e){return String(e)}
})().then(value=>window.testResult=value)
