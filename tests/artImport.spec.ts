import {test,expect} from '@playwright/test'

test('on mobile a saved Unity import can resume review only after file verification',async({page})=>{
 await page.setViewportSize({width:375,height:812})
 const project={id:'demo',name:'Studio demo',root:'demo',preset:'game',profile:'Demo'}
 const plan={body:'Use a new skyline',agents:['Theo'],kind:'implementation',files:['Assets/Scene.asset']}
 const path='Assets/PinewaterArt/PW_00000000-0000-0000-0000-000000000000.png'
 const text='Unity artwork changed. Review '+path+'.meta'
 const task={project:project.id,id:'a',active:[],created:1,updated:2,revision:1,plans:[plan],tags:[],log:[{by:'Office',text,at:2}],pin:false,favorite:false,request:'Update skyline',status:'blocked',patch:'saved',art:{files:[{path}]}}
 let checked=0
 const calls:string[]=[]
 await page.route('**/api',route=>{
   const {op,id,fullReview}=route.request().postDataJSON()
   calls.push(op)
   if(op==='state')return route.fulfill({json:{result:{projects:[project],current:project.id,settings:{},tasks:[task],backups:[],busy:false}}})
   if(op==='reviewPreview'){
     if(!checked++)return route.fulfill({status:400,json:{error:text}})
     return route.fulfill({json:{result:{reuse:[],run:['Review'],reason:'Fresh checks'}}})
   }
   if(op==='retry'){
     expect(id).toBe('a')
     expect(fullReview).toBe(true)
     task.status='reviewing'
     return route.fulfill({json:{result:task}})
   }
   return route.continue()
 })
 await page.goto('/')
 const button=(name:string)=>page.getByRole('button',{name,exact:true}).first()
 await button('Manager').click()
 await page.locator('dialog .task').filter({hasText:task.request}).click()
 await expect(button('Continue review')).toBeDisabled()
 await button('Check again · no tokens').press('Enter')
 await expect(page.getByText('Artwork verified · Ready for review')).toBeVisible()
 await expect(button('Continue review')).toBeEnabled()
 expect(await page.locator('.review-resume').evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true)
 expect(calls.includes('retry')).toBe(false)
 await button('Continue review').click()
 await expect(page.locator('dialog .state')).toContainText('reviewing')
 expect(calls.filter(op=>['approve','resolveScope','retry','request','talk','revise'].includes(op))).toEqual(['retry'])
})
