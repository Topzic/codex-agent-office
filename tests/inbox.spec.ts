import {test,expect} from '@playwright/test'

for(const width of [390,1440]){
 test('Action Inbox · '+width+'px · filter, open and return without starting work',async({page})=>{
   await page.setViewportSize({width,height:width<500?844:900})
   const projects=['North','South'].map(id=>({id,name:id+' studio',root:id,preset:'general',profile:'Demo'}))
   const plan={body:'Polish the layout',agents:['Theo'],kind:'implementation',files:['src/gallery.ts']}
   const base={project:'North',active:[],created:1,updated:5,revision:1,plans:[plan],tags:[],log:[],pin:false,favorite:false}
   const tasks=[
     {...base,id:'saved',request:'Saved captions',status:'draft',archived:true},
     {...base,id:'draft',request:'Polish captions',status:'draft'},
     {...base,id:'review',request:'Check contrast',status:'implemented',patch:'Saved work'},
     {...base,id:'held',request:'Resolve conflict',status:'blocked'},
     {...base,id:'later',request:'Resume layout',status:'paused',project:'South'},
     {...base,id:'done',request:'Finished layout',status:'completed'},
     {...base,id:'busy',request:'Work in progress',status:'working',active:['Ada']},
     {...base,id:'trash',request:'Deleted layout',status:'draft',trashed:true}
   ]
   const pendingAudio=[{project:'North',id:'take-b',title:'Soft clicks',owner:'Ben',pending:true,updated:6}]
   const archivedAudio=[{project:'North',id:'take-c',title:'Quiet steps',owner:'Ben',pending:true,updated:7,revision:3}]
   const state={archivedAudio,projects,current:'North',settings:{},tasks,backups:[],busy:false,pendingAudio,soundDesk:{pending:1,ready:true}}
   const batches=['take-a','take-b'].map(id=>({id,brief:id,clips:[{recipe:{name:id+' click',source:'synth'}}]}))
   const unexpected:string[]=[]
   await page.route('**/api',route=>{
     const {op,mode,id}=route.request().postDataJSON()
     const send=(result:unknown)=>route.fulfill({json:{result}})
     if(op==='state')return send(state)
     if(op==='switch'&&projects.some(p=>p.id===id)){state.current=id;return send(true)}
     if(op==='sounds'&&mode==='archive'){
       const {batch,archived,revision}=route.request().postDataJSON()
       if(batch==='take-c'&&archived===false&&revision===3){
         pendingAudio.push(...archivedAudio.splice(0))
         return send({})
       }
     }
     if(op==='archiveTask'&&id==='saved'&&route.request().postDataJSON().archived===false){
       const saved=tasks.find(t=>t.id===id)
       if(saved&&'archived' in saved)saved.archived=false
       return send({})
     }
     if(op==='sounds'&&mode==='status')return send({enabled:true,ready:true,artist:'Ben',library:[],batches})
     if(['readiness','settings','voiceStatus'].includes(op))return send({})
     unexpected.push(op+(mode?'/'+mode:''))
     return route.fulfill({status:400,json:{error:'Unexpected action'}})
   })
   await page.goto('/')
   const button=(name:string)=>page.getByRole('button',{name,exact:true}).first()
   const shortcut=page.getByRole('button',{name:/Action Inbox · \d+ pending/})
   await expect(button('Settings')).toBeVisible()
   await expect(shortcut).toHaveCount(0)
   await page.getByLabel('Director request').fill('Preserve this draft')
   await button('Settings').click()
   await button('Plugins').click()
   const toggle=page.getByRole('switch',{name:'Action Inbox',exact:true})
   await expect(toggle).toHaveAttribute('aria-checked','false')
   await toggle.press('Space')
   await expect(toggle).toHaveAttribute('aria-checked','true')
   await button('Close').click()
   await expect(shortcut).toHaveAccessibleName('Action Inbox · 5 pending')
   await shortcut.press('Enter')
   const host=page.locator('dialog .inbox-host')
   const project=host.getByRole('combobox',{name:'Project',exact:true})
   const category=host.getByRole('combobox',{name:'Category',exact:true})
   const row=(name:string)=>host.getByRole('button').filter({hasText:name})
   const back=page.getByRole('button',{name:/Return to Action Inbox/})
   for(const name of ['Polish captions','Check contrast','Resolve conflict','Resume layout','Soft clicks'])await expect(row(name)).toHaveCount(1)
   for(const name of ['Deleted layout','Finished layout','Work in progress'])await expect(row(name)).toHaveCount(0)
   expect(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1)).toBe(true)
   await page.screenshot({path:'test-results/action-inbox-'+width+'.png'})
   await expect(row('Saved captions')).toHaveCount(0)
   await expect(row('Quiet steps')).toHaveCount(0)
   await button('Archived').click()
   await expect(row('Soft clicks')).toHaveCount(0)
   await expect(row('Saved captions')).toBeVisible()
   await expect(row('Quiet steps')).toBeVisible()
   await expect(host.getByRole('status')).toHaveText('2 results')
   await page.screenshot({path:'test-results/archived-inbox-'+width+'.png'})
   await category.selectOption('audio')
   await expect(row('Saved captions')).toHaveCount(0)
   await expect(row('Quiet steps')).toBeVisible()
   await row('Quiet steps').click()
   await expect(row('Quiet steps')).toHaveCount(0)
   await category.selectOption('approval')
   await row('Saved captions').click()
   await expect(row('Saved captions')).toHaveCount(0)
   await category.selectOption('audio')
   await button('Active').click()
   await expect(row('Quiet steps')).toBeVisible()
   await expect(category).toHaveValue('audio')
   await category.selectOption('all')
   await expect(row('Saved captions')).toBeVisible()
   await project.selectOption('South')
   await expect(row('Resume layout')).toBeVisible()
   await expect(row('Soft clicks')).toHaveCount(0)
   await row('Resume layout').press('Enter')
   await expect(page.locator('dialog .bubble').first()).toContainText('Resume layout')
   expect(state.current).toBe('South')
   await back.click()
   await project.selectOption('')
   await category.selectOption('playtest')
   await expect(row('Check contrast')).toBeVisible()
   await expect(row('Polish captions')).toHaveCount(0)
   await row('Check contrast').press('Enter')
   const notes=page.getByLabel('Playtest feedback')
   await notes.fill('Keep the highlight')
   expect(state.current).toBe('North')
   await back.click()
   await expect(category).toHaveValue('playtest')
   await row('Check contrast').click()
   await expect(notes).toHaveValue('Keep the highlight')
   await back.press('Enter')
   await project.selectOption('North')
   await category.selectOption('audio')
   await expect(row('Resolve conflict')).toHaveCount(0)
   await row('Soft clicks').press('Enter')
   await expect(page.getByLabel('Audio batch')).toHaveValue('take-b')
   await back.click()
   await expect(category).toHaveValue('audio')
   await expect(project).toHaveValue('North')
   await category.selectOption('approval')
   await row('Polish captions').click()
   await expect(page.getByRole('button',{name:'Approve and start work',exact:true})).toBeEnabled()
   await back.click()
   await page.getByLabel('Show Action Inbox').uncheck()
   await button('Close').click()
   await expect(shortcut).toHaveCount(0)
   await expect(page.getByLabel('Director request')).toHaveValue('Preserve this draft')
   expect(unexpected).toEqual([])
 })
}

test('A lost response uses the same request id after reload and a new id after success',async({page})=>{
 const project={id:'desk',name:'Studio',root:'desk',preset:'general',profile:'Demo'}
 const state={projects:[project],current:'desk',tasks:[],settings:{},backups:[],busy:false}
 const ids:string[]=[]
 await page.route('**/api',route=>{
   const data=route.request().postDataJSON()
   if(data.op==='chatSend'){
     ids.push(data.submissionId)
     if(ids.length===1)return route.abort()
     return route.fulfill({json:{result:{id:'retry',project:'desk'}}})
   }
   return route.fulfill({json:{result:data.op==='state'?state:{}}})
 })
 await page.goto('/')
 for(let i=0;i<3;i++){
   const text=page.getByRole('textbox',{name:'Director request'}).first()
   await text.fill('Make a new desk lamp')
   await text.press('Enter')
   await expect.poll(()=>ids.length).toBe(i+1)
   if(!i)await expect(page.getByRole('alert').first()).toBeVisible()
   else await expect(page.locator('dialog[open]')).toBeVisible()
   if(i<2)await page.reload()
 }
 expect(ids[0]).toMatch(/^[0-9a-f]{32}$/)
 expect(ids[1]).toBe(ids[0])
 expect(ids[2]).not.toBe(ids[0])
})
