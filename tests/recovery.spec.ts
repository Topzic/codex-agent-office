import {test,expect} from '@playwright/test'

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

test('desktop error stays opaque and only the dismiss button clears it',async({page})=>{
 const project={id:'demo',name:'Sample',root:'sample',preset:'general',profile:'Demo'}
 await page.route('**/api',route=>{
   const {op}=route.request().postDataJSON()
   if(op==='state')return route.fulfill({json:{result:{projects:[project],current:'demo',settings:{},tasks:[],backups:[],busy:false}}})
   if(op==='request')return route.fulfill({status:400,json:{error:'Sign in required'}})
   return route.continue()
 })
 await page.goto('/')
 await page.getByRole('button',{name:'Manager',exact:true}).click()
 const dialog=page.locator('dialog')
 await dialog.getByLabel('Director request').fill('Example')
 await dialog.getByRole('button',{name:'Draft plan'}).click()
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
