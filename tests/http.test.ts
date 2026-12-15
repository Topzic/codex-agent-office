import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {request} from 'node:http'
import {mkdirSync,mkdtempDisposableSync,readdirSync,writeFileSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createOffice} from '../server/http.ts'
import type {Project,Snapshot} from '../src/domain.ts'

const host='127.0.0.1'

function fixture(){
  const folder=mkdtempDisposableSync(join(tmpdir(),'office-http-'))
  const dist=join(folder.path,'dist')
  const data=join(folder.path,'data')
  const alpha=join(folder.path,'Client A')
  const beta=join(folder.path,'Client B')
  for(const dir of [dist,alpha,beta])mkdirSync(dir)
  writeFileSync(join(dist,'index.html'),'<html><head></head><body>Test page</body></html>')
  writeFileSync(join(dist,'unpublished.md'),'Not an asset')
  writeFileSync(join(alpha,'README.md'),'Example project')
  writeFileSync(join(beta,'project.godot'),'config_version=5')
  return {dist,data,alpha,beta,[Symbol.dispose](){folder.remove()}}
}

async function listen(f:ReturnType<typeof fixture>){
  // Host validation needs the port before constructing the HTTP server.
  const probe=createServer()
  probe.listen(0,host)
  await once(probe,'listening')
  const endpoint=probe.address()
  assert.ok(endpoint && typeof endpoint==='object')
  const {port}=endpoint
  const origin='http://'+host+':'+port
  const released=once(probe,'close')
  probe.close()
  await released
  const office=createOffice(f.data,f.dist,port)
  office.service.work.run=async()=>assert.fail('HTTP infrastructure must not invoke a worker')
  const stopped=once(office.server,'close')
  const close=async()=>{
    if(office.server.listening)office.stop()
    await stopped
  }
  office.server.listen(port,host)
  await once(office.server,'listening')
  const get=(route:string,options:RequestInit={})=>fetch(origin+route,{signal:AbortSignal.timeout(10000),...options})
  try{
    const page=await get('/')
    assert.equal(page.status,200)
    assert.equal(page.headers.get('cache-control'),'no-store')
    const html=await page.text()
    const token=html.match(/name="studio-token" content="([a-f0-9]+)"/)?.[1]
    assert.ok(token)
    const cookie=page.headers.get('set-cookie')!
    assert.match(cookie,/HttpOnly/)
    assert.match(cookie,/SameSite=Strict/)
    assert.equal(cookie.split(';')[0],'studio='+token)
    const headers={origin,'x-studio':token,'content-type':'application/json'}
    const command=async<T=unknown>(op:string,params:Record<string,unknown>={},status=200)=>{
      const response=await get('/api',{method:'POST',headers,body:JSON.stringify({op,...params})})
      const json=await response.json() as {result:T;error?:string}
      assert.equal(response.status,status,op+' '+(json.error??''))
      if(status!==200)assert.ok(json.error)
      return json.result
    }
    return {origin,port,headers,cookie:cookie.split(';')[0],get,command,
      state:()=>command<Snapshot>('state'),close,[Symbol.asyncDispose]:close}
  }catch(error){
    await close()
    throw error
  }
}

test('HTTP service requires local host, origin, JSON and session token before changing state',async()=>{
  using f=fixture()
  await using api=await listen(f)
  assert.equal((await (await api.get('/health')).json() as {name:string}).name,'Pinewater Office')
  assert.equal((await api.get('/unpublished.md')).status,404)
  assert.equal((await api.get('/missing.js')).status,404)
  assert.equal((await api.get('/api')).status,403)
  assert.equal((await api.get('/events')).status,403)
  const foreignHost=await new Promise<number|undefined>((resolve,reject)=>{
    const req=request({host,port:api.port,path:'/',headers:{host:'example.invalid'}},response=>{
      response.resume()
      resolve(response.statusCode)
    })
    req.on('error',reject)
    req.end()
  })
  assert.equal(foreignHost,403)
  const invalidHeaders:Record<string,string>[]=[
    {'content-type':'application/json',origin:api.origin},
    {'x-studio':api.headers['x-studio'],'content-type':'application/json'},
    {...api.headers,origin:'https://example.invalid'},
    {...api.headers,'x-studio':'outdated'},
    {...api.headers,'content-type':'text/plain'}
  ]
  for(const headers of invalidHeaders){
    const response=await api.get('/api',{method:'POST',headers,body:JSON.stringify({op:'settings',value:{motion:true}})})
    assert.equal(response.status,403)
  }
  assert.equal((await api.get('/api',{method:'POST',headers:api.headers,body:'not json'})).status,400)
  assert.deepEqual((await api.state()).settings,{})
})

test('an authenticated event stream refreshes after a persisted settings change',async()=>{
  using f=fixture()
  await using api=await listen(f)
  const stream=await api.get('/events',{headers:{cookie:api.cookie}})
  assert.equal(stream.status,200)
  assert.match(stream.headers.get('content-type')!,/^text\/event-stream/)
  const reader=stream.body!.getReader()
  let buffer=''
  async function event(){
    while(!buffer.includes('\n\n')){
      const chunk=await reader.read()
      assert.ok(!chunk.done)
      buffer+=Buffer.from(chunk.value).toString()
    }
    const [first,...rest]=buffer.split('\n\n')
    buffer=rest.join('\n\n')
    return first
  }
  try{
    assert.match(await event(),/data: refresh/)
    await api.command('settings',{value:{motion:false}})
    assert.match(await event(),/data: refresh/)
    assert.deepEqual((await api.state()).settings,{motion:false})
  }finally{await reader.cancel()}
})

test('project onboarding rejects invalid and overlapping folders, isolates instructions and switches profiles',async()=>{
  using f=fixture()
  await using api=await listen(f)
  for(const root of ['relative',join(f.alpha,'missing'),join(f.alpha,'README.md'),f.data]){
    await api.command('add',{root,preset:'general'},400)
  }
  await api.command('add',{root:f.alpha,preset:'invalid'},400)
  assert.deepEqual((await api.state()).projects,[])
  const a=await api.command<Project>('add',{root:f.alpha,preset:'general'})
  await api.command('add',{root:f.alpha,preset:'general'},400)
  mkdirSync(join(f.alpha,'nested'))
  await api.command('add',{root:join(f.alpha,'nested'),preset:'general'},400)
  const b=await api.command<Project>('add',{root:f.beta,preset:'game'})
  assert.notEqual(a.id,b.id)
  assert.equal((await api.state()).current,b.id)
  await api.command('switch',{id:'missing'},400)
  await api.command('switch',{id:a.id})
  assert.equal((await api.state()).current,a.id)
  const guide=(project:string)=>api.command<{guide:string;notes:string}>('guide',{project,name:'Theo'})
  assert.match((await guide(a.id)).guide,/Programmer/)
  assert.match((await guide(b.id)).guide,/Gameplay Programmer/)
  await api.command('notes',{project:a.id,name:'Theo',notes:'Retain this note'})
  assert.equal((await guide(a.id)).notes,'Retain this note')
  assert.equal((await guide(b.id)).notes,'')
  await api.command('regenerate',{project:a.id,profile:'stale profile'},400)
  const profile=await api.command<string>('profile',{project:a.id})
  await api.command('regenerate',{project:a.id,profile})
  assert.equal((await guide(a.id)).notes,'Retain this note')
  assert.deepEqual(readdirSync(f.alpha).sort(),['README.md','nested'])
  assert.deepEqual(readdirSync(f.beta),['project.godot'])
})

test('restart rotates credentials and preserves state, restore requires confirmation and creates a safety backup',async()=>{
  using f=fixture()
  await using first=await listen(f)
  const a=await first.command<Project>('add',{root:f.alpha,preset:'general'})
  await first.command('notes',{project:a.id,name:'Rowan',notes:'Initial note'})
  await first.command('settings',{value:{weather:'rain'}})
  const backup=await first.command<string>('backup')
  assert.ok(existsSync(backup))
  const [id]=(await first.state()).backups
  await first.command('settings',{value:{weather:'snow'}})
  await first.command('notes',{project:a.id,name:'Rowan',notes:'Later note'})
  await first.close()
  await using second=await listen(f)
  assert.notEqual(second.cookie,first.cookie)
  assert.equal((await second.get('/events',{headers:{cookie:first.cookie}})).status,403)
  const state=await second.state()
  assert.equal(state.current,a.id)
  assert.deepEqual(state.settings,{weather:'snow'})
  await second.command('restore',{id},400)
  assert.deepEqual((await second.state()).settings,{weather:'snow'})
  await second.command('restore',{id,confirm:true})
  const restored=await second.state()
  assert.deepEqual(restored.settings,{weather:'rain'})
  assert.equal(restored.backups.length,2)
  const guide=await second.command<{notes:string}>('guide',{project:a.id,name:'Rowan'})
  assert.equal(guide.notes,'Initial note')
})

test('mobile music playback supports range probes, suffixes and invalid offsets',async()=>{
 using f=fixture()
 writeFileSync(join(f.dist,'music.mp3'),'abcdef')
 await using api=await listen(f)
 const read=(range:string)=>api.get('/music.mp3',{headers:{range}})
 const first=await read('bytes=0-1')
 assert.equal(first.status,206)
 assert.equal(first.headers.get('Content-Range'),'bytes 0-1/6')
 assert.equal(await first.text(),'ab')
 assert.equal(await (await read('bytes=-3')).text(),'def')
 assert.equal((await read('bytes=10-')).status,416)
})
