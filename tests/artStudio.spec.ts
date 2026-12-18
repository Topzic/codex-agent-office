import {expect,test} from '@playwright/test'

test('artwork keeps per-version notes, asks permission and supports full screen comparisons',async({page})=>{
 const project={id:'gallery-demo',name:'Gallery demo',root:'demo',preset:'general',profile:'Demo'}
 const version=(id:string)=>({id,hash:id,note:'',width:1,height:1,at:1,source:'import'})
 const items=['Daybreak','Storm'].map((name,i)=>({id:'item-'+i,name,decision:'pending',versions:[version('one'),version('two')]}))
 const batch={id:'batch',revision:8,at:1,brief:'Skies',style:'',items,references:['Art/cloud.png']}
 const calls:{item:string;version:string;note:string}[][]=[]
 await page.route('**/api',route=>{
   const body=route.request().postDataJSON()
   if(body.op==='state')return route.fulfill({json:{result:{projects:[project],current:project.id,settings:{},tasks:[],backups:[],busy:false}}})
   if(body.op!=='art')return route.continue()
   if(body.mode==='image')return route.fulfill({json:{result:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2NgYGD4DwABBAEBlocx3wAAAABJRU5ErkJggg=='}})
   if(body.mode==='generate'){
     expect(body.revision).toBe(8)
     expect(body.confirm).toBe(true)
     calls.push(body.items)
     batch.revision++
     for(const item of items)item.versions.push(version('three'))
   }
   return route.fulfill({json:{result:{enabled:true,ready:true,artist:'Maya',style:'',verified:false,game:true,batches:[batch]}}})
 })
 const click=(name:string)=>page.getByRole('button',{name,exact:true}).click({timeout:5000})
 const open=async()=>{await page.goto('/');await click('Settings');await click('Plugins');await click('Artwork production')}
 await page.setViewportSize({width:375,height:812})
 await open()
 await click('Expand Daybreak')
 const modal=page.getByRole('dialog',{name:'Expanded artwork'})
 await click('Compare')
 await expect(modal.getByRole('img')).toHaveCount(2)
 await click('Menu mockup')
 await modal.getByLabel('Preview ratio').selectOption('21:9')
 await modal.getByRole('button',{name:'Zoom in'}).first().click()
 await page.keyboard.press('ArrowRight')
 await expect(modal.getByText('2 / 2')).toBeVisible()
 await page.keyboard.press('Escape')
 await expect(modal).toHaveCount(0)
 for(const [i,item] of items.entries()){
   await page.getByRole('article',{name:item.name}).getByRole('button',{name:'Revise'}).click()
   await page.getByLabel('Changes for '+item.name+' · V2').fill(i?'Dark clouds':'More light')
 }
 expect(await page.locator('.art-studio').evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThan(2)
 await page.setViewportSize({width:1360,height:860})
 await open()
 await expect(page.getByLabel('Changes for Daybreak · V2')).toHaveValue('More light')
 await click('Request revisions · uses Codex')
 await click('Decline')
 expect(calls).toHaveLength(0)
 await click('Request revisions · uses Codex')
 await click('Approve and proceed')
 await expect(page.getByLabel('Version of Daybreak')).toHaveValue('three')
 expect(calls).toEqual([[{item:'item-0',version:'two',note:'More light'},{item:'item-1',version:'two',note:'Dark clouds'}]])
 await expect(page.getByLabel('Changes for Daybreak · V2')).toHaveCount(0)
})

test('pixel gallery retries only missing failures and updates while generation is open',async({page})=>{
 const project={id:'demo',preset:'game',name:'Demo',root:'demo'}
 const items=['Sample','Failed','New'].map((name,i)=>({id:name,name,decision:i?'pending':'approved',versions:i?[]:[{id:'v',width:32,height:32}],error:i===1?'Invalid sprite':undefined}))
 let finish!:()=>void
 const hold=new Promise<void>(resolve=>{finish=resolve})
 const calls:unknown[]=[]
 await page.route('**/api',async route=>{
   const body=route.request().postDataJSON()
   const send=(result:unknown)=>route.fulfill({json:{result}})
   if(body.op==='state')return send({projects:[project],current:'demo',tasks:[],backups:[],settings:{}})
   if(body.op!=='art')return send({})
   if(body.mode==='image')return send('')
   if(body.mode==='generate'){
     calls.push(body.items)
     items[1].error=undefined
     await hold
   }
   return send({enabled:true,ready:true,artist:'Maya',pixels:true,aseprite:true,batches:[{id:'batch',pixel:32,revision:1,references:[],items}]})
 })
 await page.goto('/')
 const click=(name:string)=>page.getByRole('button',{name,exact:true}).first().click()
 for(const name of ['Settings','Plugins','Pixel Art Studio'])await click(name)
 await expect(page.locator('.pixel-progress')).toContainText('1 of 3 ready · 1 failed · 1 remaining')
 await click('Generate 2 previews · uses Codex')
 await expect(page.getByText(/Planned Codex requests · 1/)).toBeVisible()
 await click('Decline')
 await click('Retry 1 failed sprite · uses Codex')
 await click('Approve and proceed')
 try{
   await expect(page.locator('.pixel-progress')).toContainText('0 failed · 2 remaining',{timeout:8000})
   expect(calls).toEqual([[{item:'Failed'}]])
 }finally{finish()}
})
