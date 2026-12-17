import {test,expect} from '@playwright/test'
test('visual desk casting follows Rowan without sending work',async({page})=>{
 const unexpected:string[]=[]
 const chat={id:'chat',project:'demo',phase:'working',active:['Rowan'],tasks:[],plan:false,title:'Inventory',updated:1,
   messages:[{id:'one',at:1,by:'Director',kind:'message',text:'Fix inventory code'}]}
 await page.route('**/api',route=>{
   const {op}=route.request().postDataJSON()
   if(op==='state')return route.fulfill({json:{result:{projects:[{id:'demo',name:'Studio',preset:'game',root:'demo'}],current:'demo',settings:{motion:false},tasks:[],chats:[chat],backups:[],busy:true}}})
   if(!['settings','voiceStatus','readiness'].includes(op))unexpected.push(op)
   return route.fulfill({json:{result:{}}})
 })
 await page.setViewportSize({width:1440,height:900})
 await page.goto('/')
 await expect(page.locator('canvas').first()).toBeVisible()
 await page.getByRole('button',{name:'Team',exact:true}).click()
 await expect(page.locator('.roster .entry').filter({hasText:'Theo'})).toContainText('Desk animation · working')
 await page.getByRole('button',{name:'Close',exact:true}).click()
 await page.screenshot({path:'test-results/desk-cast.png'})
 expect(unexpected).toEqual([])
})
