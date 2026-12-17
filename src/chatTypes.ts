// Transport and file receipts stay on the server. The UI gets display state only.
export type ChatMessage={
  id:string
  at:number
  by:string
  text:string
  kind:'message'|'plan'|'progress'|'report'|'question'|'answer'
  task?:string
  image?:string
}

export type Chat={
  id:string
  project:string
  title:string
  plan:boolean
  updated:number
  pin?:boolean
  favorite?:boolean
  archived?:boolean
  messages:ChatMessage[]
  tasks:string[]
  lastTaskStatus?:import('./domain').Status
  phase:'idle'|'thinking'|'queued'|'working'|'reviewing'|'waiting'|'paused'
  active:string[]
  live?:string
  status?:string
  question?:{
    id:string
    by:string
    questions:{id:string;header:string;question:string;options?:{label:string;description:string}[]|null}[]
  }
  proposal?:{id:string;body:string;task:string;research?:boolean}
  error?:string
}
