import {createInterface} from 'node:readline'
import {unityStatus} from './unityStatus.ts'

// No forwarding arbitrary tool names, paths or arguments from worker prompts.
const root=process.argv[2]
const tools=[
 {name:'Unity_ManageEditor',annotations:{readOnlyHint:true,destructiveHint:false},description:'Confirm project root and inspect Editor state.',inputSchema:{type:'object',properties:{Action:{type:'string',enum:['GetProjectRoot','GetState']}},required:['Action'],additionalProperties:false}},
 {name:'Unity_GetConsoleLogs',annotations:{readOnlyHint:true,destructiveHint:false},description:'Recent Unity errors and warnings for this project.',inputSchema:{type:'object',properties:{},additionalProperties:false}}
]
for await(const line of createInterface({input:process.stdin})){
 let id
 try{
   const m=JSON.parse(line)
   id=m.id
   if(id===undefined)continue
   let result:unknown
   if(m.method==='initialize')result={protocolVersion:m.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'unity-mcp-gateway',version:'1.0.0'}}
   else if(m.method==='tools/list')result={tools}
   else if(m.method==='ping')result={}
   else if(m.method==='tools/call'){
     const {name,arguments:args}=m.params
     const logs=name==='Unity_GetConsoleLogs'
     if(!logs&&(name!=='Unity_ManageEditor'||!['GetProjectRoot','GetState'].includes(args?.Action)))throw Error('Unavailable operation')
     const state=await unityStatus(root,logs?'logs':false)
     const data=logs?state.logs:args.Action==='GetProjectRoot'?{projectRoot:root}:state
     result={content:[{type:'text',text:JSON.stringify({success:true,data})}]}
   }else throw Error('Unsupported method')
   console.log(JSON.stringify({jsonrpc:'2.0',id,result}))
 }catch{console.log(JSON.stringify({jsonrpc:'2.0',id,error:{code:-32603,message:'Unity operation unavailable. Check project and Editor connection.'}}))}
}
