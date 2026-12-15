import {readFileSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'

export function availableModels(home=process.env.CODEX_HOME||join(homedir(),'.codex')){
 try{
   const cache=JSON.parse(readFileSync(join(home,'models_cache.json'),'utf8'))
   const models=new Map<string,string>()
   for(const item of cache.models){
     if(item?.visibility!=='list'||item.supported_in_api===false||typeof item.slug!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(item.slug))continue
     models.set(item.slug,typeof item.display_name==='string'?item.display_name:item.slug)
   }
   return Array.from(models,([id,label])=>({id,label}))
 }catch{return []}
}
