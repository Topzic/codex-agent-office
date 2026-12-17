import type {Chat} from './chatTypes.ts'
import type {Role} from './roles.ts'
import type {Task} from './domain.ts'

// Browser-only casting. Never add these names to chat.active or a task.
const cues=[
  ['Quality',/\b(qa|reviewer|tester|testing|quality assurance)\b/i,/\b(reviewing|qa|tests?|testing|playtest|verification|regression)\b/i],
  ['Audio',/\b(sound|audio|composer|music)\b/i,/\b(audio|sounds?|sfx|music|wav|footsteps?|voiceover)\b/i],
  ['Interface',/\b(ui|ux|interface|web design|product design)\b/i,/\b(ui|ux|interface|buttons?|menus?|layout|css|tsx|dashboard|hud|accessibility)\b/i],
  ['Art',/\b(artist|art|illustrator|animator|animation)\b/i,/\b(art|artwork|sprites?|textures?|illustrations?|animations?|pixel art|icons?|png)\b/i],
  ['Narrative',/\b(writer|story|narrative|dialogue)\b/i,/\b(dialogue|story|lore|narrative|quests?)\b/i],
  ['World development',/\b(level|world|environment|map) (designer|artist|design)\b/i,/\b(maps?|terrain|world design|level design|biomes?|tilesets?)\b/i],
  ['Game design',/\b(game|systems|gameplay) design(er)?\b/i,/\b(game design|economy|balancing|combat|mechanics|progression)\b/i],
  ['Production support',/\b(research(er)?|analyst|documentation)\b/i,/\b(research|investigate|investigating|analysis|documentation|readme)\b/i],
  ['Engineering',/\b(programmer|developer|engineer|engineering|coding|coder|programming|code)\b/i,/\b(code|fix|bug|implement|debug|refactor|scripts?|api|programming|cs|ts|tsx|js|py|cpp|unity)\b/i]
] as const

function specialist(team:Role[],department:string){
  const cue=cues.find(([key])=>key===department)
  if(!cue)return
  const matches=cue[1]
  return team.find(r=>r.department===department)
    ??team.find(r=>r.avatar&&matches.test(r.role))
    ??team.find(r=>r.avatar&&matches.test(r.description))
}

export function deskCast(chat:Chat,team:Role[],task?:Task,now=Date.now()){
  const cast=new Set<string>()
  if(chat.archived||!['thinking','working','reviewing'].includes(chat.phase))return cast
  const start=chat.messages.findLastIndex(m=>m.by==='Director'&&m.kind==='message')
  const turn=chat.messages.slice(Math.max(0,start))
  const latest=turn.findLast(m=>m.kind==='progress')
  const prompt=turn[0]?.text??''
  const request=chat.phase==='working'&&task?task.request:prompt
  const focus=[chat.live?.slice(-500),latest?.text.slice(0,300),chat.status].filter(Boolean).join(' ')
  const named=new Set((focus+' '+prompt).toLowerCase().match(/[\p{L}\d_-]+/gu))
  for(const role of team){
    if(chat.active.includes(role.name)||role.name==='Rowan'||named.has(role.name.toLowerCase())||
       turn.some(m=>m.by===role.name&&now-m.at<15000))cast.add(role.name)
  }
  const add=(department:string)=>{
    const member=specialist(team,department)
    if(member)cast.add(member.name)
  }
  if(chat.phase==='reviewing'){
    add('Quality')
    return cast
  }
  // Prefer the current operation over earlier subject matter in a long assignment.
  const current=cues.filter(([, ,pattern])=>pattern.test(focus))
  const topics=current.length?current:cues.filter(([, ,pattern])=>pattern.test(request))
  const research=chat.phase==='working'&&(task?.plans.at(-1)?.kind==='research'||/^Approved read-only research/.test(prompt))
  if(research)add('Production support')
  else if(chat.phase==='working'&&(!topics.length||topics.some(([key])=>key==='Engineering')||latest?.text.startsWith('Edited ')))add('Engineering')
  for(const [key] of topics.slice(0,2))add(key)
  return cast
}
