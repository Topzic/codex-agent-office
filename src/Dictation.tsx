import {localSpeech} from './localSpeech'
import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react'
import {LifeBuoy,ArrowUp,Mic,Square,AudioLines} from 'lucide-react'
import './dictation.css'

type Recognition={
  lang:string
  continuous:boolean
  interimResults:boolean
  start():void
  stop():void
  abort():void
  onresult:(event:{results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void
  onerror:(event:{error:string})=>void
  onend:()=>void
}
type SpeechWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition}
const messages:Record<string,string>={
  'not-allowed':'Allow microphone access in site settings or use keyboard dictation.',
  'service-not-allowed':'Voice recognition is unavailable here. Try your keyboard microphone.',
  'audio-capture':'No microphone available. Check your input device.',
  'no-speech':'No speech detected. Tap the microphone to try again.',
  network:'Voice recognition could not connect. Try keyboard dictation or type instead.'
}
type Props={
  mic:boolean
  current:boolean
  sending:boolean
  draft:string
  write:Dispatch<SetStateAction<string>>
  submit:()=>void
  help?:()=>void
  talk?:()=>void
  startListening?:boolean
  chat?:boolean
  recording?:(active:boolean)=>void
  direct?:(text:string)=>void
}

export default function Dictation({mic,current,sending,draft,write,submit,chat,recording,direct,talk,help,startListening}:Props){
  const input=useRef<HTMLInputElement>(null)
  const active=useRef<Pick<Recognition,'stop'|'abort'>|null>(null)
  const [status,setStatus]=useState('')
  const [listening,listen]=useState(false)
  useEffect(()=>{recording?.(listening);return ()=>recording?.(false)},[listening,recording])
  useEffect(()=>{
    const cancel=()=>{
      const session=active.current
      active.current=null
      session?.abort()
    }
    function hide(){
      if(document.hidden){cancel();listen(false);setStatus('')}
    }
    document.addEventListener('visibilitychange',hide)
    return ()=>{document.removeEventListener('visibilitychange',hide);cancel()}
  },[])
  useEffect(()=>{
    if(!status||listening)return
    const timer=setTimeout(()=>setStatus(''),6000)
    return ()=>clearTimeout(timer)
  },[listening,status])
  const initialMic=useRef(!!(mic&&chat&&startListening))
  useEffect(()=>{
    if(!initialMic.current)return
    // A direct click opens this form. Defer until React's mount replay has finished.
    const timer=setTimeout(()=>{
      initialMic.current=false
      if(!document.hidden&&!sending&&!active.current)toggle()
    },0)
    return ()=>clearTimeout(timer)
  },[])
  function toggle(){
    const win=window as SpeechWindow
    const Speech=win.SpeechRecognition??win.webkitSpeechRecognition
    const local=document.querySelector('meta[name=local-speech]')&&window.AudioWorkletNode&&navigator.mediaDevices?.getUserMedia
    if((!local&&!Speech)||!window.isSecureContext){
      setStatus('Use the microphone on your keyboard or type your request.')
      input.current?.focus()
      return
    }
    try{
      if(active.current){
        setStatus('Finishing dictation…')
        active.current.stop()
        return
      }
      if(local){
        const session=localSpeech(setStatus,(text,error)=>{
          if(active.current!==session)return
          active.current=null
          listen(false)
          if(text&&direct){setStatus('');direct(text);return}
          if(text)write(prev=>[prev.trimEnd(),text].filter(Boolean).join(' '))
          setStatus(error||(text?'Review before sending.':'Could not understand audio. Try a clearer phrase.'))
        })
        active.current=session
        listen(true)
        setStatus('Opening microphone…')
        return
      }
      const session=new Speech!()
      let partial=''
      let finalCount=0
      const end=(message:string)=>{
        if(session!==active.current)return
        active.current=null
        listen(false)
        setStatus(message)
      }
      session.lang=navigator.language||'en-CA'
      session.continuous=false
      session.interimResults=true
      session.onresult=event=>{
        if(session!==active.current)return
        const results=Array.from(event.results)
        const final=results.filter(r=>r.isFinal)
        const extra=final.slice(finalCount).map(r=>r[0].transcript.trim()).filter(Boolean).join(' ')
        finalCount=Math.max(finalCount,final.length)
        if(extra)write(prev=>prev+(!prev||/\s$/.test(prev)?'':' ')+extra)
        partial=results.filter(r=>!r.isFinal).map(r=>r[0].transcript).join(' ').trim()
        setStatus(partial||'Listening…')
      }
      session.onend=()=>{
        if(active.current===session&&partial)write(prev=>[prev.trimEnd(),partial].filter(Boolean).join(' '))
        end(finalCount||partial?'Dictation added. Review before sending.':messages['no-speech'])
      }
      session.onerror=e=>end(messages[e.error]||'Dictation stopped. Try again or type your request.')
      active.current=session
      listen(true)
      setStatus('Listening… Tap again to stop.')
      session.start()
    }catch{
      const session=active.current
      active.current=null
      listen(false)
      setStatus('Could not start dictation. Try your keyboard microphone.')
      session?.abort()
    }
  }
  return <form className="dictation" onSubmit={e=>{e.preventDefault();if(!sending&&!active.current)submit()}}>
    <input ref={input} aria-label={chat?'Question for Rowan':'Director request'} disabled={chat&&(sending||listening)} placeholder={chat?'Ask Rowan…':current?'Ask your manager anything…':'Add a project to start planning…'} value={draft} onChange={e=>{write(e.target.value);if(!listening)setStatus('')}}/>
    {help&&current&&<button className="dictate" type="button" title="Ask Rowan for task help" aria-label="Ask Rowan for task help" disabled={listening||sending} onClick={help}><LifeBuoy size={19}/></button>}
    {mic&&current&&talk&&<button className="dictate speak-rowan" type="button" aria-label="Speak to Rowan" title="Speak to Rowan without starting a plan" disabled={listening||sending} onClick={talk}>
      <AudioLines size={21}/>
    </button>}
    {mic&&current&&<button className="dictate" type="button" aria-label={listening?'Stop dictation':'Dictate request'} aria-pressed={listening} disabled={sending} title={listening?'Stop dictation':document.querySelector('meta[name=local-speech]')?'Transcribe on your Pinewater PC after stopping.':'Dictate with your browser. Audio may be processed by its speech service.'} onClick={toggle}>
      {listening?<Square fill="currentColor" size={16}/>:<Mic size={20}/>}
    </button>}
    <button disabled={sending||listening} aria-label={chat?'Ask Rowan':current?'Draft plan':'Add project'} title={chat?'Ask Rowan':'Draft a plan'}><ArrowUp/></button>
    {status&&<span className="dictation-note" role="status">{status}</span>}
  </form>
}
