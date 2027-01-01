// Синтетическая одностраничная выписка. Таблица символов позволяет обойтись без файлов шрифтов.
function samplePdf({closing='102,00',first='100,00',credit='3,00',name='Магазин',suffix='01',until='03.01.2026'}={}){
 const chars=new Map()
 const hex=(n,size=2)=>n.toString(16).padStart(size,'0')
 let page=''
 const cell=(x,y,s)=>{
   const bytes=Array.from(s,c=>{
      if(!chars.has(c))chars.set(c,chars.size+32)
      return hex(chars.get(c))
   }).join('')
   page+='BT /F 6 Tf '+x+' '+y+' Td <'+bytes+'> Tj ET\n'
 }
 cell(45,780,'Выписка по платёжному счёту')
 cell(45,760,'За период 01.01.2026 — '+until)
 cell(57,700,'Номер счёта');cell(195,700,'0'.repeat(18)+suffix)
 cell(195,670,'Российский рубль')
 for(const [i,[k,v]] of [['Остаток на 01.01.2026',first],['Пополнение',credit],['Списание','1,00'],['Остаток на '+until,closing]].entries()){
   cell(349,720-i*12,k);cell(505,720-i*12,v)
 }
 function row(y,day,posted,code,category,note,amount,balance){
    cell(45,y,day+'.01.2026');cell(102,y,'10:00');cell(152,y,category);cell(415,y,amount);cell(521,y,balance)
    cell(45,y-12,posted+'.01.2026');cell(102,y-12,code);cell(152,y-12,note+'. Операция по карте ****0000')
 }
 row(500,'02','03','000003','Прочие операции','Зачисление','+'+credit,'102,00')
 row(460,'01','02','000002','Супермаркеты',name,'0,50','99,00')
 row(420,'01','01','000001','Супермаркеты',name,'0,50','99,50')
 const cmap='begincmap\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n'+chars.size+' beginbfchar\n'+
    Array.from(chars,([c,n])=>'<'+hex(n)+'> <'+hex(c.codePointAt(0),4)+'>').join('\n')+'\nendbfchar\nendcmap\n'
 const stream=str=>'<< /Length '+str.length+' >>\nstream\n'+str+'endstream'
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R >>',stream(page),stream(cmap)]
 let file='%PDF-1.5\n',index='xref\n0 7\n0000000000 65535 f \n'
 objects.forEach((s,i)=>{index+=String(file.length).padStart(10,'0')+' 00000 n \n';file+=(i+1)+' 0 obj\n'+s+'\nendobj\n'})
 return file+index+'trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+file.length+'\n%%EOF\n'
}
if(typeof module!=='undefined')module.exports=samplePdf
