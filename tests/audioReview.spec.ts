import {test,expect} from '@playwright/test'
test('per-take feedback survives reload and submits one revision request for just those takes',async({page})=>{
 const click=(name:string)=>page.getByRole('button',{name,exact:true}).first().click({timeout:5000})
 const clips=['Low','Mid','High'].map(name=>({recipe:{name,source:'synth'},hash:name}))
 const preview={id:'Batch',brief:'Three tones',clips}
 const body={enabled:true,ready:true,artist:'Ben',library:[],batches:[preview]}
 const requests:Record<string,unknown>[]=[]
 await page.route('**/api',route=>{
   const request=route.request().postDataJSON()
   if(request.op==='state')return route.fulfill({json:{result:{projects:[{id:'demo',name:'Sound demo',root:'demo',preset:'general',profile:'Demo'}],current:'demo',settings:{},tasks:[],backups:[],busy:false}}})
   if(request.op!=='sounds')return route.continue()
   if(request.mode==='render')requests.push(request)
   return route.fulfill({json:{result:body}})
 })
 async function open(){
   await page.goto('/')
   await click('Settings')
   await click('Plugins')
   await click('Audio production')
 }
 await page.setViewportSize({width:390,height:844})
 await open()
 await page.getByRole('group',{name:'Low'}).getByText('Revise').click()
 await page.getByLabel('Changes for Low').fill('Shorter')
 await page.getByRole('group',{name:'High'}).getByText('Revise').click()
 await page.getByLabel('Changes for High').fill('Quieter')
 await page.getByLabel('Revision notes').fill('Soft attack')
 await open()
 await expect(page.getByLabel('Changes for Low')).toHaveValue('Shorter')
 await expect(page.getByLabel('Changes for High')).toHaveValue('Quieter')
 await page.getByLabel('Filter takes').selectOption('revise')
 await expect(page.getByRole('group',{name:'Mid'})).toHaveCount(0)
 expect(await page.locator('.sound-studio').evaluate(e=>e.scrollWidth-e.clientWidth)).toBeLessThan(2)
 expect(requests).toHaveLength(0)
 await click('Ask Ben to revise 2 · uses Codex')
 await expect.poll(()=>requests.length).toBe(1)
 expect(requests[0]).toMatchObject({revise:[0,2],notes:{0:'Shorter',2:'Quieter'},shared:'Soft attack'})
})
