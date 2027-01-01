(()=>{
try{
const host=chrome.webview.hostObjects.sync.ledger, initial=JSON.parse(host.Read())
if(!document.querySelector('[data-new=expense]'))return document.body.innerText
document.querySelector('[data-changes]').click()
const versions=document.querySelectorAll('dialog .release')
if(versions.length<7||!versions[0].innerText.includes('Счета')||!versions[6].textContent.includes('0.0.1'))throw Error('Release notes missing')
document.querySelector('dialog [data-close]').click()
document.querySelector('[data-new=expense]').click()
document.querySelector('[name=amount]').value="123,45"
document.querySelector('[name=note]').value="Проверка"
document.querySelector('form').requestSubmit()
const after=JSON.parse(host.Read())
const label=document.querySelector('.entry').innerText
document.querySelector('nav [data-go=calendar]').click()
const count=document.querySelectorAll('.cal-day').length
return [initial.entries?.length||0,after.entries.length,after.entries.at(-1).amount,label,count,document.querySelector('[data-month-out]').innerText]
}catch(e){return String(e)}
})()
