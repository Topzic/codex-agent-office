import {test,expect} from '@playwright/test'

test('employee assignments use creation time even after an older task changes',async({page})=>{
 const tasks=[1,3,2].map(n=>({id:String(n),request:'Job '+n,project:'demo',created:n,updated:10-n,
   status:'completed',active:[],plans:[],tags:[],log:[{by:'Theo',at:n,text:'Done'}]}))
 await page.route('**/api',route=>route.fulfill({json:{result:route.request().postDataJSON().op==='state'?
   {projects:[{id:'demo',name:'Studio',preset:'game',root:'demo'}],current:'demo',settings:{},tasks,chats:[],backups:[],busy:false}:{}}}))
 await page.goto('/')
 await page.getByRole('button',{name:'Team',exact:true}).click()
 await page.locator('.roster .entry').filter({hasText:'Theo'}).click()
 await expect(page.locator('dialog .entry.task')).toHaveText([/^Job 3/,/^Job 2/,/^Job 1/])
})
