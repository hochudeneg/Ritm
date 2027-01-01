(()=>{
try{
const host=chrome.webview.hostObjects.sync.ledger, initial=JSON.parse(host.Read())
if(!document.querySelector('[data-new=expense]'))return document.body.innerText
document.querySelector('[data-new=expense]').click()
document.querySelector('[name=amount]').value="123,45"
document.querySelector('[name=note]').value="Проверка"
document.querySelector('form').requestSubmit()
const after=JSON.parse(host.Read())
return [initial.entries?.length||0,after.entries.length,after.entries.at(-1).amount,document.querySelector('.entry').innerText]
}catch(e){return String(e)}
})()
