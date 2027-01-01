// Сбер, рублёвая «Выписка по платёжному счёту». Суммы хранятся в копейках.
function check(ok,message='Не удалось прочитать все поля выписки. Выберите исходный PDF Сбера.'){
    if(!ok)throw new Error(message)
}
const clean=str=>str.replace(/\s+/g,' ').trim()
const dayPattern=/^\d{2}\.\d{2}\.\d{4}$/
function day(str){
    check(dayPattern.test(str))
    const result=str.split('.').reverse().join('-')
    const stamp=Date.parse(result+'T00:00:00Z')
    check(Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===result)
    return result
}
function money(str){
    const text=str.replace(/\s/g,'').replace(/−/g,'-')
    check(/^[+-]?\d{1,12},\d{2}$/.test(text))
    return Number(text.replace(',',''))
}
async function accountKey(digits){
    check(/^\d{20}$/.test(digits))
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('sber:'+digits))
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}
function lines(items,width){
    check(width>0)
    const cells=items.filter(t=>t.str?.trim()).map(t=>({
        x:Math.round(t.transform[4]*595/width),y:t.transform[5]*595/width,text:clean(t.str)
    })).sort((a,b)=>b.y-a.y)
    const rows=[]
    for(const c of cells){
        if(!rows.length||rows.at(-1)[0].y-c.y>1.5)rows.push([])
        rows.at(-1).push(c)
    }
    return rows.map(row=>row.sort((a,b)=>a.x-b.x))
}
function column(row,left,right=600){
    return row.filter(c=>c.x>=left&&c.x<right).map(c=>c.text).join(' ')
}
async function heading(lines){
    const texts=lines.flat().map(c=>c.text)
    check(texts.some(s=>/^Выписка по плат[её]жному сч[её]ту$/i.test(s))&&texts.includes('Российский рубль'),
        'Нужна рублёвая выписка Сбера по платёжному счёту с текстовым слоем. Сканы и другие формы не поддерживаются.')
    const period=texts.join(' ').match(/За период (\d{2}\.\d{2}\.\d{4}) [—–-] (\d{2}\.\d{2}\.\d{4})/)
    const account=lines.find(r=>r.some(c=>/^Номер сч[её]та$/i.test(c.text)))
    check(period&&account)
    const key=await accountKey(column(account,175,340).replace(/\s/g,''))
    const totals=lines.filter(r=>r.some(c=>c.x>320&&/^(Остаток на |Пополнение$|Списание$)/.test(c.text)))
    check(totals.length===4&&column(totals[0],320,460).includes(period[1])&&column(totals[3],320,460).includes(period[2]))
    check(totals[1].some(c=>c.text==='Пополнение')&&totals[2].some(c=>c.text==='Списание'))
    const [opening,income,expense,closing]=totals.map(r=>money(column(r,460)))
    const from=day(period[1]),to=day(period[2])
    check(from<=to&&income>=0&&expense>=0)
    return {key,from,to,opening,income,expense,closing}
}
function pageRows(lines){
    const result=[]
    let current=null
    for(const row of lines){
        const date=column(row,30,95),second=column(row,95,147)
        if(dayPattern.test(date)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(second)){
            const label=column(row,147,345),raw=column(row,345,465)
            check(label&&raw)
            const amount=raw.startsWith('+')?money(raw):-Math.abs(money(raw))
            check(amount!==0)
            current={date:day(date)+'T'+second,amount,label,balance:money(column(row,465)),description:''}
            result.push(current)
        }else if(dayPattern.test(date)&&/^\d{6}$/.test(second)){
            check(current&&!current.posted)
            current.posted=day(date)
            current.code=second
            current.description=column(row,147,365)
        }else if(current?.posted&&row[0].x>=147&&row[0].x<160){
            current.description=clean(current.description+' '+column(row,147,365))
        }
    }
    check(result.every(t=>t.posted&&t.description))
    return result
}
export function reconcile(statement){
    let balance=statement.opening,plus=0,minus=0
    const occurrences=new Map()
    const warning='Движение денег не совпадает с остатками банка. Импорт остановлен, журнал не изменён.'
    check(statement.rows.length,'В выписке нет операций для импорта.')
    for(const r of statement.rows){
        check(r.posted>=statement.from&&r.posted<=statement.to,warning)
        if(r.amount>0)plus+=r.amount
        else minus-=r.amount
        balance+=r.amount
        check(Number.isSafeInteger(balance)&&balance===r.balance,warning)
        // Даже у двух одинаковых покупок в одну минуту могут отличаться код и остаток.
        const token=[r.date,r.posted,r.code,r.amount,r.balance].join('/')
        const n=occurrences.get(token)||0
        occurrences.set(token,n+1)
        r.ref=token+'/'+n
    }
    check(balance===statement.closing&&plus===statement.income&&minus===statement.expense,warning)
    return statement
}
export async function readStatement(file,progress=()=>{}){
    check(file.size>0&&file.size<=25*1024*1024,'Выберите PDF размером до 25 МБ.')
    const {getDocument,GlobalWorkerOptions}=await import('./pdf.min.mjs')
    GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',import.meta.url).href
    const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
        disableFontFace:true,useSystemFonts:false,useWasm:false,stopAtErrors:true})
    try{
        const doc=await task.promise
        check(doc.numPages<=250,'В выписке больше 250 страниц. Выберите меньший период.')
        let statement
        const rows=[]
        for(let i=1;i<=doc.numPages;i++){
            progress(i,doc.numPages)
            const page=await doc.getPage(i)
            const {items}=await page.getTextContent()
            const content=lines(items,page.view[2]-page.view[0])
            if(i===1)statement=await heading(content)
            else check(content.flat().some(c=>c.text==='Страница '+i+' из '+doc.numPages),
                'Нарушена нумерация страниц. Выберите полную выписку Сбера.')
            rows.push(...pageRows(content))
            page.cleanup()
        }
        // Сбер печатает записи от последней проведённой к первой, даты покупок могут идти не по порядку.
        return reconcile({...statement,rows:rows.reverse()})
    }catch(error){
        if(error.name==='PasswordException')throw Error('Для импорта нужна выписка без пароля.')
        if(error.name!=='Error')throw Error('Не удалось открыть PDF. Скачайте выписку заново.')
        throw error
    }finally{await task.destroy()}
}
function category(r){
    if(r.amount>0)return 'Другой доход'
    const byLabel={'Супермаркеты':'Продукты и питание','Рестораны и кафе':'Продукты и питание',
        'Здоровье и красота':'Здоровье и быт','Транспорт':'Транспорт','Отдых и развлечения':'Развлечения',
        'Образование':'Образование и курсы','Одежда и обувь':'Одежда'}
    if(Object.hasOwn(byLabel,r.label))return byLabel[r.label]
    if(/^(МАГНИТ |ПЯТ[ЕЁ]РОЧКА |ЛЕНТА |КРАСНЫЙ ЯР |PYATEROCHKA |ВКУСВИЛЛ )/i.test(r.description))return 'Продукты и питание'
    if(/^(АПТЕКА|APTEKA)/i.test(r.description))return 'Здоровье и быт'
    if(/^(ЯНДЕКС ТАКСИ|YANDEX[ ._-]*TAXI)/i.test(r.description))return 'Транспорт'
    return 'Другое'
}
// Сначала узнаём продавцов и списания. Возврат может оказаться раньше покупки в файле.
const merchants=[
    [/^(?:ПЯТ[ЕЁ]РОЧКА|PYATEROCHKA)/,'Пятёрочка','Продукты и питание'],
    [/^(?:МАГНИТ|MAGNIT)(?: |$)/,'Магнит','Продукты и питание'],
    [/^(?:ВКУСВИЛЛ|VKUSVILL)/,'ВкусВилл','Продукты и питание'],
    [/^(?:КРАСНОЕ&БЕЛОЕ|КРАСНОЕ И БЕЛОЕ)/,'Красное и Белое','Продукты и питание'],
    [/^(?:БУРГЕР КИНГ|BURGER KING)/,'Burger King','Продукты и питание'],
    [/^(?:ВКУСНО И ТОЧКА|ВКУСНО — И ТОЧКА)/,'Вкусно и точка','Продукты и питание'],
    [/^(?:ЯНДЕКС|YANDEX)[* _.-]*(?:GO|TAXI|ТАКСИ)(?: |$)/,'Яндекс Такси','Транспорт'],
    [/^(?:АПТЕКА|APTEKA)(?: |$)/,null,'Здоровье и быт'],
    [/^(?:STEAM|FUNPAY|PLAYSTATION|XBOX)(?: |$)/,null,'Развлечения'],
    [/^(?:STUDY24|STUDYAI\.RU|SKILLBOX|STEPik|GEEKBRAINS)(?: |$)/i,null,'Образование и курсы'],
    [/^(?:BOOSTY|ЯНДЕКС ПЛЮС|YANDEX[ ._-]*PLUS|VK MUSIC|КИНОПОИСК|IVI|OKKO)(?: |$)/,null,'Подписки'],
    [/^(?:ПОПОЛНЕНИЕ БАЛАНСА ТЕЛЕФОНА|АВТОПЛАТ[ЕЁ]Ж МОБИЛЬНАЯ СВЯЗЬ)/,null,'Подписки']
]
function merchant(t){
    const text=t.note.trim().toUpperCase().replace(/\s+/g,' ')
    const key=text.replace(/^(?:SBSCR_|YM\*)/,'').replace(/\s+(?:RUS|RUSSIA)$/,'').trim()
    const hit=merchants.find(([re])=>re.test(key))
    const recurring=/^SBSCR_/.test(text)
    // Не создаём правила по именам получателей, номерам счетов и общим текстам переводов.
    if(!hit&&!recurring&&(/^(?:Перевод|Внесение|Снятие)/i.test(t.bank.label)||
        /^(?:ПЕРЕВОД|СЧ[ЕЁ]Т|БАНКОМАТ|ИП |SBERBANK|KARTA-|VKLAD-|.+CARD\D*CARD|ОПЕРАЦИЯ ПО)/.test(key)))return {}
    const name=hit?.[1]||key
    if(!/[A-ZА-ЯЁ]{3}/i.test(name)||name.length>90)return {}
    return {name,category:recurring?'Подписки':hit?.[2]}
}
export function organize(rows,rules=[],history=[]){
    const purchases=new Map()
    const index=t=>{
        if(!t.bank||t.amount>=0||t.flow==='own')return
        const k=t.bank.key+'|'+t.note.toUpperCase()
        if(!purchases.has(k))purchases.set(k,[])
        purchases.get(k).push(t)
    }
    history.forEach(index)
    for(const t of rows){
        if(!t.bank||t.slot)continue
        if(/^(?:SBERBANK ONL@IN )?(?:KARTA-VKLAD|VKLAD-KARTA)$/i.test(t.note.trim())){
            t.flow='own'
        }else if(t.amount>0&&/^Возврат|^Отмена операции/i.test(t.bank.label)){
            t.flow='refund'
        }else if(t.amount<0){
            const m=merchant(t)
            if(m.name)t.merchant=m.name
            const learned=m.name&&rules.find(r=>r.key===m.name)
            t.category=learned?.category||m.category||t.category
            index(t)
        }
    }
    for(const t of rows){
        if(t.flow!=='refund')continue
        const matches=(purchases.get(t.bank.key+'|'+t.note.toUpperCase())||[]).filter(x=>
            x.date.slice(0,10)<=t.date.slice(0,10)&&-x.amount>=t.amount)
        const exact=matches.filter(x=>x.amount===-t.amount)
        const categories=new Set((exact.length?exact:matches).map(x=>x.category))
        t.category=categories.size===1?[...categories][0]:'Другое'
    }
    return rows
}
export function prepareImport(data,statement){
    const {key,from,to,opening,closing}=statement
    const wallet=data.wallets.find(w=>w.sber?.key===key)
    const known=new Map()
    for(const t of [...data.entries,...data.transfers]){
        for(const tag of [t.bank,t.fromBank,t.toBank])if(tag?.key===key)known.set(tag.ref,tag)
    }
    const prev=wallet?.sber
    if(prev){
        const stamp=d=>Date.parse(d+'T00:00:00Z')
        check(stamp(from)-stamp(prev.to)<=86400000&&stamp(prev.from)-stamp(to)<=86400000,
            'Между выписками есть пропуск. Выберите период, который захватывает границу предыдущей выписки.')
    }
    const history={key,from:prev?.from<from?prev.from:from,to:prev?.to>to?prev.to:to,
        opening:prev?.from<=from?prev.opening:opening,closing:prev?.to>to?prev.closing:closing}
    let name=wallet?.name||'Сбер'
    if(!wallet)for(let i=2;data.wallets.some(w=>w.name.toLowerCase()===name.toLowerCase());i++)name='Сбер '+i
    const additions=[]
    for(const r of statement.rows){
        if(known.has(r.ref))continue
        const candidates=[]
        if(wallet){
            for(const t of data.entries){
                if(t.wallet!==wallet.id||t.bank||t.amount!==r.amount)continue
                if(t.date.slice(0,10)===r.date.slice(0,10)||t.date.startsWith(r.posted)||
                   (t.automatic&&t.date.slice(0,7)===r.date.slice(0,7)))candidates.push({type:'bank',t})
            }
            for(const t of data.transfers){
                const side=r.amount<0?'from':'to'
                if(t[side]===wallet.id&&!t[side+'Bank']&&Math.abs(r.amount)===t.amount&&
                   t.date.slice(0,10)===r.date.slice(0,10))candidates.push({type:side+'Bank',t})
            }
        }
        const note=r.description.replace(/\.?\s*Операция по (карте|сч[её]ту)\s*\*+\d+\s*\.?$/i,'').trim()
        additions.push({r,candidates,note:(note||r.label).slice(0,140),category:category(r)})
    }
    const enriched=organize(additions.map(a=>({bank:{...a.r,key},date:a.r.date,amount:a.r.amount,note:a.note,category:a.category})),data.rules,data.entries)
    enriched.forEach(({flow,category,merchant},i)=>Object.assign(additions[i],{flow,category,merchant}))
    if(prev&&additions.length){
        // Сверяем именно данные банка, независимо от ручных правок и переводов в журнале.
        let balance=history.opening
        for(const t of known.values())balance+=t.amount
        for(const a of additions)balance+=a.r.amount
        check(balance===history.closing,
            'Остатки двух выписок не сходятся. Выберите полную выписку с начала учёта этого счёта.')
    }
    return {statement,wallet,name,history,additions,shift:history.opening-(prev?.opening??0)}
}
export function applyImport(data,plan,id,nextId){
    const {wallet,name,history,additions,shift}=plan
    check(additions.length,'Все операции уже есть в журнале.')
    const copy=structuredClone(data)
    let target=copy.wallets.find(w=>w.id===wallet?.id)
    if(!target){
        target={id,name,kind:'Банковский счёт',opening:0}
        copy.wallets.push(target)
    }
    target.opening+=shift
    target.sber=history
    for(const {r,note,category,candidates,choice,flow,merchant} of additions){
        const bank={key:history.key,...r}
        check(!candidates.length||choice!==undefined,'Для каждого совпадения выберите действие.')
        if(choice>=0){
            const {type,t}=candidates[choice]
            const existing=(type==='bank'?copy.entries:copy.transfers).find(e=>e.id===t.id)
            check(existing&&!existing[type],'Нельзя связать две операции банка с одной записью.')
            existing[type]=bank
            if(type==='bank'&&!existing.slot){
                if(merchant)existing.merchant=merchant
                if(flow)Object.assign(existing,{flow,category})
            }
            if(existing.automatic)existing.verified=true
        }else{
            copy.entries.push({id:nextId++,wallet:target.id,amount:r.amount,date:r.date,note,category,bank,flow,merchant})
        }
    }
    return copy
}
