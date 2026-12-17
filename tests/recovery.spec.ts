import {test,expect} from '@playwright/test'

test('permission warnings work on a phone and decline never starts work or replans',async({page})=>{
 await page.setViewportSize({width:375,height:812})
 const project={id:'scope-demo',name:'Studio demo',root:'demo',preset:'general',profile:'Demo'}
 const plan={body:'Add a filter',agents:['Theo'],kind:'implementation',files:['src/gallery.ts']}
 const task={project:project.id,id:'a',active:[],created:1,updated:2,revision:1,plans:[plan],tags:[],log:[],pin:false,favorite:false,request:'Add a filter to gallery',status:'blocked'}
 const calls:string[]=[]
 await page.route('**/api',route=>{
   const {op,files,confirm,requestKey}=route.request().postDataJSON()
   calls.push(op)
   if(op==='state')return route.fulfill({json:{result:{projects:[project],current:project.id,settings:{},tasks:[task],backups:[],busy:false}}})
   if(op==='readiness')return route.fulfill({json:{result:{issue:{code:'writer-scope',title:'Theo needs permission',why:'An extra file is needed.',next:'Check the paths.',detail:'File missing',files:['src/controls.ts'],related:[],actions:['resolveScope','check','help'],report:'Add the filter to the shared controls.',declined:task.revision===2,requestKey:String(task.revision)}}}})
   if(op==='declineScope'||op==='resolveScope'){
     expect(requestKey).toBe(String(task.revision))
     if(op==='resolveScope'){
       expect(confirm).toBe(true)
       expect(files).toEqual(['src/controls.ts'])
       task.status='working'
     }
     task.revision++
     return route.fulfill({json:{result:task}})
   }
   return route.continue()
 })
 await page.goto('/')
 const button=(name:string)=>page.getByRole('button',{name,exact:true}).first()
 await button('Manager').click()
 await page.locator('dialog .task').filter({hasText:task.request}).click()
 const prompt=page.getByLabel('Permission request')
 await expect(prompt).toContainText('src/controls.ts')
 await expect(button('Approve and start work')).toBeDisabled()
 expect(await prompt.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
 await button('Decline').press('Enter')
 await expect(button('Review request')).toBeVisible()
 expect(calls.includes('resolveScope')).toBe(false)
 await button('Review request').click()
 await button('Approve and proceed').click()
 await expect(page.locator('dialog .state')).toContainText('working')
 expect(calls.filter(op=>['approve','resolveScope','retry','request','talk','revise'].includes(op))).toEqual(['resolveScope'])
})

test('phone recovery links to a pending decision and keeps the plan and feedback intact',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const project={id:'recovery-demo',name:'Studio demo',root:'demo',preset:'game',profile:'Demo'}
 const plan={body:'Add a filter',agents:['Theo'],kind:'implementation',files:['src/gallery.ts']}
 const base={project:project.id,active:[],created:1,updated:2,revision:1,plans:[plan],tags:[],log:[],pin:false,favorite:false}
 const tasks=[{...base,id:'next',request:'Add gallery filter',status:'draft'},
   {...base,id:'pending',request:'Gallery layout',status:'implemented',patch:'Saved layout'}]
 let blocked=true
 const calls:string[]=[]
 await page.route('**/api',route=>{
   const {op,id}=route.request().postDataJSON()
   calls.push(op)
   if(op==='state')return route.fulfill({json:{result:{projects:[project],current:project.id,settings:{},tasks,backups:[],busy:false}}})
   if(op==='readiness')return route.fulfill({json:{result:blocked&&id==='next'?{issue:{
     code:'dependency',title:'Another task needs your approval',why:'The layout shares a file with this plan.',
     next:'Review the saved layout.',detail:'Shared file',files:['src/gallery.ts'],related:['pending'],actions:['task','help','check']
   }}:{}}})
   return route.continue()
 })
 await page.goto('/')
 const click=(name:string)=>page.getByRole('button',{name,exact:true}).first().click()
 await click('Manager')
 await page.locator('dialog .task').filter({hasText:'Add gallery filter'}).click()
 const card=page.getByLabel('Approval requirements')
 await expect(card).toBeVisible()
 const approval=page.getByRole('button',{name:'Approve and start work',exact:true})
 await expect(approval).toBeDisabled()
 const color=()=>card.evaluate(e=>getComputedStyle(e).backgroundColor)
 const initial=await color()
 await card.hover()
 expect(await color()).toBe(initial)
 await page.getByLabel('Request revisions').fill('Keep the caption visible')
 await card.getByRole('button',{name:'Open Gallery layout'}).press('Enter')
 await expect(page.getByLabel('Playtest feedback')).toBeVisible()
 await page.getByRole('button',{name:/Return to previous task/}).click()
 await expect(page.getByLabel('Request revisions')).toHaveValue('Keep the caption visible')
 await expect(card).toBeVisible()
 blocked=false
 await click('Check again')
 await expect(approval).toBeEnabled()
 expect(calls.filter(op=>['approve','talk','retry','request','finishTask'].includes(op))).toEqual([])
})

test('Task help can keep protected docs read-only and return a draft for fresh approval without AI',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const project={id:'studio',name:'Studio demo',root:'demo',preset:'general',profile:'Demo'}
 const doc='Docs/SOUND.md'
 const plan={body:'Adjust the sound mix',agents:['Theo'],kind:'implementation',files:['src/audio.ts',doc]}
 const draft={id:'mix',project:project.id,request:'Adjust the sound mix',status:'draft',active:[],created:1,updated:2,
   revision:4,plans:[plan],tags:[],log:[],pin:false,favorite:false}
 const revised={...draft,revision:5,updated:3,plans:[plan,{...plan,files:['src/audio.ts']}],
   log:[{by:'Office',text:'Kept documentation read-only for plan 2. Docs/SOUND.md',at:3}]}
 const issue={code:'protected',title:'Protected files',why:'There are pending changes.',next:'Review the file list.',
   detail:'Pending edits',files:[doc],related:[],actions:['deferDocs','check','help']}
 const changes:unknown[]=[]
 const unexpected:string[]=[]
 const checks:number[]=[]
 let refreshed=false
 await page.route('**/api',route=>{
   const data=route.request().postDataJSON()
   const send=(result:unknown)=>route.fulfill({json:{result}})
   if(data.op==='state'){
     refreshed=changes.length>0
     return send({projects:[project],current:project.id,settings:{},tasks:[refreshed?revised:draft],backups:[],busy:false})
   }
   if(data.op==='readiness'&&data.id===draft.id){
     checks.push(data.revision)
     return send(refreshed&&data.revision===revised.revision?{}:{issue})
   }
   if(data.op==='deferDocs'){changes.push(data);return send(revised)}
   if(['settings','voiceStatus'].includes(data.op))return send({})
   unexpected.push(data.op)
   return route.fulfill({status:400,json:{error:'Unexpected action'}})
 })
 await page.goto('/')
 await page.getByRole('button',{name:'Manager',exact:true}).first().click()
 await page.locator('dialog .task').filter({hasText:draft.request}).click()
 const card=page.getByRole('region',{name:'Approval requirements',exact:true})
 const keep=card.getByRole('button',{name:'Keep docs read-only',exact:true})
 const approve=page.getByRole('button',{name:'Approve and start work',exact:true})
 const paths=page.getByLabel(/Approved paths/)
 await expect(card).toContainText(doc)
 await expect(keep).toBeEnabled()
 await expect(paths).toHaveValue(plan.files.join('\n'))
 await page.getByLabel('Request revisions').fill('Check the sound mix')
 await expect(approve).toBeDisabled()
 await card.getByRole('button',{name:'Ask Rowan for help',exact:true}).click()
 await expect(page.getByLabel('Task to diagnose')).toHaveValue(draft.id)
 await expect(card).toContainText(doc)
 await expect(keep).toBeEnabled()
 expect(changes).toEqual([])
 await keep.press('Enter')
 await expect(page.getByRole('status').filter({hasText:'Plan 2 keeps these docs read-only'})).toBeVisible()
 await expect(page.locator('dialog .state')).toContainText('Waiting for your approval · Plan 2')
 await expect(paths).toHaveValue('src/audio.ts')
 await expect(page.getByLabel('Request revisions')).toHaveValue('Check the sound mix')
 await expect(approve).toBeEnabled()
 await expect(card).toHaveCount(0)
 expect(changes).toEqual([{op:'deferDocs',id:draft.id,revision:draft.revision,files:[doc]}])
 expect(refreshed).toBe(true)
 expect(checks).toContain(draft.revision)
 expect(checks.at(-1)).toBe(revised.revision)
 expect(unexpected).toEqual([])
})

test('desktop error stays opaque and only the dismiss button clears it',async({page})=>{
 const project={id:'demo',name:'Sample',root:'sample',preset:'general',profile:'Demo'}
 await page.route('**/api',route=>{
   const {op}=route.request().postDataJSON()
   if(op==='state')return route.fulfill({json:{result:{projects:[project],current:'demo',settings:{},tasks:[],backups:[],busy:false}}})
   if(op==='chatSend')return route.fulfill({status:400,json:{error:'Sign in required'}})
   return route.continue()
 })
 await page.goto('/')
 await page.getByRole('button',{name:'Manager',exact:true}).click()
 const dialog=page.locator('dialog')
 await dialog.getByLabel('Director request').fill('Example')
 await dialog.getByRole('button',{name:'Send message'}).click()
 const alert=dialog.getByRole('alert')
 await expect(alert).toContainText('Check your Codex connection')
 const color=()=>alert.evaluate(e=>getComputedStyle(e).backgroundColor)
 const original=await color()
 await alert.hover()
 expect(await color()).toBe(original)
 await alert.locator('strong').click()
 await expect(alert).toBeVisible()
 await alert.getByLabel('Dismiss message').press('Enter')
 await expect(alert).toHaveCount(0)
 await expect(dialog.getByLabel('Director request')).toHaveValue('Example')
})

test('saved review previews are read-only, and changed evidence requires a full review',async({page})=>{
 await page.setViewportSize({width:390,height:844})
 const project={id:'desk',name:'Studio',root:'desk',preset:'general',profile:'Demo'}
 const plan={body:'Add a filter',agents:['Theo'],kind:'implementation',files:['src/gallery.ts']}
 const task={id:'resumable',project:'desk',request:'Finish layout',status:'blocked',patch:'Saved changes',
   active:[],created:1,updated:2,revision:3,plans:[plan],tags:[],pin:false,favorite:false,
   log:[{by:'June',text:'Reviewed the layout',at:1},{by:'Office',text:'Connection lost during review.',at:2}]}
 const state={projects:[project],current:'desk',tasks:[task],settings:{},backups:[],busy:false}
 const attempts:{fullReview:boolean;expectedChecks?:string[];evidence?:string}[]=[]
 await page.route('**/api',route=>{
   const data=route.request().postDataJSON()
   const send=(result:unknown)=>route.fulfill({json:{result}})
   if(data.op==='state')return send(state)
   if(data.op==='reviewPreview')return send({reuse:['June · code audit'],run:['Arun · tests'],reason:'Unchanged files'})
   if(data.op==='retry')attempts.push(data)
   return send({})
 })
 await page.goto('/')
 await page.getByRole('button',{name:'Manager',exact:true}).first().click()
 await page.locator('dialog .task').filter({hasText:task.request}).click()
 const resume=page.getByRole('button',{name:'Resume missing checks'})
 const full=page.getByRole('button',{name:'Run full review'})
 await expect(resume).toBeEnabled()
 await expect(page.getByText(/Eligible to reuse/)).toContainText('June')
 await page.getByText('View previous findings').click()
 await expect(page.locator('.review-resume')).toContainText('Reviewed the layout')
 expect(attempts).toHaveLength(0)
 await resume.press('Enter')
 await expect.poll(()=>attempts.length).toBe(1)
 expect(attempts[0]).toMatchObject({fullReview:false,expectedChecks:['Arun · tests']})
 await expect(full).toBeEnabled()
 await page.getByLabel('Verification results').fill('New keyboard test passed')
 await expect(resume).toHaveCount(0)
 await full.press('Enter')
 await expect.poll(()=>attempts.length).toBe(2)
 expect(attempts[1]).toMatchObject({fullReview:true,evidence:'New keyboard test passed'})
 expect(attempts[1].expectedChecks).toBeUndefined()
})
